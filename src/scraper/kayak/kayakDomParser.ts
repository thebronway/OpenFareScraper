import type { Page } from 'playwright';
import type { KayakProviderTier, RouteItinerary, ScrapeRequest } from '@/types';
import { resolveAirlineCodeFromName, resolveAirlineName } from '@/utils/airline';
import { hasDifferentReturnAirports } from '@/utils/tripAirports';
import { filterValidItineraries } from '../itineraryValidator';
import { classifyKayakProvider, KAYAK_TIER_PRIORITY } from './kayakProviderClassifier';
import { addDaysToIsoDate } from './kayakUrlBuilder';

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

export interface KayakDomBagStatus {
  carryOnConfirmed: boolean;
  checkedBagsConfirmed: boolean;
}

export async function inspectKayakDomBagStatus(
  page: Page,
  requestedCarryOn: number,
  requestedChecked: number
): Promise<KayakDomBagStatus> {
  if (requestedCarryOn <= 0 && requestedChecked <= 0) {
    return { carryOnConfirmed: true, checkedBagsConfirmed: true };
  }

  return page
    .evaluate(
      ({ reqCarryOn, reqChecked }) => {
        const readBagStepperCount = (labelPattern: RegExp): number => {
          const inputs = Array.from(document.querySelectorAll('input[aria-label]'));
          for (const el of inputs) {
            const aria = el.getAttribute('aria-label') || '';
            if (!labelPattern.test(aria)) continue;
            const inputEl = el as HTMLInputElement;
            const rawVal =
              inputEl.value ||
              inputEl.getAttribute('aria-valuenow') ||
              inputEl.getAttribute('value') ||
              '';
            const parsed = Number.parseInt(rawVal, 10);
            if (Number.isFinite(parsed) && parsed > 0) {
              return parsed;
            }
            const prevBtn = inputEl.previousElementSibling;
            if (
              prevBtn &&
              prevBtn.tagName === 'BUTTON' &&
              !prevBtn.hasAttribute('disabled') &&
              prevBtn.getAttribute('aria-disabled') !== 'true'
            ) {
              return 1;
            }
          }
          return 0;
        };

        const carryOnCount = readBagStepperCount(/carry-on\s+bag/i);
        const checkedCount = readBagStepperCount(/checked\s+bag/i);

        const ariaTexts = Array.from(document.querySelectorAll('[aria-label]')).map(
          (el) => el.getAttribute('aria-label') || ''
        );
        const joined = ariaTexts.join('\n');

        const carryOnIncludedInCards =
          /\b[1-9]\s+carry-on\s+bags?\s+included\s+in\s+price/i.test(joined);
        const checkedIncludedInCards =
          /\b[1-9]\s+checked\s+bags?\s+included\s+in\s+price/i.test(joined);

        return {
          carryOnConfirmed:
            reqCarryOn <= 0 ||
            carryOnCount >= reqCarryOn ||
            (reqCarryOn === 1 && carryOnIncludedInCards),
          checkedBagsConfirmed:
            reqChecked <= 0 ||
            checkedCount >= reqChecked ||
            (reqChecked === 1 && checkedIncludedInCards),
        };
      },
      { reqCarryOn: requestedCarryOn, reqChecked: requestedChecked }
    )
    .catch(() => ({
      carryOnConfirmed: requestedCarryOn <= 0,
      checkedBagsConfirmed: requestedChecked <= 0,
    }));
}

