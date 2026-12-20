import fs from 'node:fs';
import path from 'node:path';
import { createResearchBrowserSession } from './browserHarness.mjs';
import { parseCliArgs, printCliHelp } from './cliArgs.mjs';
import { runGoogleResearchProbe } from './googleProbe.mjs';
import { runKayakResearchProbe } from './kayakProbe.mjs';
import { formatArrivalWithDayOffset } from './kayakUrlHelper.mjs';

function printDivider(title) {
  console.log(`\n================================================================================`);
  console.log(` ${title}`);
  console.log(`================================================================================`);
}

function printPerDateSummaryTable(label, currency, perDateSummary) {
  if (!Array.isArray(perDateSummary) || perDateSummary.length <= 1) return;
  console.log(`\n--- ${label}: Per-Date Lowest Fare Comparison ---`);
  const rows = perDateSummary.map((entry) => ({
    Date: entry.date,
    MatchingFlights: entry.count,
    LowestPerPerson:
      entry.lowestPerPerson !== null ? `${currency} ${entry.lowestPerPerson}` : 'None',
    LowestGroupTotal:
      entry.lowestTotalGroup !== null ? `${currency} ${entry.lowestTotalGroup}` : 'None',
    LeadingFlight: entry.leadingFlight ?? '—',
    Provider: entry.leadingProvider ?? '—',
  }));
  console.table(rows);
}

function printItineraryTable(label, currency, adults, itineraries) {
  console.log(`\n--- ${label} (Top ${Math.min(10, itineraries.length)} of ${itineraries.length} matching itineraries) ---`);
  if (itineraries.length === 0) {
    console.log('  (0 matching itineraries extracted)');
    return;
  }

  const rows = itineraries.slice(0, 10).map((it, idx) => {
    const aliasCount = Array.isArray(it.codeshareAliases) ? it.codeshareAliases.length : 0;
    const flightLabel =
      aliasCount > 0
        ? `${it.flightDesignator} (+${aliasCount} cs)`
        : it.flightDesignator;
    const row = {
      '#': idx + 1,
      PerPerson: `${currency} ${it.perPersonPrice}`,
      GroupTotal:
        adults > 1
          ? `${currency} ${it.totalGroupPrice} (${adults}x)`
          : `${currency} ${it.totalGroupPrice}`,
      Flights: flightLabel,
      Route: `${it.origin}->${it.destination}`,
      Depart: it.departureTime,
      Arrive: formatArrivalWithDayOffset(it.departureTime, it.arrivalTime),
      Duration: it.duration,
      Stops:
        it.stops === 0
          ? 'Nonstop'
          : `${it.stops} stop${it.layoverAirports?.length ? ` (${it.layoverAirports.join(',')})` : ''}`,
      Provider: it.providerLabel,
    };

    if (it.returnFlightDesignator) {
      row.Return = `${it.returnFlightDesignator} ${it.returnOrigin}-${it.returnDestination} ${it.returnDepartureTime} (${it.returnStops === 0 ? 'Nonstop' : `${it.returnStops}s`})`;
    }

    return row;
  });

  console.table(rows);
}

function saveRawArtifact(dataDir, prefix, payload) {
  if (!payload) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.join(dataDir, `${prefix}-${stamp}.json`);
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return filePath;
}

