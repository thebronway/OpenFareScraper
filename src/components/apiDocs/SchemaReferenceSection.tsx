'use client';

const HEALTH_RESPONSE_FIELDS = [
  { field: 'status', type: 'string', nullable: 'No', desc: 'Service health indicator: "ok", "rate_limited", "cooldown", or "paused".' },
  { field: 'state', type: 'string', nullable: 'No', desc: 'Operational state: "ready", "rate_limited", "cooldown", or "paused".' },
  { field: 'version', type: 'string', nullable: 'No', desc: 'Running semantic version from package.json.' },
  { field: 'apiVersion', type: 'string', nullable: 'No', desc: 'REST API major version identifier ("v1").' },
  { field: 'latestVersion', type: 'string | null', nullable: 'Yes', desc: 'Latest release version synced from GitHub every 24 hours, or null if not yet checked.' },
  { field: 'updateAvailable', type: 'boolean', nullable: 'No', desc: 'true when latestVersion is newer than running version.' },
  { field: 'announcements', type: 'AnnouncementItem[]', nullable: 'No', desc: 'Active, non-expired info/warning notices matching current version (id, severity, title, message, linkUrl, linkText, maxVersion, expiresAt).' },
  { field: 'paused', type: 'boolean', nullable: 'No', desc: 'true when Global Pause is enabled by an administrator.' },
  { field: 'statusReason', type: 'string | null', nullable: 'Yes', desc: 'Diagnostic reason when paused, rate_limited, or cooldown; null when ready.' },
  { field: 'retryAfter', type: 'string | null', nullable: 'Yes', desc: 'ISO 8601 UTC timestamp when cooldown or rate limit resets, or null.' },
  { field: 'queueDepth', type: 'integer', nullable: 'No', desc: 'Number of scrape jobs waiting or executing in the serial FIFO queue.' },
  { field: 'routingMode', type: 'string', nullable: 'No', desc: 'Active dual-engine routing policy: "us_ca_google_else_kayak", "google_only", "kayak_only", or "both".' },
  { field: 'googleFailbackToKayak', type: 'boolean', nullable: 'No', desc: 'true when automatic Google-to-KAYAK capability and cooldown failback is enabled.' },
  { field: 'pacing', type: 'object', nullable: 'No', desc: 'Configured per-engine pacing ({ google, kayak } with minJitterMs, maxJitterMs, settleDelayMs).' },
  { field: 'typicalSearchMs', type: 'object', nullable: 'No', desc: 'Usual single-date search time per engine ({ google, kayak } with oneWayMs and roundTripMs): the median of the last 20 successful searches, or null until there have been 3. Added in v0.7.14.' },
  { field: 'engines', type: 'object', nullable: 'No', desc: 'Independent per-engine status, circuit breaker, consecutiveErrors, degraded flag, retryAfter, and rolling usage ({ google, kayak }).' },
];

