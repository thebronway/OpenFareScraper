import { inspectPageBlockState } from './browserHarness.mjs';
import { buildKayakDatePlans, buildResearchKayakUrl, summarizeItinerariesByDate } from './kayakUrlHelper.mjs';

export { buildResearchKayakUrl };

const MAJOR_OTA_PATTERNS = [
  /\bexpedia\b/i,
  /\bpriceline\b/i,
  /\bbooking\.com\b/i,
  /\borbitz\b/i,
  /\btravelocity\b/i,
  /\bcheaptickets\b/i,
  /\bamex\b/i,
  /\bchase\b/i,
  /\bcapital\s*one\b/i,
];

function formatDuration(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  const hrs = Math.floor(m / 60);
  const mins = m % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

const TIER_PRIORITY = {
  airlines: 1,
  major_otas: 2,
  other_otas: 3,
};

const IATA_CARRIER_CODE_REGEX = /^(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2}$/;

export function classifyKayakProvider(
  providerName,
  providerCode,
  isAirlineFlag,
  isHackerFare,
  knownAirlinesMap = null
) {
  if (isHackerFare) {
    return 'other_otas';
  }
  const cleanCode = String(providerCode || '').trim().toUpperCase();
  if (
    isAirlineFlag ||
    (IATA_CARRIER_CODE_REGEX.test(cleanCode) &&
      knownAirlinesMap &&
      knownAirlinesMap.has(cleanCode))
  ) {
    return 'airlines';
  }
  const combined = `${providerName || ''} ${cleanCode}`.trim();
  if (MAJOR_OTA_PATTERNS.some((rx) => rx.test(combined))) {
    return 'major_otas';
  }
  if (
    /airline|airways|air\s+lines|\bdelta\b|\bunited\b|\bamerican\b|\bjetblue\b|\balaska\b|\bsouthwest\b|\bbritish\b|\blufthansa\b|\bair\s+france\b|\bklm\b|\bvirgin\b|\bemirates\b|\bqatar\b|\bicelandair\b|\baer\s+lingus\b/i.test(
      String(providerName || '')
    )
  ) {
    return 'airlines';
  }
  return 'other_otas';
}

function extractPriceNumber(priceObj) {
  if (typeof priceObj === 'number' && Number.isFinite(priceObj)) return priceObj;
  if (!priceObj || typeof priceObj !== 'object') return null;
  if (typeof priceObj.price === 'number') return priceObj.price;
  if (typeof priceObj.amount === 'number') return priceObj.amount;
  if (typeof priceObj.totalPrice === 'number') return priceObj.totalPrice;
  if (typeof priceObj.localizedPrice === 'string') {
    const m = priceObj.localizedPrice.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
    if (m) return Number(m[1]);
  }
  if (typeof priceObj.displayPrice === 'string') {
    const m = priceObj.displayPrice.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
    if (m) return Number(m[1]);
  }
  return null;
}

function parseKayakPollPayloads(pollObjects, opts, allowedDatesSet = null) {
  const legsById = new Map();
  const segmentsById = new Map();
  const airlinesMap = new Map();
  const providersMap = new Map();
  const resultsById = new Map();

  for (const payload of pollObjects) {
    if (!payload || typeof payload !== 'object') continue;

    if (payload.airlines && typeof payload.airlines === 'object') {
      for (const [k, v] of Object.entries(payload.airlines)) {
        airlinesMap.set(k, typeof v === 'string' ? v : v?.name || k);
      }
    }
    if (payload.providers && typeof payload.providers === 'object') {
      for (const [k, v] of Object.entries(payload.providers)) {
        providersMap.set(k, v);
      }
    }
    if (payload.segments && typeof payload.segments === 'object') {
      for (const [k, v] of Object.entries(payload.segments)) {
        segmentsById.set(k, v);
      }
    }
    if (payload.legs && typeof payload.legs === 'object') {
      if (Array.isArray(payload.legs)) {
        for (const leg of payload.legs) {
          if (leg?.id) legsById.set(leg.id, leg);
        }
      } else {
        for (const [k, v] of Object.entries(payload.legs)) {
          legsById.set(k, v);
        }
      }
    }

    const rawResults = Array.isArray(payload.results)
      ? payload.results
      : payload.results && typeof payload.results === 'object'
        ? Object.values(payload.results)
        : [];

    for (const res of rawResults) {
      if (!res || typeof res !== 'object') continue;
      if (res.type && res.type !== 'core' && res.type !== 'flight') continue;
      const id = res.resultId || res.id || JSON.stringify(res.legs || '').slice(0, 80);
      resultsById.set(id, res);
    }
  }

  const itineraries = [];

  for (const res of resultsById.values()) {
    const isHackerFare = Boolean(res.isHackerFare || res.multiTicket || res.fareType === 'HACKER');
    const rawOptions = Array.isArray(res.bookingOptions)
      ? res.bookingOptions
      : Array.isArray(res.options)
        ? res.options
        : res.cheapestProvider
          ? [res.cheapestProvider]
          : [];

    const matchingOptions = [];
    for (const opt of rawOptions) {
      if (!opt || typeof opt !== 'object') continue;
      const pCode = opt.providerCode || opt.provider || opt.code || '';
      const providerMeta = providersMap.get(pCode) || {};
      const pName =
        opt.providerName ||
        opt.displayName ||
        providerMeta.name ||
        providerMeta.displayName ||
        pCode ||
        'Unknown Provider';
      const isAirlineFlag = Boolean(
        opt.isAirline || providerMeta.isAirline || providerMeta.type === 'airline'
      );
      const tier = classifyKayakProvider(
        pName,
        pCode,
        isAirlineFlag,
        isHackerFare || Boolean(opt.isHackerFare),
        airlinesMap
      );

      if (!opts.kayakTiers.has(tier)) continue;

      const unitOrTotal =
        extractPriceNumber(opt.DisplayPrice) ??
        extractPriceNumber(opt.displayPrice) ??
        extractPriceNumber(opt.perPersonPrice) ??
        extractPriceNumber(opt.price) ??
        extractPriceNumber(opt.fees?.totalPrice);

      if (unitOrTotal && unitOrTotal > 0) {
        const explicitTotal = extractPriceNumber(opt.totalPrice);
        let perPersonPrice = unitOrTotal;
        let totalGroupPrice = explicitTotal ?? unitOrTotal * opts.adults;
        if (
          opts.adults > 1 &&
          explicitTotal &&
          Math.abs(unitOrTotal - explicitTotal) < 1 &&
          opt.perPersonPrice
        ) {
          perPersonPrice = extractPriceNumber(opt.perPersonPrice) || unitOrTotal / opts.adults;
        }
        matchingOptions.push({
          providerName: pName,
          providerCode: String(pCode || '').toUpperCase(),
          tier,
          tierRank: TIER_PRIORITY[tier] ?? 9,
          legFarings: Array.isArray(opt.legFarings) ? opt.legFarings : [],
          perPersonPrice: Math.round(perPersonPrice * 100) / 100,
          totalGroupPrice: Math.round(totalGroupPrice * 100) / 100,
          rawReportedPrice: unitOrTotal,
        });
      }
    }

    if (matchingOptions.length === 0) continue;
    // Layer 1 Tie-Breaker: Lowest price wins; on equal price, prefer airlines > major_otas > other_otas
    matchingOptions.sort(
      (a, b) => a.perPersonPrice - b.perPersonPrice || a.tierRank - b.tierRank
    );
    const winningOption = matchingOptions[0];

    const resolveLegSlice = (legIdx, fallbackOrig, fallbackDest) => {
      const legRef = Array.isArray(res.legs) && res.legs.length > legIdx ? res.legs[legIdx] : null;
      const faringLeg = winningOption.legFarings[legIdx] || null;
      const faringLegId = faringLeg?.legId || null;
      const legId = typeof legRef === 'string' ? legRef : legRef?.id || faringLegId;
      const legObj =
        (legId && legsById.get(legId)) ||
        (legRef && typeof legRef === 'object' && Array.isArray(legRef.segments) ? legRef : null);
      if (!legObj) return null;

      const segRefs = Array.isArray(legObj.segments) ? legObj.segments : [];
      let resolvedSegments = segRefs
        .map((s) => {
          if (typeof s === 'string') return segmentsById.get(s);
          if (s && typeof s === 'object') {
            if (typeof s.id === 'string' && segmentsById.has(s.id)) {
              return segmentsById.get(s.id);
            }
            if (s.airline || s.flightNumber) return s;
          }
          return null;
        })
        .filter(Boolean);

      if (resolvedSegments.length === 0 && Array.isArray(faringLeg?.segmentFarings)) {
        resolvedSegments = faringLeg.segmentFarings
          .map((sf) => (sf?.segmentId ? segmentsById.get(sf.segmentId) : null))
          .filter(Boolean);
      }

      const designators = [];
      const layoverAirports = [];
      let primaryCarrier = 'XX';
      let isCodeshare = false;

      for (let i = 0; i < resolvedSegments.length; i++) {
        const seg = resolvedSegments[i];
        const carrier = String(seg.airline || seg.carrier || seg.airlineCode || 'XX').toUpperCase();
        const num = String(seg.flightNumber || seg.number || '').trim();
        if (primaryCarrier === 'XX' && carrier !== 'XX') primaryCarrier = carrier;
        if (seg.operationalDisplay) {
          const carrierName = String(airlinesMap.get(carrier) || '').toLowerCase();
          const opName = String(seg.operationalDisplay).toLowerCase();
          if (carrierName && !opName.includes(carrierName)) {
            isCodeshare = true;
          }
        }
        designators.push(`${carrier}${num}`);
        if (i < resolvedSegments.length - 1 && seg.destination) {
          layoverAirports.push(String(seg.destination).toUpperCase());
        }
      }

      const firstSeg = resolvedSegments[0] || {};
      const lastSeg = resolvedSegments[resolvedSegments.length - 1] || firstSeg;
      const origin = String(legObj.origin || firstSeg.origin || fallbackOrig || '').toUpperCase();
      const destination = String(
        legObj.destination || lastSeg.destination || fallbackDest || ''
      ).toUpperCase();

      const durationMinutes = Number(legObj.duration || legObj.durationMinutes || 0);
      const stops =
        typeof legObj.stops === 'number'
          ? legObj.stops
          : Math.max(0, resolvedSegments.length - 1);

      const departureTime = String(
        legObj.departure || legObj.departureTime || firstSeg.departure || ''
      ).replace('T', ' ').slice(0, 16);
      const arrivalTime = String(
        legObj.arrival || legObj.arrivalTime || lastSeg.arrival || ''
      ).replace('T', ' ').slice(0, 16);
      const departureDate = /^\d{4}-\d{2}-\d{2}/.test(departureTime)
        ? departureTime.slice(0, 10)
        : '';

      return {
        primaryCarrier,
        flightDesignator: designators.join('/') || primaryCarrier,
        isCodeshare,
        layoverAirports,
        origin,
        destination,
        departureDate,
        departureTime,
        arrivalTime,
        duration: formatDuration(durationMinutes),
        durationMinutes,
        stops,
      };
    };

    const outbound = resolveLegSlice(0, opts.origin[0], opts.destination[0]);
    if (!outbound) continue;
    if (opts.maxStops !== undefined && outbound.stops > opts.maxStops) continue;
    if (allowedDatesSet && (!outbound.departureDate || !allowedDatesSet.has(outbound.departureDate))) {
      continue;
    }

    let returnSlice = null;
    if (opts.returnDate) {
      returnSlice = resolveLegSlice(1, opts.returnOrigin[0], opts.returnDestination[0]);
      if (!returnSlice) continue;
      if (opts.maxStops !== undefined && returnSlice.stops > opts.maxStops) continue;
      if (returnSlice.departureDate !== opts.returnDate) continue;
    }

    itineraries.push({
      source: 'kayak',
      airline: outbound.primaryCarrier,
      airlineName: airlinesMap.get(outbound.primaryCarrier) || outbound.primaryCarrier,
      flightDesignator: outbound.flightDesignator,
      isCodeshare: outbound.isCodeshare || Boolean(returnSlice?.isCodeshare),
      layoverAirports: outbound.layoverAirports,
      origin: outbound.origin,
      destination: outbound.destination,
      departureDate: outbound.departureDate,
      departureTime: outbound.departureTime,
      arrivalTime: outbound.arrivalTime,
      duration: outbound.duration,
      durationMinutes: outbound.durationMinutes,
      stops: outbound.stops,
      ...(returnSlice
        ? {
            returnFlightDesignator: returnSlice.flightDesignator,
            returnOrigin: returnSlice.origin,
            returnDestination: returnSlice.destination,
            returnDepartureTime: returnSlice.departureTime,
            returnArrivalTime: returnSlice.arrivalTime,
            returnDuration: returnSlice.duration,
            returnDurationMinutes: returnSlice.durationMinutes,
            returnStops: returnSlice.stops,
            returnLayoverAirports: returnSlice.layoverAirports,
          }
        : {}),
      perPersonPrice: winningOption.perPersonPrice,
      totalGroupPrice: winningOption.totalGroupPrice,
      rawReportedPrice: winningOption.rawReportedPrice,
      providerLabel: `${winningOption.providerName} [${winningOption.tier}]`,
      providerTier: winningOption.tier,
      tierRank: winningOption.tierRank,
      allOptionsCount: matchingOptions.length,
    });
  }

  // Layer 2 Physical-Metal Deduplication:
  // Collapse codeshare/OTA duplicate cards sharing the exact same route, timestamps, stops, and layovers.
  const rawCount = itineraries.length;
  const physicalGroups = new Map();

  for (const item of itineraries) {
    const physicalKey = [
      item.origin,
      item.destination,
      item.departureTime,
      item.arrivalTime,
      item.stops,
      item.layoverAirports.join(','),
      item.returnOrigin || '',
      item.returnDestination || '',
      item.returnDepartureTime || '',
      item.returnArrivalTime || '',
      item.returnStops ?? '',
      Array.isArray(item.returnLayoverAirports) ? item.returnLayoverAirports.join(',') : '',
    ].join('|');

    const existing = physicalGroups.get(physicalKey);
    if (!existing) {
      physicalGroups.set(physicalKey, {
        best: item,
        codeshares: new Set([item.flightDesignator]),
      });
      continue;
    }

    existing.codeshares.add(item.flightDesignator);

    const itemIsBetter =
      item.perPersonPrice < existing.best.perPersonPrice ||
      (item.perPersonPrice === existing.best.perPersonPrice &&
        (item.tierRank < existing.best.tierRank ||
          (item.tierRank === existing.best.tierRank &&
            !item.isCodeshare &&
            existing.best.isCodeshare)));

    if (itemIsBetter) {
      existing.best = item;
    }
  }

  const deduped = [];
  for (const group of physicalGroups.values()) {
    const aliases = Array.from(group.codeshares).filter(
      (code) => code !== group.best.flightDesignator
    );
    deduped.push({
      ...group.best,
      codeshareAliases: aliases,
      rawPreDedupeCount: rawCount,
    });
  }

  return deduped.sort(
    (a, b) => a.perPersonPrice - b.perPersonPrice || a.tierRank - b.tierRank
  );
}

async function parseKayakDomFallback(page, opts) {
  const cards = await page
    .evaluate(() => {
      const nodes = Array.from(
        document.querySelectorAll('[data-resultid], div.nrc6, div[class*="resultInner"]')
      );
      return nodes.slice(0, 30).map((el) => ({
        resultId: el.getAttribute('data-resultid') || '',
        text: el instanceof HTMLElement ? el.innerText : '',
      }));
    })
    .catch(() => []);

  const parsed = [];
  for (const card of cards) {
    const priceMatch = card.text.replace(/,/g, '').match(/(?:\$|€|£|USD|CAD|GBP|EUR)\s*(\d+)/i);
    if (!priceMatch) continue;
    const perPersonPrice = Number(priceMatch[1]);
    if (!perPersonPrice || perPersonPrice <= 0) continue;

    const lines = card.text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const timeLine = lines.find((l) => /\d{1,2}:\d{2}\s*(?:am|pm)?\s*[–—-]/i.test(l)) || '';
    const stopLine = lines.find((l) => /nonstop|\b\d+\s*stops?\b/i.test(l)) || 'nonstop';
    const stops = /nonstop/i.test(stopLine) ? 0 : Number(stopLine.match(/(\d+)\s*stop/i)?.[1] || 0);
    if (opts.maxStops !== undefined && stops > opts.maxStops) continue;

    const durLine = lines.find((l) => /\b\d+h\s*\d*m?\b/i.test(l)) || '';
    const providerLine =
      lines.find((l) => /expedia|priceline|booking\.com|gotogate|kiwi|airlines|delta|united|american|british|lufthansa|virgin/i.test(l)) ||
      'DOM Card';

    const tier = classifyKayakProvider(
      providerLine,
      '',
      false,
      /hacker\s*fare|self-transfer/i.test(card.text)
    );
    if (!opts.kayakTiers.has(tier)) continue;

    parsed.push({
      source: 'kayak-dom',
      airline: 'DOM',
      airlineName: lines[1] || 'KAYAK DOM Card',
      flightDesignator: card.resultId.slice(0, 14) || 'DOM-CARD',
      origin: opts.origin[0],
      destination: opts.destination[0],
      departureTime: timeLine,
      arrivalTime: '',
      duration: durLine,
      durationMinutes: 0,
      stops,
      perPersonPrice,
      totalGroupPrice: perPersonPrice * opts.adults,
      rawReportedPrice: perPersonPrice,
      providerLabel: `${providerLine} [${tier}]`,
      providerTier: tier,
    });
  }
  return parsed.sort((a, b) => a.perPersonPrice - b.perPersonPrice);
}

async function runSingleKayakPlan(session, opts, plan) {
  const startedAt = Date.now();
  const url = buildResearchKayakUrl(opts, plan.dateSegment);
  const allowedDatesSet = new Set(plan.targetDates);
  const page = await session.openKayakPage();
  const pollPayloads = [];
  const observedApiUrls = [];
  let pollCompleteSeen = false;

  let lastPollReceivedAt = 0;
  let lastPollStatus = null;

  const onResponse = async (res) => {
    const rUrl = res.url();
    const ct = (res.headers()['content-type'] || '').toLowerCase();
    if (!ct.includes('json')) return;
    if (!/\/flights\/poll|\/search\/dynamic\/flights|\/search\/.*flights/i.test(rUrl)) return;

    observedApiUrls.push(`${res.status()} ${rUrl.slice(0, 140)}`);
    try {
      const json = await res.json();
      if (
        json &&
        typeof json === 'object' &&
        (json.results !== undefined ||
          json.legs !== undefined ||
          json.segments !== undefined ||
          json.providers !== undefined)
      ) {
        pollPayloads.push(json);
        lastPollReceivedAt = Date.now();
        if (typeof json.status === 'string') {
          lastPollStatus = json.status;
        }
        const statusStr = String(json.status || '').toLowerCase();
        if (
          statusStr === 'complete' ||
          statusStr === 'finished' ||
          json.isComplete === true
        ) {
          pollCompleteSeen = true;
        }
      }
    } catch {
      // Ignore non-JSON or aborted poll responses
    }
  };

  page.on('response', onResponse);

  try {
    const navRes = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 });
    const httpStatus = navRes ? navRes.status() : null;

    const ssrApiResponse = await page
      .evaluate(() => {
        const el = document.getElementById('jsonData_R9DataStorage');
        if (!el || !el.textContent) return null;
        try {
          const root = JSON.parse(el.textContent);
          return root?.serverData?.searchState?.response?.apiResponse ?? null;
        } catch {
          return null;
        }
      })
      .catch(() => null);

    if (ssrApiResponse && typeof ssrApiResponse === 'object' && (ssrApiResponse.results || ssrApiResponse.legs)) {
      pollPayloads.push(ssrApiResponse);
      lastPollReceivedAt = Date.now();
      if (typeof ssrApiResponse.status === 'string') {
        lastPollStatus = ssrApiResponse.status;
      }
      const ssrStatus = String(ssrApiResponse.status || '').toLowerCase();
      if (ssrStatus === 'complete' || ssrStatus === 'finished' || ssrApiResponse.isComplete === true) {
        pollCompleteSeen = true;
      }
    }

    // Wait up to 28s for KAYAK's multi-stage /flights/poll stream to reach status="complete"
    // or achieve 4s of poll quiescence after moving past "first-phase"
    const deadline = Date.now() + 28000;
    while (Date.now() < deadline && !pollCompleteSeen) {
      await page.waitForTimeout(750);
      const quietMs = lastPollReceivedAt > 0 ? Date.now() - lastPollReceivedAt : 0;
      if (
        pollPayloads.length >= 2 &&
        lastPollStatus &&
        lastPollStatus !== 'first-phase' &&
        quietMs >= 3500
      ) {
        break;
      }
      if (pollPayloads.length >= 4 && quietMs >= 5500) {
        break;
      }
    }

    await page.waitForTimeout(Math.min(opts.settleMs, 1500));

    let itineraries = parseKayakPollPayloads(pollPayloads, opts, allowedDatesSet);
    let usedDomFallback = false;
    if (itineraries.length === 0 && plan.targetDates.length === 1) {
      itineraries = await parseKayakDomFallback(
        page,
        { ...opts, departureDate: plan.targetDates[0] }
      );
      usedDomFallback = itineraries.length > 0;
    }

    const blockState = await inspectPageBlockState(
      page,
      'kayak',
      httpStatus,
      itineraries.length > 0
    );

    const lastPoll = pollPayloads[pollPayloads.length - 1] || null;
    const topLevelPollKeys = lastPoll ? Object.keys(lastPoll) : [];

    return {
      plan,
      url,
      finalUrl: page.url(),
      httpStatus,
      durationMs: Date.now() - startedAt,
      blocked: blockState.blocked,
      blockReason: blockState.reason,
      pollCount: pollPayloads.length,
      pollCompleteSeen,
      lastPollStatus,
      rawPreDedupeCount: itineraries[0]?.rawPreDedupeCount ?? itineraries.length,
      topLevelPollKeys,
      usedDomFallback,
      itineraries,
      rawDump: opts.dumpRaw
        ? {
            plan,
            url,
            finalUrl: page.url(),
            httpStatus,
            pollCount: pollPayloads.length,
            pollCompleteSeen,
            observedApiUrls,
            topLevelPollKeys,
            lastPollSample: lastPoll,
          }
        : null,
    };
  } finally {
    page.off('response', onResponse);
    await page.close().catch(() => null);
  }
}

