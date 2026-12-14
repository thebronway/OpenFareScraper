import type { Page } from 'playwright';
import type { KayakProviderTier, RouteItinerary, ScrapeRequest } from '@/types';
import { resolveAirlineCodeFromName, resolveAirlineName } from '@/utils/airline';
import { filterValidItineraries } from '../itineraryValidator';
import { classifyKayakProvider, KAYAK_TIER_PRIORITY } from './kayakProviderClassifier';

function parseDurationTextToMinutes(text: string): number {
  const hrMatch = text.match(/(\d+)\s*h/i);
  const minMatch = text.match(/(\d+)\s*m/i);
  const hours = hrMatch ? Number(hrMatch[1]) : 0;
  const mins = minMatch ? Number(minMatch[1]) : 0;
  return hours * 60 + mins;
}

function formatDuration(minutes: number): string {
  const safeMinutes = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safeMinutes / 60);
  const mins = safeMinutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export async function parseKayakItinerariesFromDom(
  page: Page,
  req: ScrapeRequest,
  targetDate: string,
  enabledTiers: Set<KayakProviderTier>
): Promise<RouteItinerary[]> {
  const cards = await page
    .evaluate(() => {
      const nodes = Array.from(
        document.querySelectorAll(
          '[data-resultid], div.nrc6, div[class*="resultInner"]'
        )
      );
      return nodes.slice(0, 30).map((el) => ({
        text: el instanceof HTMLElement ? el.innerText : '',
      }));
    })
    .catch(() => []);

  const passengers = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
  const fallbackOrigin = Array.isArray(req.origin) ? req.origin[0] : req.origin;
  const fallbackDestination = Array.isArray(req.destination)
    ? req.destination[0]
    : req.destination;

  const results: RouteItinerary[] = [];

  for (const card of cards) {
    const priceMatch = card.text
      .replace(/,/g, '')
      .match(/(?:\$|€|£|USD|CAD|GBP|EUR)\s*(\d+(?:\.\d+)?)/i);
    if (!priceMatch?.[1]) continue;

    const perPersonPrice = Math.round(Number(priceMatch[1]) * 100) / 100;
    if (!Number.isFinite(perPersonPrice) || perPersonPrice <= 0) continue;

    const lines = card.text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const timeMatches =
      card.text.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM)?)\b/gi) ?? [];
    const requiredTimes = req.returnDate ? 4 : 2;
    if (timeMatches.length < requiredTimes) continue;

    const stopLines = lines.filter((l) =>
      /nonstop|\b\d+\s*stops?\b/i.test(l)
    );
    const stopLine = stopLines[0] ?? 'nonstop';
    const stops = /nonstop/i.test(stopLine)
      ? 0
      : Number(stopLine.match(/(\d+)\s*stop/i)?.[1] ?? 0);

    const durLines = lines.filter((l) => /\b\d+h\s*\d*m?\b/i.test(l));
    const durLine = durLines[0] ?? '';
    const durationMinutes = parseDurationTextToMinutes(durLine);
    if (durationMinutes <= 0) continue;

    const candidateAirline = lines.find(
      (l) =>
        !/^\d/.test(l) &&
        !/\$|€|£/.test(l) &&
        !/nonstop|stop|hr|min|view\s+deal|select|cheapest|best|quickest|hacker/i.test(l) &&
        l.length >= 2 &&
        l.length <= 60
    );
    if (!candidateAirline) continue;

    const airline = resolveAirlineCodeFromName(candidateAirline);
    if (airline === 'XX') continue;

    const providerLine =
      lines.find((l) =>
        /expedia|priceline|booking\.com|gotogate|kiwi|orbitz|travelocity|airlines|airways|delta|united|american|british|lufthansa|virgin/i.test(
          l
        )
      ) ?? candidateAirline;

    const tier = classifyKayakProvider({
      providerName: providerLine,
      isHackerFare: /hacker\s*fare|self-transfer/i.test(card.text),
    });
    if (!enabledTiers.has(tier)) continue;

    const airportPairs = Array.from(
      card.text.matchAll(/\b([A-Z]{3})\s*[–—-]\s*([A-Z]{3})\b/g)
    );
    const origin = airportPairs[0]?.[1] ?? fallbackOrigin;
    const destination = airportPairs[0]?.[2] ?? fallbackDestination;

    let returnSlice = undefined;
    if (req.returnDate) {
      const retStopLine = stopLines[1] ?? 'nonstop';
      const retStops = /nonstop/i.test(retStopLine)
        ? 0
        : Number(retStopLine.match(/(\d+)\s*stop/i)?.[1] ?? 0);
      const retDurMinutes =
        parseDurationTextToMinutes(durLines[1] ?? '') || durationMinutes;
      const retOrigin = airportPairs[1]?.[1] ?? destination;
      const retDest = airportPairs[1]?.[2] ?? origin;

      returnSlice = {
        airline,
        airlineName: resolveAirlineName(airline, candidateAirline),
        flightNumber: '',
        origin: retOrigin,
        destination: retDest,
        departureTime: `${req.returnDate} ${timeMatches[2]}`,
        arrivalTime: `${req.returnDate} ${timeMatches[3]}`,
        duration: formatDuration(retDurMinutes),
        durationMinutes: retDurMinutes,
        stops: retStops,
        isNonstop: retStops === 0,
        layoverAirports: [],
        maxLayoverMinutes: null,
      };
    }

    results.push({
      airline,
      airlineName: resolveAirlineName(airline, candidateAirline),
      flightNumber: '',
      origin,
      destination,
      price: perPersonPrice,
      totalPrice: Math.round(perPersonPrice * passengers * 100) / 100,
      departureTime: `${targetDate} ${timeMatches[0]}`,
      arrivalTime: `${targetDate} ${timeMatches[1]}`,
      duration: formatDuration(durationMinutes),
      durationMinutes,
      stops,
      isNonstop: stops === 0,
      layoverAirports: [],
      maxLayoverMinutes: null,
      ...(returnSlice ? { returnSlice } : {}),
      provider: 'kayak',
      bookingProvider: providerLine,
      bookingProviderTier: tier,
    });
  }

  return filterValidItineraries(results, req).sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price;
    const rankA = a.bookingProviderTier
      ? KAYAK_TIER_PRIORITY[a.bookingProviderTier]
      : 9;
    const rankB = b.bookingProviderTier
      ? KAYAK_TIER_PRIORITY[b.bookingProviderTier]
      : 9;
    return rankA - rankB;
  });
}