const SCRAPE_RESPONSE_FIELDS = [
  { field: 'status', type: 'string', nullable: 'No', desc: 'Execution outcome enum: "Success", "SoldOut", "RateLimited", "Paused", "Error", or "Cancelled".' },
  { field: 'price', type: 'number | null', nullable: 'Yes', desc: 'Lowest per-person fare among sorted itineraries, or null when empty.' },
  { field: 'totalPrice', type: 'number | null', nullable: 'Yes', desc: 'Group total fare (price × passengers) for itineraries[0], or null when empty.' },
  { field: 'currency', type: 'string', nullable: 'No', desc: 'Normalized 3-letter ISO 4217 currency code of returned prices.' },
  { field: 'leadingAirline', type: 'string | null', nullable: 'Yes', desc: 'Operating 2-character IATA carrier code of itineraries[0], or null when empty.' },
  { field: 'leadingFlightNumber', type: 'string | null', nullable: 'Yes', desc: 'Flight designator of itineraries[0] (first segment), or null when empty.' },
  { field: 'itineraries', type: 'RouteItinerary[]', nullable: 'No', desc: 'Deduplicated matching flight options sorted ascending by per-person price.' },
  { field: 'errorMessage', type: 'string | null', nullable: 'Yes', desc: 'Diagnostic error or rate-limit message when status is RateLimited, Paused, or Error, and the page-load count when Cancelled.' },
  { field: 'meta.durationMs', type: 'integer', nullable: 'No', desc: 'Server-side scrape execution duration in milliseconds (excluding queue wait).' },
  { field: 'meta.tripType', type: 'string', nullable: 'No', desc: 'Resolved trip mode: "one_way" or "round_trip".' },
  { field: 'meta.returnDate', type: 'string | null', nullable: 'Yes', desc: 'Requested YYYY-MM-DD return date on round-trip queries, or null on one-way.' },
  { field: 'meta.provider', type: 'string', nullable: 'No', desc: 'Engine(s) that produced the result: "google", "kayak", or "both".' },
  { field: 'meta.failbackUsed', type: 'boolean', nullable: 'No', desc: 'true when the orchestrator automatically failed back from Google Flights to KAYAK.' },
  { field: 'meta.failbackReasons', type: 'string[]', nullable: 'No', desc: 'Diagnostic capability or cooldown reasons that triggered failback (empty when none).' },
  { field: 'meta.degradedFilters', type: 'string[]', nullable: 'No', desc: 'Machine-readable unapplied filters: "exclude_basic_economy", "carry_on_bags", or "checked_bags" (empty when all requested filters were natively enforced).' },
  { field: 'meta.warnings', type: 'string[]', nullable: 'No', desc: 'Machine-readable notices about the results (empty when none apply). "airline_prices_may_be_missing" means KAYAK searched a trip with different return airports as multi-city, which can leave out prices sold by the airline itself. "matching_trips_may_be_missing" means KAYAK searched such a trip as a round trip, because a bag was requested or one airline was named for both flights. Its limited list mixes every airport combination, so matching trips can be missing, and finding none does not mean the trip is sold out. "google_results_incomplete" means Google Flights would not load its full flight list for at least one date, even after retries, so only its first results are included.' },
  { field: 'meta.jitterMs', type: 'integer', nullable: 'No', desc: 'Actual inter-navigation / failback jitter wait time in milliseconds.' },
  { field: 'meta.navigationsRun', type: 'integer', nullable: 'No', desc: 'Total browser navigations executed across multi-date windows or failback.' },
  { field: 'meta.passengers', type: 'integer', nullable: 'No', desc: 'Adult passenger count applied to the scrape (1–9).' },
  { field: 'meta.carryOnBags', type: 'integer', nullable: 'No', desc: 'Carry-on bags per passenger applied to the scrape (0–1).' },
  { field: 'meta.checkedBags', type: 'integer', nullable: 'No', desc: 'Checked bags per passenger applied to the scrape (0–2).' },
  { field: 'meta.requestedDates', type: 'string[]', nullable: 'No', desc: 'Normalized sorted YYYY-MM-DD departure dates queried.' },
  { field: 'meta.retryAfter', type: 'string | null', nullable: 'Yes', desc: 'ISO 8601 UTC timestamp indicating when caller may retry on RateLimited.' },
  { field: 'meta.rawPayload', type: 'string | null', nullable: 'Yes', desc: 'Truncated raw upstream payload snippet (max 51,200 bytes) when includeRaw: true.' },
];

const ROUTE_ITINERARY_FIELDS = [
  { field: 'airline', type: 'string', nullable: 'No', desc: '2-character uppercase IATA carrier code (e.g. "UA", "AS", "F9").' },
  { field: 'airlineName', type: 'string', nullable: 'No', desc: 'Resolved full carrier name (e.g. "United Airlines").' },
  { field: 'flightNumber', type: 'string', nullable: 'No', desc: 'Primary flight designator (or slash-delimited multi-leg string).' },
  { field: 'origin', type: 'string', nullable: 'No', desc: '3-letter uppercase IATA departure airport code.' },
  { field: 'destination', type: 'string', nullable: 'No', desc: '3-letter uppercase IATA final arrival airport code.' },
  { field: 'price', type: 'number', nullable: 'No', desc: 'Normalized per-person fare (one-way or round-trip) in requested currency.' },
  { field: 'totalPrice', type: 'number', nullable: 'No', desc: 'Total group fare (perPerson × passengers) in requested currency.' },
  { field: 'departureTime', type: 'string', nullable: 'No', desc: 'Local departure timestamp formatted as "YYYY-MM-DD HH:MM".' },
  { field: 'arrivalTime', type: 'string', nullable: 'No', desc: 'Local arrival timestamp formatted as "YYYY-MM-DD HH:MM".' },
  { field: 'duration', type: 'string', nullable: 'No', desc: 'Human-readable total elapsed duration (e.g. "6h 22m").' },
  { field: 'durationMinutes', type: 'integer', nullable: 'No', desc: 'Total elapsed duration in integer minutes.' },
  { field: 'stops', type: 'integer', nullable: 'No', desc: 'Number of intermediate connection stops (0 = nonstop).' },
  { field: 'isNonstop', type: 'boolean', nullable: 'No', desc: 'Convenience boolean equal to stops === 0.' },
  { field: 'layoverAirports', type: 'string[]', nullable: 'No', desc: 'Ordered 3-letter uppercase IATA codes for intermediate connection airports.' },
  { field: 'maxLayoverMinutes', type: 'integer | null', nullable: 'Yes', desc: 'Longest connection duration in minutes when stops >= 1; null when nonstop.' },
  { field: 'provider', type: 'string', nullable: 'No', desc: 'Source engine for this itinerary: "google" or "kayak".' },
  { field: 'bookingProvider', type: 'string', nullable: 'Yes', desc: 'Winning KAYAK booking provider name (e.g. "British Airways", "Expedia").' },
  { field: 'bookingProviderTier', type: 'string', nullable: 'Yes', desc: 'KAYAK tier classification: "airlines", "major_otas", or "other_otas".' },
  { field: 'codeshares', type: 'string[]', nullable: 'Yes', desc: 'Alternate codeshare flight designators collapsed into this physical flight.' },
  { field: 'legs', type: 'RouteSegment[]', nullable: 'No', desc: 'Ordered operating flight segments (airline, flightNumber, origin, destination, departureTime, arrivalTime, durationMinutes).' },
  { field: 'airportChanges', type: 'AirportChange[]', nullable: 'Yes', desc: 'Present only when a connection changes airports: each entry gives the airport the traveller lands at (arrive) and the different airport the next leg leaves from (depart), e.g. LGA → EWR. Added in v0.7.15.' },
  { field: 'returnSlice', type: 'ReturnFlightSlice', nullable: 'Yes', desc: 'Paired return flight slice (airline, flightNumber, origin, destination, departureTime, arrivalTime, duration, stops, layoverAirports, legs[], airportChanges[], codeshares[]) on round-trip queries.' },
];