export async function runKayakResearchProbe(session, opts) {
  const overallStartedAt = Date.now();
  const requestedDates =
    Array.isArray(opts.departureDates) && opts.departureDates.length > 0
      ? opts.departureDates
      : [opts.departureDate];
  const datePlans = buildKayakDatePlans(requestedDates, opts.kayakDateMode || 'auto');
  const planRuns = [];

  for (let i = 0; i < datePlans.length; i++) {
    if (i > 0) {
      const jitterMs = 3500 + Math.floor(Math.random() * 2500);
      console.log(
        `  [KAYAK Multi-Window ${i + 1}/${datePlans.length}] Waiting ${jitterMs}ms jitter before ${datePlans[i].dateSegment}...`
      );
      await new Promise((r) => setTimeout(r, jitterMs));
    }
    const runResult = await runSingleKayakPlan(session, opts, datePlans[i]);
    planRuns.push(runResult);
    if (runResult.blocked) {
      break;
    }
  }

  const mergedItineraries = planRuns
    .flatMap((r) => r.itineraries)
    .sort((a, b) => a.perPersonPrice - b.perPersonPrice || (a.tierRank ?? 9) - (b.tierRank ?? 9));

  const firstRun = planRuns[0];
  const lastRun = planRuns[planRuns.length - 1];
  const blockedRun = planRuns.find((r) => r.blocked);

  return {
    provider: 'kayak',
    url: firstRun.url,
    urls: planRuns.map((r) => r.url),
    finalUrl: lastRun.finalUrl,
    finalUrls: planRuns.map((r) => r.finalUrl),
    navigationsRun: planRuns.length,
    dateStrategy: datePlans.map((p) => p.strategy).join(' + '),
    httpStatus: lastRun.httpStatus,
    durationMs: Date.now() - overallStartedAt,
    blocked: Boolean(blockedRun),
    blockReason: blockedRun?.blockReason ?? null,
    pollCount: planRuns.reduce((sum, r) => sum + r.pollCount, 0),
    pollCompleteSeen: planRuns.every((r) => r.pollCompleteSeen),
    lastPollStatus: lastRun.lastPollStatus,
    rawPreDedupeCount: planRuns.reduce((sum, r) => sum + r.rawPreDedupeCount, 0),
    topLevelPollKeys: lastRun.topLevelPollKeys,
    usedDomFallback: planRuns.some((r) => r.usedDomFallback),
    itineraries: mergedItineraries,
    perDateSummary: summarizeItinerariesByDate(requestedDates, mergedItineraries),
    rawDump: opts.dumpRaw
      ? {
          navigationsRun: planRuns.length,
          datePlans,
          runs: planRuns.map((r) => r.rawDump),
        }
      : null,
  };
}