import { inspectPageBlockState } from './browserHarness.mjs';
import { buildResearchGoogleUrl, inspectAndEnsureGoogleCapabilities } from './googleUrlAndBags.mjs';
import { summarizeItinerariesByDate } from './kayakUrlHelper.mjs';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDuration(minutes) {
  const m = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(m / 60);
  const mins = m % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function extractBalancedJson(source, startIndex) {
  const openChar = source[startIndex];
  const closeChar = openChar === '[' ? ']' : openChar === '{' ? '}' : null;
  if (!closeChar) return null;

  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = startIndex; i < source.length; i++) {
    const ch = source[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return source.slice(startIndex, i + 1);
    }
  }
  return null;
}

function extractDs1FromHtml(html) {
  const rx = /AF_initDataCallback\s*\(\s*\{[\s\S]*?key\s*:\s*['"]ds:1['"][\s\S]*?data\s*:\s*/g;
  const match = rx.exec(html);
  if (!match) return null;
  const start = match.index + match[0].length;
  for (let i = start; i < Math.min(html.length, start + 64); i++) {
    if (html[i] === '[' || html[i] === '{') {
      return extractBalancedJson(html, i);
    }
  }
  return null;
}

function formatTupleTimestamp(dateTuple, timeTuple, fallbackDate) {
  const dateStr =
    Array.isArray(dateTuple) && typeof dateTuple[0] === 'number'
      ? `${dateTuple[0]}-${pad2(dateTuple[1])}-${pad2(dateTuple[2])}`
      : fallbackDate;
  const hr = Array.isArray(timeTuple) && typeof timeTuple[0] === 'number' ? timeTuple[0] : 0;
  const min = Array.isArray(timeTuple) && typeof timeTuple[1] === 'number' ? timeTuple[1] : 0;
  return `${dateStr} ${pad2(hr)}:${pad2(min)}`;
}

function walkGoogleFlightNodes(node, fallbackDate, adults, out) {
  if (!Array.isArray(node)) return;

  if (
    node.length >= 2 &&
    Array.isArray(node[0]) &&
    node[0].length >= 10 &&
    Array.isArray(node[1])
  ) {
    const summary = node[0];
    const priceBlock = node[1];
    const legs = Array.isArray(summary[2]) ? summary[2] : [];
    const firstLeg = Array.isArray(legs[0]) ? legs[0] : null;
    const lastLeg = legs.length > 0 && Array.isArray(legs[legs.length - 1]) ? legs[legs.length - 1] : firstLeg;

    const origin =
      typeof summary[3] === 'string' && /^[A-Z]{3}$/.test(summary[3])
        ? summary[3]
        : typeof firstLeg?.[3] === 'string'
          ? firstLeg[3]
          : null;
    const destination =
      typeof summary[6] === 'string' && /^[A-Z]{3}$/.test(summary[6])
        ? summary[6]
        : typeof lastLeg?.[6] === 'string'
          ? lastLeg[6]
          : null;

    let rawReportedPrice = null;
    if (Array.isArray(priceBlock[0]) && typeof priceBlock[0][1] === 'number') {
      rawReportedPrice = priceBlock[0][1];
    } else if (typeof priceBlock[1] === 'number') {
      rawReportedPrice = priceBlock[1];
    }

    if (origin && destination && rawReportedPrice && rawReportedPrice > 0 && legs.length > 0) {
      const legDesignators = [];
      let primaryCarrier = 'XX';
      let primaryCarrierName = '';

      for (const leg of legs) {
        if (!Array.isArray(leg)) continue;
        const meta = Array.isArray(leg[22]) ? leg[22] : [];
        const code = typeof meta[0] === 'string' ? meta[0] : 'XX';
        const num = meta[1] !== undefined && meta[1] !== null ? String(meta[1]) : '';
        if (primaryCarrier === 'XX' && code !== 'XX') {
          primaryCarrier = code;
          primaryCarrierName = typeof meta[3] === 'string' ? meta[3] : code;
        }
        legDesignators.push(`${code}${num}`);
      }

      const durationMinutes = typeof summary[9] === 'number' ? summary[9] : 0;
      const stops = Math.max(0, legs.length - 1);

      // Google Flights GetShoppingResults / ds:1 reports TOTAL price across all requested passengers
      // when adults > 1. We record both rawReportedPrice and perPersonPrice so CLI verification is crystal clear.
      const perPersonPrice =
        adults > 1 ? Math.round((rawReportedPrice / adults) * 100) / 100 : rawReportedPrice;
      const departureTime = formatTupleTimestamp(summary[4], summary[5], fallbackDate);
      const arrivalTime = formatTupleTimestamp(summary[7], summary[8], fallbackDate);

      out.push({
        source: 'google',
        airline: primaryCarrier,
        airlineName: primaryCarrierName || primaryCarrier,
        flightDesignator: legDesignators.join('/'),
        origin,
        destination,
        departureDate: departureTime.slice(0, 10),
        departureTime,
        arrivalTime,
        duration: formatDuration(durationMinutes),
        durationMinutes,
        stops,
        perPersonPrice,
        totalGroupPrice: rawReportedPrice,
        rawReportedPrice,
        providerLabel: `${primaryCarrierName || primaryCarrier} (Google Direct)`,
        providerTier: 'airlines',
      });
      return;
    }
  }

  for (const child of node) {
    if (Array.isArray(child)) {
      walkGoogleFlightNodes(child, fallbackDate, adults, out);
    }
  }
}

function parseGooglePayloads(rawChunks, opts) {
  const items = [];
  for (const chunk of rawChunks) {
    const cleaned = chunk.replace(/^\)\]\}'\s*\n?/, '').trim();
    if (!cleaned) continue;
    try {
      walkGoogleFlightNodes(JSON.parse(cleaned), opts.departureDate, opts.adults, items);
    } catch {
      for (const line of cleaned.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('[')) continue;
        try {
          const outer = JSON.parse(trimmed);
          if (Array.isArray(outer)) {
            for (const entry of outer) {
              if (Array.isArray(entry) && typeof entry[2] === 'string') {
                walkGoogleFlightNodes(
                  JSON.parse(entry[2]),
                  opts.departureDate,
                  opts.adults,
                  items
                );
              }
            }
          }
        } catch {
          // Ignore non-JSON envelope lines
        }
      }
    }
  }

  const allowedOrigins = new Set(opts.origin);
  const allowedDests = new Set(opts.destination);
  const seen = new Set();
  const deduped = [];

  for (const item of items) {
    if (!allowedOrigins.has(item.origin) || !allowedDests.has(item.destination)) continue;
    if (item.departureDate !== opts.departureDate) continue;
    if (opts.maxStops !== undefined && item.stops > opts.maxStops) continue;
    const key = `${item.flightDesignator}|${item.departureTime}|${item.rawReportedPrice}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(item);
    }
  }

  return deduped.sort((a, b) => a.perPersonPrice - b.perPersonPrice);
}

async function runSingleDateGoogleProbe(session, singleDateOpts) {
  const startedAt = Date.now();
  const url = buildResearchGoogleUrl(singleDateOpts);
  const page = await session.openGooglePage();
  const shoppingPayloads = [];

  const onResponse = async (res) => {
    const rUrl = res.url();
    const isShopping = rUrl.includes('GetShoppingResults');
    const isFrontendData =
      rUrl.includes('/_/FlightsFrontendUi/data/') &&
      !/GetCalendar|PriceInsights|Explore|Autocomplete|Location/i.test(rUrl);
    if (!isShopping && !isFrontendData) return;
    try {
      const txt = await res.text();
      if (txt && txt.length > 100 && !txt.includes('ErrorResponse')) {
        shoppingPayloads.push(txt);
      }
    } catch {
      // Ignore aborted streams
    }
  };

  page.on('response', onResponse);

  try {
    const navRes = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
    const httpStatus = navRes ? navRes.status() : null;

    await page
      .waitForFunction(
        () => Boolean(document.querySelector('div[role="main"] ul.Rk10dc > li')),
        { timeout: 20000 }
      )
      .catch(() => null);

    await page.waitForTimeout(singleDateOpts.settleMs);

    const capabilities = await inspectAndEnsureGoogleCapabilities(page, singleDateOpts);
    if (capabilities.triggeredUiBagUpdate) {
      // Capture fresh XHR after clicking UI bag steppers
      shoppingPayloads.length = 0;
      await page.waitForTimeout(singleDateOpts.settleMs);
    }

    const html = await page.content();
    const ds1 = extractDs1FromHtml(html);
    if (singleDateOpts.dumpRaw) {
      let ds1Summary = 'null';
      if (ds1) {
        try {
          const parsedDs1 = JSON.parse(ds1);
          ds1Summary = Array.isArray(parsedDs1)
            ? `Array(len=${parsedDs1.length}) childLens=[${parsedDs1
                .slice(0, 8)
                .map((c) => (Array.isArray(c) ? `arr(${c.length})` : typeof c))
                .join(', ')}]`
            : typeof parsedDs1;
        } catch {
          ds1Summary = `unparsed(len=${ds1.length})`;
        }
      }
      const mainSnippet = await page
        .evaluate(() => (document.querySelector('div[role="main"]')?.innerText || document.body?.innerText || '').slice(0, 500))
        .catch(() => '');
      console.log(`  [Google Round-Trip Diag] ds1=${ds1Summary}`);
      console.log(`  [Google Round-Trip Main Snippet] ${JSON.stringify(mainSnippet)}`);
    }
    const candidatePayloads = [...shoppingPayloads];
    if (!capabilities.triggeredUiBagUpdate && ds1) {
      candidatePayloads.push(ds1);
    }

    const parseOpts =
      singleDateOpts.returnDate &&
      Array.isArray(singleDateOpts.outboundLegs) &&
      singleDateOpts.outboundLegs.length > 0
        ? {
            ...singleDateOpts,
            origin: singleDateOpts.returnOrigin,
            destination: singleDateOpts.returnDestination,
            departureDate: singleDateOpts.returnDate,
          }
        : singleDateOpts;
    const itineraries = parseGooglePayloads(candidatePayloads, parseOpts);
    const cardCount = await page
      .locator('div[role="main"] ul.Rk10dc > li')
      .count()
      .catch(() => 0);
    const blockState = await inspectPageBlockState(
      page,
      'google',
      httpStatus,
      itineraries.length > 0
    );

    let step2 = null;
    if (
      singleDateOpts.returnDate &&
      singleDateOpts.googleSelectOutbound !== undefined &&
      !blockState.blocked
    ) {
      const cards = page.locator('div[role="main"] ul.Rk10dc > li');
      const targetIdx = singleDateOpts.googleSelectOutbound;
      if (targetIdx < cardCount) {
        const preStep2Count = shoppingPayloads.length;
        await cards.nth(targetIdx).click({ timeout: 5000 }).catch(() => null);
        await page
          .waitForResponse(
            (res) => res.url().includes('GetShoppingResults') && res.status() === 200,
            { timeout: 12000 }
          )
          .catch(() => null);
        await page.waitForTimeout(singleDateOpts.settleMs);

        const step2Payloads = shoppingPayloads.slice(preStep2Count);
        const step2Url = page.url();
        const returnItineraries = parseGooglePayloads(step2Payloads, {
          ...singleDateOpts,
          origin: singleDateOpts.returnOrigin,
          destination: singleDateOpts.returnDestination,
          departureDate: singleDateOpts.returnDate,
        });

        step2 = {
          selectedIndex: targetIdx,
          url: step2Url,
          shoppingChunkCount: step2Payloads.length,
          returnItineraries,
          rawSample: singleDateOpts.dumpRaw
            ? step2Payloads.slice(0, 2).map((p) => p.slice(0, 60000))
            : null,
        };
      }
    }

    return {
      departureDate: singleDateOpts.departureDate,
      url,
      finalUrl: page.url(),
      httpStatus,
      cardCount,
      shoppingChunkCount: shoppingPayloads.length,
      hasDs1: Boolean(ds1),
      durationMs: Date.now() - startedAt,
      blocked: blockState.blocked,
      blockReason: blockState.reason,
      capabilities,
      itineraries,
      step2,
      rawDump: singleDateOpts.dumpRaw
        ? {
            departureDate: singleDateOpts.departureDate,
            url,
            httpStatus,
            capabilities,
            shoppingChunkCount: shoppingPayloads.length,
            hasDs1: Boolean(ds1),
            samplePayloads: candidatePayloads.slice(0, 2).map((p) => p.slice(0, 60000)),
            step2,
          }
        : null,
    };
  } finally {
    page.off('response', onResponse);
    await page.close().catch(() => null);
  }
}

export async function runGoogleResearchProbe(session, opts) {
  const overallStartedAt = Date.now();
  const requestedDates =
    Array.isArray(opts.departureDates) && opts.departureDates.length > 0
      ? opts.departureDates
      : [opts.departureDate];

  const runs = [];
  for (let i = 0; i < requestedDates.length; i++) {
    const targetDate = requestedDates[i];
    if (i > 0) {
      const jitterMs = 3500 + Math.floor(Math.random() * 2500);
      console.log(
        `  [Google Multi-Date ${i + 1}/${requestedDates.length}] Waiting ${jitterMs}ms jitter before ${targetDate}...`
      );
      await new Promise((r) => setTimeout(r, jitterMs));
    }

    const singleRun = await runSingleDateGoogleProbe(session, {
      ...opts,
      departureDate: targetDate,
    });
    runs.push(singleRun);

    // Fast-exit remaining dates if upstream blocked or if auto-failback already detected missing route capability
    if (
      singleRun.blocked ||
      (opts.engine === 'auto-failback' && singleRun.capabilities?.requiresFailback)
    ) {
      break;
    }
  }

  const mergedItineraries = runs
    .flatMap((r) => r.itineraries)
    .sort((a, b) => a.perPersonPrice - b.perPersonPrice);

  const firstRun = runs[0];
  const lastRun = runs[runs.length - 1];
  const blockedRun = runs.find((r) => r.blocked);
  const allFailbackReasons = Array.from(
    new Set(runs.flatMap((r) => r.capabilities?.failbackReasons || []))
  );

  const combinedCapabilities = {
    ...firstRun.capabilities,
    requiresFailback: runs.some((r) => r.capabilities?.requiresFailback),
    failbackReasons: allFailbackReasons,
  };

  return {
    provider: 'google',
    url: firstRun.url,
    finalUrl: firstRun.finalUrl,
    urls: runs.map((r) => r.url),
    navigationsRun: runs.length,
    httpStatus: lastRun.httpStatus,
    cardCount: firstRun.cardCount,
    shoppingChunkCount: firstRun.shoppingChunkCount,
    hasDs1: firstRun.hasDs1,
    durationMs: Date.now() - overallStartedAt,
    blocked: Boolean(blockedRun),
    blockReason: blockedRun?.blockReason ?? null,
    capabilities: combinedCapabilities,
    itineraries: mergedItineraries,
    step2: firstRun.step2 ?? null,
    perDateSummary: summarizeItinerariesByDate(requestedDates, mergedItineraries),
    rawDump: opts.dumpRaw
      ? {
          navigationsRun: runs.length,
          requestedDates,
          runs: runs.map((r) => r.rawDump),
        }
      : null,
  };
}