const SCRAPE_LEG_INPUT_FIELDS = [
  { field: 'airline', type: 'string', required: 'Yes', desc: 'Operating 2-character uppercase IATA carrier code (e.g. "UA", "OO").' },
  { field: 'bookingAirline', type: 'string | null', required: 'No', desc: 'Optional marketing/codeshare carrier code (e.g. "UA" when operated by "OO").' },
  { field: 'flightNumber', type: 'string', required: 'Yes', desc: 'Segment flight designator (1–8 alphanumeric characters, e.g. "1283" or "UA1283").' },
  { field: 'origin', type: 'string', required: 'Yes', desc: '3-letter uppercase IATA departure airport code for this segment.' },
  { field: 'destination', type: 'string', required: 'Yes', desc: '3-letter uppercase IATA arrival airport code for this segment.' },
];

const STATUS_MATRIX = [
  { http: '200 OK', status: '"Success"', badge: 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60', condition: 'Scrape succeeded and itineraries.length > 0.', action: 'Persist prices, update lowest fare, and evaluate alert rules.' },
  { http: '200 OK', status: '"SoldOut"', badge: 'bg-slate-800/70 text-slate-300 border-slate-700', condition: 'Active engine loaded cleanly, but 0 itineraries matched filters.', action: 'Record SoldOut check; keep provider marked healthy.' },
  { http: '400 Bad Request', status: '"Error"', badge: 'bg-rose-950/60 text-rose-300 border-rose-800/60', condition: 'Request JSON failed Zod schema validation.', action: 'Fix caller payload; do not retry unchanged request.' },
  { http: '401 Unauthorized', status: '"Error"', badge: 'bg-rose-950/60 text-rose-300 border-rose-800/60', condition: 'Missing, malformed, or revoked Bearer / X-API-Key token.', action: 'Surface authentication error until API key is updated.' },
  { http: '429 Too Many Requests', status: '"RateLimited"', badge: 'bg-amber-950/60 text-amber-300 border-amber-800/60', condition: 'Rolling hourly/daily quota exhausted or circuit breaker active.', action: 'Respect Retry-After header and fail over to next data source.' },
  { http: '499 (Cancelled)', status: '"Cancelled"', badge: 'bg-slate-800/70 text-slate-300 border-slate-700', condition: 'Cancelled with POST /api/v1/scrape/{scrapeId}/cancel, or the client disconnected. Streamed replies report it in the result line.', action: 'Treat as a deliberate stop, not a failure; keep any step_result itineraries already received.' },
  { http: '502 Bad Gateway', status: '"Error"', badge: 'bg-rose-950/60 text-rose-300 border-rose-800/60', condition: 'Chromium timeout, network error, or upstream CAPTCHA/403 block.', action: 'Log failure and fail over to next configured data source.' },
  { http: '503 Service Unavailable', status: '"Paused"', badge: 'bg-amber-950/60 text-amber-300 border-amber-800/60', condition: 'Global Pause enabled by an administrator.', action: 'Skip scraper and fail over without consuming quota.' },
];

export default function SchemaReferenceSection() {
  return (
    <div className="space-y-6 pt-2">
      <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-100">
          HTTP Status Code &amp; Outcome Matrix
        </h3>
        <div className="border border-gunmetal-border rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gunmetal-canvas/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-gunmetal-border">
              <tr>
                <th className="px-3 py-2">HTTP Status</th>
                <th className="px-3 py-2">body.status</th>
                <th className="px-3 py-2">Condition</th>
                <th className="px-3 py-2">Consumer Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gunmetal-border">
              {STATUS_MATRIX.map((row) => (
                <tr key={`${row.http}-${row.status}`}>
                  <td className="px-3 py-2 font-mono text-slate-100 whitespace-nowrap">
                    {row.http}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono font-semibold ${row.badge}`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-300">{row.condition}</td>
                  <td className="px-3 py-2 text-gunmetal-muted">{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-100">
          Response Schema: <code className="text-sky-300">HealthResponse</code>
        </h3>
        <div className="border border-gunmetal-border rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gunmetal-canvas/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-gunmetal-border">
              <tr>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Nullable</th>
                <th className="px-3 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gunmetal-border">
              {HEALTH_RESPONSE_FIELDS.map((row) => (
                <tr key={row.field}>
                  <td className="px-3 py-2 font-mono text-slate-100 whitespace-nowrap">
                    {row.field}
                  </td>
                  <td className="px-3 py-2 font-mono text-sky-300 whitespace-nowrap">
                    {row.type}
                  </td>
                  <td className="px-3 py-2 text-gunmetal-muted whitespace-nowrap">
                    {row.nullable}
                  </td>
                  <td className="px-3 py-2 text-slate-300">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-100">
          Response Schema: <code className="text-sky-300">ScrapeResponse</code>
        </h3>
        <div className="border border-gunmetal-border rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gunmetal-canvas/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-gunmetal-border">
              <tr>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Nullable</th>
                <th className="px-3 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gunmetal-border">
              {SCRAPE_RESPONSE_FIELDS.map((row) => (
                <tr key={row.field}>
                  <td className="px-3 py-2 font-mono text-slate-100 whitespace-nowrap">
                    {row.field}
                  </td>
                  <td className="px-3 py-2 font-mono text-sky-300 whitespace-nowrap">
                    {row.type}
                  </td>
                  <td className="px-3 py-2 text-gunmetal-muted whitespace-nowrap">
                    {row.nullable}
                  </td>
                  <td className="px-3 py-2 text-slate-300">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-100">
          Itinerary Object Schema: <code className="text-sky-300">RouteItinerary</code>
        </h3>
        <div className="border border-gunmetal-border rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gunmetal-canvas/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-gunmetal-border">
              <tr>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Nullable</th>
                <th className="px-3 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gunmetal-border">
              {ROUTE_ITINERARY_FIELDS.map((row) => (
                <tr key={row.field}>
                  <td className="px-3 py-2 font-mono text-slate-100 whitespace-nowrap">
                    {row.field}
                  </td>
                  <td className="px-3 py-2 font-mono text-sky-300 whitespace-nowrap">
                    {row.type}
                  </td>
                  <td className="px-3 py-2 text-gunmetal-muted whitespace-nowrap">
                    {row.nullable}
                  </td>
                  <td className="px-3 py-2 text-slate-300">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-100">
            Multi-Leg Segment Input: <code className="text-sky-300">ScrapeLegInput</code> (<code className="text-slate-300">legs[]</code>)
          </h3>
          <p className="text-xs text-gunmetal-muted mt-0.5">
            Supply 2 to 4 contiguous segments for exact multi-stop itinerary matching (takes precedence over <code className="text-slate-300">airline</code> and <code className="text-slate-300">flightNumber</code>).
          </p>
        </div>
        <div className="border border-gunmetal-border rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gunmetal-canvas/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-gunmetal-border">
              <tr>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Required</th>
                <th className="px-3 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gunmetal-border">
              {SCRAPE_LEG_INPUT_FIELDS.map((row) => (
                <tr key={row.field}>
                  <td className="px-3 py-2 font-mono text-slate-100 whitespace-nowrap">
                    {row.field}
                  </td>
                  <td className="px-3 py-2 font-mono text-sky-300 whitespace-nowrap">
                    {row.type}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {row.required === 'Yes' ? (
                      <span className="text-rose-300 font-semibold">Yes</span>
                    ) : (
                      <span className="text-gunmetal-muted">No</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-slate-300">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}