function cleanKayakDomLines(rawText: string): string[] {
  return rawText
    .replace(/\bCompare(?:\s+flights\s+once\s+the\s+results\s+have\s+fully\s+loaded\.?)?\b/gi, ' ')
    .split(/[\n]+/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function extractAirlineFromDomCardText(
  text: string,
  lines: string[]
): { code: string; name: string } | null {
  for (const line of lines) {
    const cleanedLine = line
      .replace(/\b(?:self-transfer(?:\s+hack)?|basic\s+economy|standard\s+economy|economy\s+light|ultrabasic|select)\b/gi, ' ')
      .trim();
    if (!cleanedLine) continue;

    const segments = cleanedLine.split(/[,•·/|]+/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      if (
        /^\d/.test(seg) ||
        /\$|€|£/.test(seg) ||
        /^(?:nonstop|\d+\s*stops?|layover|view\s+deal|select|cheapest|best|quickest|compare)$/i.test(
          seg
        )
      ) {
        continue;
      }
      const code = resolveAirlineCodeFromName(seg);
      if (code !== 'XX') {
        return { code, name: resolveAirlineName(code, seg) };
      }
    }
  }

  const fallbackMatch = text.match(
    /\b(British Airways|Air France|KLM|Lufthansa|Virgin Atlantic|Delta|United|American Airlines|JetBlue|Alaska|Southwest|Aer Lingus|Finnair|Iberia|SWISS|Air Canada|WestJet|Turkish Airlines|Emirates|Qatar Airways)\b/i
  );
  if (fallbackMatch?.[1]) {
    const code = resolveAirlineCodeFromName(fallbackMatch[1]);
    if (code !== 'XX') {
      return {
        code,
        name: resolveAirlineName(code, fallbackMatch[1]),
      };
    }
  }

  return null;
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

    const lines = cleanKayakDomLines(card.text);

    const timeTokens = Array.from(
      card.text.matchAll(/\b(\d{1,2}:\d{2}\s*(?:AM|PM)?)(?:\s*\+(\d+))?\b/gi)
    ).map((m) => ({
      clock: m[1].trim(),
      dayOffset: m[2] ? Number(m[2]) : 0,
    }));
    const requiredTimes = req.returnDate ? 4 : 2;
    if (timeTokens.length < requiredTimes) continue;

    const stopLines = lines.filter((l) =>
      /nonstop|\b\d+\s*stops?\b/i.test(l)
    );
    const stopLine = stopLines[0] ?? 'nonstop';
    const stops = /nonstop/i.test(stopLine)
      ? 0
      : Number(stopLine.match(/(\d+)\s*stop/i)?.[1] ?? 0);

    const durLines = lines.filter(
      (l) => /\b\d+h\s*\d*m?\b/i.test(l) && !/layover/i.test(l)
    );
    const durLine = durLines[0] ?? '';
    const durationMinutes = parseDurationTextToMinutes(durLine);
    if (durationMinutes <= 0) continue;

    const resolvedAirline = extractAirlineFromDomCardText(card.text, lines);
    if (!resolvedAirline) continue;

    const providerLine =
      lines.find((l) =>
        /expedia|priceline|booking\.com|gotogate|kiwi|orbitz|travelocity|airlines|airways|delta|united|american|british|lufthansa|virgin/i.test(
          l
        )
      ) ?? resolvedAirline.name;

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
      // Without a visible airport pair there is no proof the return uses the requested airports
      if (!airportPairs[1] && hasDifferentReturnAirports(req)) continue;

      const retStopLine = stopLines[1] ?? 'nonstop';
      const retStops = /nonstop/i.test(retStopLine)
        ? 0
        : Number(retStopLine.match(/(\d+)\s*stop/i)?.[1] ?? 0);
      const retDurMinutes =
        parseDurationTextToMinutes(durLines[1] ?? '') || durationMinutes;
      const retOrigin = airportPairs[1]?.[1] ?? destination;
      const retDest = airportPairs[1]?.[2] ?? origin;

      const retArrDate =
        timeTokens[3].dayOffset > 0
          ? addDaysToIsoDate(req.returnDate, timeTokens[3].dayOffset)
          : req.returnDate;

      returnSlice = {
        airline: resolvedAirline.code,
        airlineName: resolvedAirline.name,
        flightNumber: '',
        origin: retOrigin,
        destination: retDest,
        departureTime: `${req.returnDate} ${timeTokens[2].clock}`,
        arrivalTime: `${retArrDate} ${timeTokens[3].clock}`,
        duration: formatDuration(retDurMinutes),
        durationMinutes: retDurMinutes,
        stops: retStops,
        isNonstop: retStops === 0,
        layoverAirports: [],
        maxLayoverMinutes: null,
      };
    }

    const outArrDate =
      timeTokens[1].dayOffset > 0
        ? addDaysToIsoDate(targetDate, timeTokens[1].dayOffset)
        : targetDate;

    results.push({
      airline: resolvedAirline.code,
      airlineName: resolvedAirline.name,
      flightNumber: '',
      origin,
      destination,
      price: perPersonPrice,
      totalPrice: Math.round(perPersonPrice * passengers * 100) / 100,
      departureTime: `${targetDate} ${timeTokens[0].clock}`,
      arrivalTime: `${outArrDate} ${timeTokens[1].clock}`,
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