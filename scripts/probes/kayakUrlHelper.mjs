function pad2(n) {
  return String(n).padStart(2, '0');
}

export function parseIsoDateUtcMs(isoDate) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDaysToIsoDate(isoDate, days) {
  const baseMs = parseIsoDateUtcMs(isoDate);
  const dt = new Date(baseMs + days * 86_400_000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function diffCalendarDays(startIso, endIso) {
  return Math.round((parseIsoDateUtcMs(endIso) - parseIsoDateUtcMs(startIso)) / 86_400_000);
}

export function formatArrivalWithDayOffset(departureTime, arrivalTime) {
  if (!arrivalTime) return '';
  const depDate = String(departureTime || '').slice(0, 10);
  const arrDate = String(arrivalTime || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(depDate) && /^\d{4}-\d{2}-\d{2}$/.test(arrDate)) {
    const offset = diffCalendarDays(depDate, arrDate);
    if (offset > 0) {
      return `${arrivalTime} (+${offset}d)`;
    }
  }
  return arrivalTime;
}

export function mapKayakCabinSegment(cabin) {
  switch (cabin) {
    case 'premium_economy':
      return 'premium';
    case 'business':
      return 'business';
    case 'first':
      return 'first';
    case 'economy':
    default:
      return 'economy';
  }
}

/**
 * Groups sorted YYYY-MM-DD departure dates into minimal KAYAK navigation plans:
 * - 'auto' / 'flexible': Uses KAYAK symmetric flexible segments (midpoint-flexible-{1day|2days|3days}),
 *   covering up to a 7-day span (end - start <= 6 days) in a single navigation.
 * - 'after': Uses KAYAK directional segments (anchor-flexible-{1day|2days|3days}-after),
 *   covering up to a 4-day span (end - start <= 3 days) per navigation.
 * - 'sequential': One exact-date navigation per requested date.
 */
export function buildKayakDatePlans(departureDates, kayakDateMode = 'auto') {
  const sorted = Array.from(new Set(departureDates)).sort();
  if (sorted.length <= 1 || kayakDateMode === 'sequential') {
    return sorted.map((d) => ({
      dateSegment: d,
      targetDates: [d],
      strategy: 'exact',
    }));
  }

  if (kayakDateMode === 'after') {
    const plans = [];
    let idx = 0;
    while (idx < sorted.length) {
      const start = sorted[idx];
      const windowDates = [start];
      let nextIdx = idx + 1;
      while (nextIdx < sorted.length && diffCalendarDays(start, sorted[nextIdx]) <= 3) {
        windowDates.push(sorted[nextIdx]);
        nextIdx += 1;
      }
      const span = diffCalendarDays(start, windowDates[windowDates.length - 1]);
      if (span === 0) {
        plans.push({ dateSegment: start, targetDates: windowDates, strategy: 'exact' });
      } else {
        const suffix = span === 1 ? '1day-after' : `${span}days-after`;
        plans.push({
          dateSegment: `${start}-flexible-${suffix}`,
          targetDates: windowDates,
          strategy: `flexible-${suffix}`,
        });
      }
      idx = nextIdx;
    }
    return plans;
  }

  // 'auto' or 'flexible' — symmetric midpoint ± {1..3} days (covers span up to 6 days in 1 navigation)
  const plans = [];
  let idx = 0;
  while (idx < sorted.length) {
    const start = sorted[idx];
    const windowDates = [start];
    let nextIdx = idx + 1;
    while (nextIdx < sorted.length && diffCalendarDays(start, sorted[nextIdx]) <= 6) {
      windowDates.push(sorted[nextIdx]);
      nextIdx += 1;
    }
    const span = diffCalendarDays(start, windowDates[windowDates.length - 1]);
    if (span === 0) {
      plans.push({ dateSegment: start, targetDates: windowDates, strategy: 'exact' });
    } else {
      const midpointOffset = Math.floor(span / 2);
      const radius = Math.ceil(span / 2); // 1, 2, or 3
      const midpointDate = addDaysToIsoDate(start, midpointOffset);
      const suffix = radius === 1 ? '1day' : `${radius}days`;
      plans.push({
        dateSegment: `${midpointDate}-flexible-${suffix}`,
        targetDates: windowDates,
        strategy: `flexible-${suffix} (anchor=${midpointDate})`,
      });
    }
    idx = nextIdx;
  }

  return plans;
}

export function buildResearchKayakUrl(opts, dateSegmentOverride = null) {
  const originPart = opts.origin.join(',');
  const destPart = opts.destination.join(',');
  const cabinSeg = mapKayakCabinSegment(opts.cabinClass);
  const adultSeg = `${opts.adults}adults`;
  const dateSeg = dateSegmentOverride || opts.departureDate;
  const returnOriginPart = opts.returnOrigin.join(',');
  const returnDestPart = opts.returnDestination.join(',');
  const isOpenJaw = returnOriginPart !== destPart || returnDestPart !== originPart;
  const returnPath = isOpenJaw
    ? `${returnOriginPart}-${returnDestPart}/${opts.returnDate}`
    : opts.returnDate;
  const datePath = opts.returnDate ? `${dateSeg}/${returnPath}` : dateSeg;

  const fsTokens = [];
  if (opts.carryOnBags > 0) {
    fsTokens.push(`cfc=${opts.carryOnBags}`);
  }
  if (opts.checkedBags > 0) {
    fsTokens.push(`bfc=${opts.checkedBags}`);
  }
  if (opts.maxStops === 0) {
    fsTokens.push('stops=~0');
  } else if (opts.maxStops === 1) {
    fsTokens.push('stops=~0,1');
  } else if (opts.maxStops === 2) {
    fsTokens.push('stops=~0,1,2');
  }
  if (opts.kayakAirlines.length > 0) {
    fsTokens.push(`airlines=${opts.kayakAirlines.join(',')}`);
  }

  const url = new URL(
    `https://www.kayak.com/flights/${originPart}-${destPart}/${datePath}/${cabinSeg}/${adultSeg}`
  );
  url.searchParams.set('sort', 'price_a');
  if (fsTokens.length > 0) {
    url.searchParams.set('fs', fsTokens.join(';'));
  }
  if (opts.currency && opts.currency !== 'USD') {
    url.searchParams.set('curr', opts.currency);
  }
  return url.toString();
}

export function summarizeItinerariesByDate(requestedDates, itineraries) {
  return requestedDates.map((date) => {
    const matching = itineraries.filter(
      (it) => (it.departureDate || String(it.departureTime || '').slice(0, 10)) === date
    );
    const cheapest = matching[0] || null;
    return {
      date,
      count: matching.length,
      lowestPerPerson: cheapest ? cheapest.perPersonPrice : null,
      lowestTotalGroup: cheapest ? cheapest.totalGroupPrice : null,
      leadingFlight: cheapest ? cheapest.flightDesignator : null,
      leadingProvider: cheapest ? cheapest.providerLabel : null,
    };
  });
}