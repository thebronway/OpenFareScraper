import type { Page } from 'playwright';
import type { RouteItinerary, ScrapeRequest } from '@/types';
import { resolveAirlineCodeFromName, resolveAirlineName } from '@/utils/airline';
import { filterValidItineraries } from '../itineraryValidator';
import { deduplicateGoogleItineraries, formatGoogleDuration, normalizeGooglePrices, parseGoogleDurationTextToMinutes } from './googleDs1Parser';
import { isGoogleBasicEconomyDomCard } from './googleFareTierGuard';

export async function parseGoogleItinerariesFromDom(
  page: Page,
  req: ScrapeRequest,
  targetDateOverride?: string
): Promise<RouteItinerary[]> {
  const domCards = await page.evaluate(() => {
    const items = Array.from(
      document.querySelectorAll('div[role="main"] ul.Rk10dc > li, ul.Rk10dc > li.pIav2d')
    ).filter((el) => !el.closest('aside, [role="complementary"], [role="dialog"]'));

    return items
      .map((el) => {
        const text = (el as HTMLElement).innerText || '';
        const aria = el.getAttribute('aria-label') || '';
        return { text, aria };
      })
      .filter((entry) => /\$\d+|€\d+|£\d+|\d+\s*(USD|EUR|GBP|CAD|AUD)/i.test(entry.text));
  });

  const enforceStandardEconomy =
    req.cabinClass === 'economy' && req.fareTier === 'Standard';
  const results: RouteItinerary[] = [];

  for (const card of domCards) {
    if (enforceStandardEconomy && isGoogleBasicEconomyDomCard(card.text, card.aria)) {
      continue;
    }

    const combined = `${card.aria}\n${card.text}`;
    const priceMatch = combined.match(/(?:\$|€|£|USD|EUR|GBP|CAD|AUD)\s*([\d,]+)/i);
    if (!priceMatch?.[1]) continue;

    const rawPrice = Number(priceMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) continue;
    const normalizedPrices = normalizeGooglePrices(rawPrice, req.passengers ?? 1);
    const targetDate = targetDateOverride ?? req.departureDate;

    const airportPairMatch = combined.match(/\b([A-Z]{3})\s*[–—-]\s*([A-Z]{3})\b/);
    const fallbackOrigin = Array.isArray(req.origin) ? req.origin[0] : req.origin;
    const fallbackDestination = Array.isArray(req.destination)
      ? req.destination[0]
      : req.destination;
    const origin = airportPairMatch?.[1] ?? fallbackOrigin;
    const destination = airportPairMatch?.[2] ?? fallbackDestination;

    const durationMatch = combined.match(/\b(\d+\s*hr?\s*(?:\d+\s*m(?:in)?)?)\b/i);
    const durationText = durationMatch?.[1] ?? '0m';
    const durationMinutes = parseGoogleDurationTextToMinutes(durationText);

    let stops = 0;
    if (/nonstop/i.test(combined)) {
      stops = 0;
    } else {
      const stopMatch = combined.match(/\b(\d+)\s+stops?\b/i);
      if (stopMatch?.[1]) {
        stops = Number(stopMatch[1]);
      }
    }

    const lines = card.text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const candidateAirline = lines.find(
      (l) =>
        !/^\d/.test(l) &&
        !/\$|€|£/.test(l) &&
        !/nonstop|stop|hr|min|kg|co2|emissions|from\s+\$|cheapest|price|avoid/i.test(l) &&
        l.length >= 2 &&
        l.length <= 60
    );
    if (!candidateAirline) continue;

    const airline = resolveAirlineCodeFromName(candidateAirline);
    if (airline === 'XX') continue;
    const airlineName = resolveAirlineName(airline, candidateAirline);

    const timeMatches = combined.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM)?)\b/gi) ?? [];
    if (timeMatches.length < 2) continue;
    const depTime = timeMatches[0];
    const arrTime = timeMatches[1];

    results.push({
      airline,
      airlineName,
      flightNumber: '',
      origin,
      destination,
      price: normalizedPrices.price,
      totalPrice: normalizedPrices.totalPrice,
      departureTime: `${targetDate} ${depTime}`,
      arrivalTime: `${targetDate} ${arrTime}`,
      duration: durationMinutes > 0 ? formatGoogleDuration(durationMinutes) : durationText,
      durationMinutes,
      stops,
      isNonstop: stops === 0,
      layoverAirports: [],
      maxLayoverMinutes: null,
      provider: 'google',
    });
  }

  return filterValidItineraries(deduplicateGoogleItineraries(results), req);
}