async function main() {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`\n[CLI Validation Error] ${err.message}\n`);
    printCliHelp();
    process.exit(1);
  }

  if (opts.help) {
    printCliHelp();
    return;
  }

  printDivider('OpenFareScraper Research & Diagnostic Probe');
  console.log({
    engine: opts.engine,
    tripType: opts.returnDate ? 'round_trip' : 'one_way',
    route: `${opts.origin.join(',')} -> ${opts.destination.join(',')}`,
    departureDates: opts.departureDates.join(', '),
    returnDate: opts.returnDate ?? 'one-way',
    returnRoute: opts.returnDate
      ? `${opts.returnOrigin.join(',')} -> ${opts.returnDestination.join(',')}`
      : 'n/a',
    googleTripType: opts.googleTripType,
    googleSelectOutbound: opts.googleSelectOutbound ?? 'none',
    kayakDateMode: opts.kayakDateMode,
    cabinClass: opts.cabinClass,
    fareTier: opts.fareTier,
    adults: opts.adults,
    carryOnBagsPerPerson: opts.carryOnBags,
    checkedBagsPerPerson: opts.checkedBags,
    currency: opts.currency,
    maxStops: opts.maxStops ?? 'any',
    kayakTiers: Array.from(opts.kayakTiers).join(','),
    dumpRaw: opts.dumpRaw,
  });

  const session = await createResearchBrowserSession(opts.proxyUrl);

  try {
    let googleRes = null;
    let kayakRes = null;

    if (opts.engine === 'google' || opts.engine === 'both' || opts.engine === 'auto-failback') {
      printDivider('Running Google Flights Probe...');
      googleRes = await runGoogleResearchProbe(session, opts);
      console.log(`Navigations:  ${googleRes.navigationsRun} individual Google query(s)`);
      for (const u of googleRes.urls) {
        console.log(`Verify URL:   ${u}`);
      }
      if (googleRes.finalUrl && googleRes.finalUrl !== googleRes.url) {
        console.log(`Final URL:    ${googleRes.finalUrl}`);
      }
      console.log(
        `HTTP Status:  ${googleRes.httpStatus} (${googleRes.durationMs} ms · cards=${googleRes.cardCount ?? 0}, xhrs=${googleRes.shoppingChunkCount ?? 0}, ds1=${googleRes.hasDs1 ?? false})`
      );
      console.log(`Blocked:      ${googleRes.blocked}${googleRes.blockReason ? ` — ${googleRes.blockReason}` : ''}`);
      console.log(`Capabilities:`, googleRes.capabilities);

      printPerDateSummaryTable('Google Flights', opts.currency, googleRes.perDateSummary);
      printItineraryTable('Google Flights Results', opts.currency, opts.adults, googleRes.itineraries);

      if (googleRes.step2) {
        console.log(`\n[Google Step 2 — Returning Flights after selecting outbound #${googleRes.step2.selectedIndex}]`);
        console.log(`Step 2 URL:   ${googleRes.step2.url}`);
        console.log(`Step 2 XHRs:  ${googleRes.step2.shoppingChunkCount}`);
        printItineraryTable(
          'Google Flights Returning Results (Step 2)',
          opts.currency,
          opts.adults,
          googleRes.step2.returnItineraries
        );
      }

      if (opts.dumpRaw && googleRes.rawDump) {
        const saved = saveRawArtifact(session.dataDir, 'google-probe', googleRes.rawDump);
        console.log(`Saved Google raw diagnostic dump -> ${saved}`);
      }
    }

    const shouldRunKayak =
      opts.engine === 'kayak' ||
      opts.engine === 'both' ||
      (opts.engine === 'auto-failback' &&
        (googleRes?.blocked ||
          googleRes?.capabilities?.requiresFailback ||
          (googleRes?.itineraries?.length ?? 0) === 0));

    if (opts.engine === 'auto-failback') {
      if (shouldRunKayak) {
        const reasons = googleRes?.blocked
          ? [googleRes.blockReason]
          : googleRes?.capabilities?.failbackReasons?.length
            ? googleRes.capabilities.failbackReasons
            : ['Google returned 0 matching itineraries'];
        console.log(`\n[Auto-Failback Triggered] Failing over immediately from Google Flights to KAYAK (0ms cross-engine wait) because:`);
        for (const r of reasons) console.log(`  - ${r}`);
      } else {
        console.log(
          `\n[Auto-Failback Not Needed] Google Flights satisfied all fare-tier & baggage requirements natively.`
        );
      }
    }

    if (shouldRunKayak) {
      printDivider('Running KAYAK Probe...');
      kayakRes = await runKayakResearchProbe(session, opts);
      console.log(
        `Navigations:    ${kayakRes.navigationsRun} KAYAK query(s) [strategy: ${kayakRes.dateStrategy}]`
      );
      for (const u of kayakRes.urls) {
        console.log(`Verify URL:     ${u}`);
      }
      if (kayakRes.finalUrl !== kayakRes.url) {
        console.log(`Final Redirect: ${kayakRes.finalUrl}`);
      }
      console.log(`HTTP Status:    ${kayakRes.httpStatus} (${kayakRes.durationMs} ms)`);
      console.log(`Blocked:        ${kayakRes.blocked}${kayakRes.blockReason ? ` — ${kayakRes.blockReason}` : ''}`);
      console.log(
        `Poll Telemetry: ${kayakRes.pollCount} JSON polls (finalStatus=${kayakRes.lastPollStatus ?? 'n/a'}, complete=${kayakRes.pollCompleteSeen}, domFallback=${kayakRes.usedDomFallback})`
      );
      console.log(
        `Deduplication:  Collapsed ${kayakRes.rawPreDedupeCount} raw provider/codeshare cards -> ${kayakRes.itineraries.length} unique physical flights`
      );
      if (kayakRes.topLevelPollKeys.length > 0) {
        console.log(`Poll JSON Keys: ${kayakRes.topLevelPollKeys.join(', ')}`);
      }

      printPerDateSummaryTable('KAYAK', opts.currency, kayakRes.perDateSummary);
      printItineraryTable('KAYAK Results', opts.currency, opts.adults, kayakRes.itineraries);

      if (opts.dumpRaw && kayakRes.rawDump) {
        const saved = saveRawArtifact(session.dataDir, 'kayak-probe', kayakRes.rawDump);
        console.log(`Saved KAYAK raw diagnostic dump -> ${saved}`);
      }
    }
  } finally {
    await session.close();
  }
}

main().catch((err) => {
  console.error('\n[Fatal Research Probe Error]', err);
  process.exit(1);
});