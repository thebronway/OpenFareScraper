import packageInfo from '../../package.json';

const DEFAULT_SERVER_URL = 'http://localhost:4001';

export function buildOpenApiSpec(serverUrl: string = DEFAULT_SERVER_URL) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'OpenFareScraper REST API',
      version: packageInfo.version,
      description:
        'Authenticated headless Chromium dual-engine (Google Flights & KAYAK) scraper microservice REST API with serial FIFO queue execution, routing modes, automatic capability/cooldown failback, one-way ±3d flexible windows, exact round-trip pairing, per-person pricing, and 2-layer codeshare deduplication.',
    },
    servers: [
      {
        url: serverUrl,
        description: 'Current OpenFareScraper Instance',
      },
    ],
    security: [{ BearerAuth: [] }, { ApiKeyHeader: [] }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'ofs_<64_hex>',
        },
        ApiKeyHeader: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
        },
      },
      schemas: {
        AnnouncementItem: {
          type: 'object',
          required: ['id', 'active', 'severity', 'title', 'message'],
          properties: {
            id: { type: 'string' },
            active: { type: 'boolean' },
            severity: { type: 'string', enum: ['info', 'warning'] },
            title: { type: 'string' },
            message: { type: 'string' },
            linkUrl: { type: ['string', 'null'] },
            linkText: { type: ['string', 'null'] },
            maxVersion: { type: ['string', 'null'] },
            expiresAt: { type: ['string', 'null'], format: 'date-time' },
          },
        },
        UsageQuotaStats: {
          type: 'object',
          required: ['hourlyUsed', 'hourlyLimit', 'dailyUsed', 'dailyLimit'],
          properties: {
            hourlyUsed: { type: 'integer', minimum: 0 },
            hourlyLimit: { type: 'integer', minimum: 1 },
            dailyUsed: { type: 'integer', minimum: 0 },
            dailyLimit: { type: 'integer', minimum: 1 },
          },
        },
        EnginePacingTelemetry: {
          type: 'object',
          required: ['minJitterMs', 'maxJitterMs', 'settleDelayMs'],
          properties: {
            minJitterMs: { type: 'integer', minimum: 500 },
            maxJitterMs: { type: 'integer', minimum: 500 },
            settleDelayMs: { type: 'integer', minimum: 500 },
          },
        },
        EngineHealthTelemetry: {
          type: 'object',
          required: [
            'state',
            'circuitBreakerActive',
            'rateLimited',
            'consecutiveErrors',
            'degraded',
            'statusReason',
            'retryAfter',
            'usage',
          ],
          properties: {
            state: {
              type: 'string',
              enum: ['ready', 'rate_limited', 'cooldown', 'paused'],
            },
            circuitBreakerActive: { type: 'boolean' },
            rateLimited: { type: 'boolean' },
            consecutiveErrors: { type: 'integer', minimum: 0 },
            degraded: { type: 'boolean' },
            statusReason: { type: ['string', 'null'] },
            retryAfter: { type: ['string', 'null'], format: 'date-time' },
            usage: { $ref: '#/components/schemas/UsageQuotaStats' },
          },
        },
        EngineConnectionStatus: {
          type: 'object',
          description: 'Which connection the engine\'s next search will use. Contains names only, never proxy addresses.',
          required: ['state', 'connection', 'usingBackup', 'reason', 'retryAfter'],
          properties: {
            state: {
              type: 'string',
              enum: ['ready', 'all_resting', 'no_proxy'],
              description:
                'ready: a connection is available. all_resting: every connection is resting after being blocked or offline (the engine state is cooldown). no_proxy: Always use a proxy is on but no proxy is usable (the engine state is paused).',
            },
            connection: {
              type: ['string', 'null'],
              description: '"Direct" or a proxy name. Null when no connection can be used.',
            },
            usingBackup: {
              type: 'boolean',
              description: 'True when an earlier connection in the order is resting and a later one is in use.',
            },
            reason: {
              type: ['string', 'null'],
              description: 'Why the earlier connection is resting, or why no connection can be used.',
            },
            retryAfter: {
              type: ['string', 'null'],
              format: 'date-time',
              description: 'When the earlier connection is ready again; when all are resting, when the first one is ready again.',
            },
          },
        },
        ConnectionsStatus: {
          type: 'object',
          required: ['mode', 'google', 'kayak', 'connections'],
          properties: {
            mode: { type: 'string', enum: ['always_proxy', 'proxy_when_blocked'] },
            google: { $ref: '#/components/schemas/EngineConnectionStatus' },
            kayak: { $ref: '#/components/schemas/EngineConnectionStatus' },
            connections: {
              type: 'array',
              description: 'Direct first, then proxies in order.',
              items: {
                type: 'object',
                required: ['id', 'kind', 'name', 'enabled', 'usable', 'rests'],
                properties: {
                  id: { type: ['integer', 'null'], description: 'Null for Direct.' },
                  kind: { type: 'string', enum: ['direct', 'proxy'] },
                  name: { type: 'string' },
                  enabled: { type: 'boolean' },
                  usable: {
                    type: 'boolean',
                    description: 'Turned on with a readable address. Direct is usable only when the mode is proxy_when_blocked.',
                  },
                  rests: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['scope', 'until', 'reason'],
                      properties: {
                        scope: {
                          type: 'string',
                          enum: ['google', 'kayak', 'offline'],
                          description: 'google or kayak: blocked by that engine. offline: unreachable, so no engine uses it.',
                        },
                        until: { type: 'string', format: 'date-time' },
                        reason: { type: ['string', 'null'] },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        HealthResponse: {
          type: 'object',
          required: [
            'status',
            'state',
            'version',
            'apiVersion',
            'latestVersion',
            'updateAvailable',
            'announcements',
            'paused',
            'statusReason',
            'retryAfter',
            'queueDepth',
            'routingMode',
            'googleFailbackToKayak',
            'pacing',
            'engines',
          ],
          properties: {
            status: {
              type: 'string',
              enum: ['ok', 'rate_limited', 'cooldown', 'paused'],
            },
            state: {
              type: 'string',
              enum: ['ready', 'rate_limited', 'cooldown', 'paused'],
            },
            version: { type: 'string' },
            apiVersion: { type: 'string', example: 'v1' },
            latestVersion: { type: ['string', 'null'] },
            updateAvailable: { type: 'boolean' },
            announcements: {
              type: 'array',
              items: { $ref: '#/components/schemas/AnnouncementItem' },
            },
            paused: { type: 'boolean' },
            statusReason: { type: ['string', 'null'] },
            retryAfter: { type: ['string', 'null'], format: 'date-time' },
            queueDepth: { type: 'integer', minimum: 0 },
            routingMode: {
              type: 'string',
              enum: ['us_ca_google_else_kayak', 'google_only', 'kayak_only', 'both'],
            },
            googleFailbackToKayak: { type: 'boolean' },
            pacing: {
              type: 'object',
              required: ['google', 'kayak'],
              properties: {
                google: { $ref: '#/components/schemas/EnginePacingTelemetry' },
                kayak: { $ref: '#/components/schemas/EnginePacingTelemetry' },
              },
            },
            connections: {
              description:
                'Added in v0.7.13. The connection each engine uses next and which connections are resting. Null while a failed database migration pauses work.',
              oneOf: [{ $ref: '#/components/schemas/ConnectionsStatus' }, { type: 'null' }],
            },
            typicalSearchMs: {
              type: 'object',
              description:
                'Added in v0.7.14. How long a single-date search usually takes on each engine on this server, from the moment the engine starts (time waiting in the queue is not included). Each value is the median of the last 20 successful searches of that kind, so one slow search does not skew it; null when there have been fewer than 3. Use it to set expectations or progress displays, not as a timeout: a search can take longer when Google has to be retried. Searches with more dates take roughly this long per date.',
              required: ['google', 'kayak'],
              properties: {
                google: { $ref: '#/components/schemas/EngineSearchTimes' },
                kayak: { $ref: '#/components/schemas/EngineSearchTimes' },
              },
            },
            engines: {
              type: 'object',
              required: ['google', 'kayak'],
              properties: {
                google: { $ref: '#/components/schemas/EngineHealthTelemetry' },
                kayak: { $ref: '#/components/schemas/EngineHealthTelemetry' },
              },
            },
          },
        },
        EngineSearchTimes: {
          type: 'object',
          required: ['oneWayMs', 'roundTripMs'],
          properties: {
            oneWayMs: { type: ['integer', 'null'], minimum: 0 },
            roundTripMs: { type: ['integer', 'null'], minimum: 0 },
          },
        },
        ScrapeLegInput: {
          type: 'object',
          required: ['airline', 'flightNumber', 'origin', 'destination'],
          properties: {
            airline: { type: 'string', pattern: '^[A-Z0-9]{2}$' },
            bookingAirline: {
              type: ['string', 'null'],
              pattern: '^[A-Z0-9]{2}$',
            },
            flightNumber: { type: 'string' },
            origin: { type: 'string', pattern: '^[A-Z]{3}$' },
            destination: { type: 'string', pattern: '^[A-Z]{3}$' },
          },
        },
        AirportChange: {
          type: 'object',
          required: ['arrive', 'depart'],
          properties: {
            arrive: { type: 'string', description: 'Airport where the previous leg lands.' },
            depart: { type: 'string', description: 'Different airport where the next leg leaves from.' },
          },
        },
        RouteSegment: {
          type: 'object',
          required: [
            'airline',
            'flightNumber',
            'origin',
            'destination',
            'departureTime',
            'arrivalTime',
            'durationMinutes',
          ],
          properties: {
            airline: { type: 'string' },
            flightNumber: { type: 'string' },
            origin: { type: 'string' },
            destination: { type: 'string' },
            departureTime: { type: 'string' },
            arrivalTime: { type: 'string' },
            durationMinutes: { type: 'integer', minimum: 0 },
          },
        },
        ReturnFlightSlice: {
          type: 'object',
          required: [
            'airline',
            'airlineName',
            'flightNumber',
            'origin',
            'destination',
            'departureTime',
            'arrivalTime',
            'duration',
            'durationMinutes',
            'stops',
            'isNonstop',
            'layoverAirports',
          ],
          properties: {
            airline: { type: 'string' },
            airlineName: { type: 'string' },
            flightNumber: { type: 'string' },
            origin: { type: 'string' },
            destination: { type: 'string' },
            departureTime: { type: 'string' },
            arrivalTime: { type: 'string' },
            duration: { type: 'string' },
            durationMinutes: { type: 'integer', minimum: 0 },
            stops: { type: 'integer', minimum: 0 },
            isNonstop: { type: 'boolean' },
            layoverAirports: { type: 'array', items: { type: 'string' } },
            maxLayoverMinutes: { type: ['integer', 'null'] },
            legs: {
              type: 'array',
              items: { $ref: '#/components/schemas/RouteSegment' },
            },
            airportChanges: {
              type: 'array',
              description:
                'Present only when a connection changes airports: the traveller lands at `arrive` and leaves from `depart`. Added in v0.7.15.',
              items: { $ref: '#/components/schemas/AirportChange' },
            },
            codeshares: { type: 'array', items: { type: 'string' } },
          },
        },
        RouteItinerary: {
          type: 'object',
          required: [
            'airline',
            'airlineName',
            'flightNumber',
            'origin',
            'destination',
            'price',
            'totalPrice',
            'departureTime',
            'arrivalTime',
            'duration',
            'durationMinutes',
            'stops',
            'isNonstop',
            'layoverAirports',
            'provider',
          ],
          properties: {
            airline: { type: 'string' },
            airlineName: { type: 'string' },
            flightNumber: { type: 'string' },
            origin: { type: 'string' },
            destination: { type: 'string' },
            price: {
              type: 'number',
              description: 'Normalized per-person fare in requested currency.',
            },
            totalPrice: {
              type: 'number',
              description: 'Total group fare (perPerson × passengers).',
            },
            departureTime: { type: 'string' },
            arrivalTime: { type: 'string' },
            duration: { type: 'string' },
            durationMinutes: { type: 'integer', minimum: 0 },
            stops: { type: 'integer', minimum: 0 },
            isNonstop: { type: 'boolean' },
            layoverAirports: { type: 'array', items: { type: 'string' } },
            maxLayoverMinutes: { type: ['integer', 'null'] },
            legs: {
              type: 'array',
              items: { $ref: '#/components/schemas/RouteSegment' },
            },
            airportChanges: {
              type: 'array',
              description:
                'Present only when a connection changes airports: the traveller lands at `arrive` and leaves from `depart`. Added in v0.7.15.',
              items: { $ref: '#/components/schemas/AirportChange' },
            },
            returnSlice: { $ref: '#/components/schemas/ReturnFlightSlice' },
            provider: { type: 'string', enum: ['google', 'kayak'] },
            bookingProvider: { type: 'string' },
            bookingProviderTier: {
              type: 'string',
              enum: ['airlines', 'major_otas', 'other_otas'],
            },
            codeshares: { type: 'array', items: { type: 'string' } },
          },
        },
        ScrapeMeta: {
          type: 'object',
          required: [
            'durationMs',
            'retryAfter',
            'rawPayload',
            'tripType',
            'provider',
            'failbackUsed',
            'failbackReasons',
            'degradedFilters',
            'warnings',
            'jitterMs',
            'navigationsRun',
            'passengers',
            'carryOnBags',
            'checkedBags',
            'requestedDates',
            'returnDate',
          ],
          properties: {
            durationMs: { type: 'integer', minimum: 0 },
            retryAfter: { type: ['string', 'null'], format: 'date-time' },
            rawPayload: { type: ['string', 'null'] },
            tripType: { type: 'string', enum: ['one_way', 'round_trip'] },
            provider: { type: 'string', enum: ['google', 'kayak', 'both'] },
            failbackUsed: { type: 'boolean' },
            failbackReasons: { type: 'array', items: { type: 'string' } },
            degradedFilters: {
              type: 'array',
              description:
                'Machine-readable list of requested fare-tier or baggage filters that could not be natively enforced by the serving engine(s).',
              items: {
                type: 'string',
                enum: [
                  'exclude_basic_economy',
                  'carry_on_bags',
                  'checked_bags',
                ],
              },
            },
            warnings: {
              type: 'array',
              description:
                'Machine-readable notices about the results (empty when none apply). "airline_prices_may_be_missing": KAYAK searched a trip with different return airports as multi-city, which can leave out prices sold by the airline itself. To find one airline\'s own prices, name that airline for both flights. If one is already named, use fewer airports. KAYAK returns a limited list for a round-trip search. "matching_trips_may_be_missing" (added in v0.7.17): KAYAK searched a trip with different return airports as a round trip covering the airports of both flights, because a bag was requested or one airline was named for both flights. The limited list mixes every airport combination, so matching trips can be missing, and finding none does not mean the trip is sold out. "google_results_incomplete" (added in v0.7.14): Google Flights would not load its full flight list for at least one date, even after retries, so only its first results (usually 10 to 30) are included. The lowest price is usually still found, but a specific flight may be missing; search again later for the full list.',
              items: {
                type: 'string',
                enum: [
                  'airline_prices_may_be_missing',
                  'matching_trips_may_be_missing',
                  'google_results_incomplete',
                ],
              },
            },
            jitterMs: { type: 'integer', minimum: 0 },
            navigationsRun: { type: 'integer', minimum: 0 },
            passengers: { type: 'integer', minimum: 1, maximum: 9 },
            carryOnBags: { type: 'integer', minimum: 0, maximum: 1 },
            checkedBags: { type: 'integer', minimum: 0, maximum: 2 },
            requestedDates: {
              type: 'array',
              items: { type: 'string', format: 'date' },
            },
            returnDate: { type: ['string', 'null'], format: 'date' },
            connections: {
              type: 'array',
              description:
                'Added in v0.7.13. One entry per engine that ran, in order; empty when no engine ran. switchedFrom is set when the first connection was blocked or offline and the search was retried once on the next.',
              items: {
                type: 'object',
                required: ['engine', 'connection', 'switchedFrom', 'switchReason'],
                properties: {
                  engine: { type: 'string', enum: ['google', 'kayak'] },
                  connection: { type: 'string', description: '"Direct" or a proxy name.' },
                  switchedFrom: { type: ['string', 'null'] },
                  switchReason: { type: ['string', 'null'] },
                },
              },
            },
          },
        },
        ScrapeResponse: {
          type: 'object',
          required: [
            'status',
            'price',
            'totalPrice',
            'currency',
            'leadingAirline',
            'leadingFlightNumber',
            'itineraries',
            'errorMessage',
            'meta',
          ],
          properties: {
            status: {
              type: 'string',
              enum: ['Success', 'SoldOut', 'RateLimited', 'Paused', 'Error', 'Cancelled'],
            },
            price: { type: ['number', 'null'] },
            totalPrice: { type: ['number', 'null'] },
            currency: { type: 'string' },
            leadingAirline: { type: ['string', 'null'] },
            leadingFlightNumber: { type: ['string', 'null'] },
            itineraries: {
              type: 'array',
              items: { $ref: '#/components/schemas/RouteItinerary' },
            },
            errorMessage: { type: ['string', 'null'] },
            meta: { $ref: '#/components/schemas/ScrapeMeta' },
          },
        },
        ScrapeStreamEvent: {
          type: 'object',
          description:
            'One line of a streamed POST /api/v1/scrape reply (Accept: application/x-ndjson). The first line is accepted, the last is result or error. heartbeat is sent every 15 seconds, so time out when no line arrives for longer than that rather than guessing the total search time. Ignore types you do not recognize.',
          required: ['type', 'at'],
          properties: {
            type: {
              type: 'string',
              enum: [
                'accepted',
                'queued',
                'engine_started',
                'step',
                'stage',
                'waiting',
                'step_result',
                'engine_switch',
                'connection_switch',
                'heartbeat',
                'result',
                'error',
              ],
            },
            at: { type: 'string', format: 'date-time' },
            scrapeId: {
              type: 'string',
              format: 'uuid',
              description: 'accepted: the ID to pass to POST /api/v1/scrape/{scrapeId}/cancel.',
            },
            position: {
              type: 'integer',
              minimum: 1,
              description: 'queued: place in line, 1 = next to run.',
            },
            engine: { type: 'string', enum: ['google', 'kayak'] },
            connection: {
              type: 'string',
              description: 'engine_started: the connection in use, "Direct" or a proxy name. Added in v0.7.13.',
            },
            expectedMs: {
              type: 'integer',
              minimum: 0,
              description:
                'engine_started: estimated time for the whole engine run, expectedStepMs per step plus expectedWaitMs between steps. An estimate only: retries make a search take longer. Added in v0.7.14.',
            },
            expectedStepMs: {
              type: 'integer',
              minimum: 0,
              description:
                'engine_started: usual time for one step (a Google day or a KAYAK page load): the median of the last 20 successful single-date searches on this engine, or a default until there have been 3. Added in v0.7.14.',
            },
            expectedWaitMs: {
              type: 'integer',
              minimum: 0,
              description:
                'engine_started: usual pause between steps, the midpoint of the engine\'s pacing settings. Added in v0.7.14.',
            },
            stage: {
              type: 'string',
              enum: ['loading_results', 'loading_more_flights', 'loading_return_flights'],
              description:
                'stage (Google only): what the current page load is doing. loading_return_flights starts the return-flight search of a round trip, after its wait. Added in v0.7.14.',
            },
            attempt: {
              type: 'integer',
              minimum: 1,
              description:
                'stage: page load number for the current step, from 1. Above 1 means Google failed to load the full flight list and the page is being loaded again. Added in v0.7.14.',
            },
            totalSteps: {
              type: 'integer',
              description:
                'engine_started, step, step_result: one step per day for Google, one per page load for KAYAK (a page covers several days).',
            },
            step: {
              type: 'integer',
              minimum: 1,
              description: 'step, step_result, stage: the step number, from 1.',
            },
            dates: {
              type: 'array',
              items: { type: 'string', format: 'date' },
              description: 'step, step_result: departure dates the step covers.',
            },
            reason: {
              type: 'string',
              enum: ['pacing', 'between_dates', 'retry', 'return_search'],
              description: 'waiting: why the search is waiting.',
            },
            waitMs: { type: 'integer', minimum: 0 },
            itineraries: {
              type: 'array',
              items: { $ref: '#/components/schemas/RouteItinerary' },
              description:
                'step_result: that step\'s matching itineraries, cheapest first. Kept even if a later step fails.',
            },
            from: { type: 'string', enum: ['google', 'kayak'] },
            to: { type: 'string', enum: ['google', 'kayak'] },
            reasons: {
              type: 'array',
              items: { type: 'string' },
              description: 'engine_switch: why Google could not be used.',
            },
            fromConnection: {
              type: 'string',
              description: 'connection_switch: the connection that was blocked or offline. Added in v0.7.13.',
            },
            toConnection: {
              type: 'string',
              description: 'connection_switch: the connection the engine retries on, once. Added in v0.7.13.',
            },
            detail: {
              type: 'string',
              description: 'connection_switch: why the connection could not be used.',
            },
            httpStatus: {
              type: 'integer',
              description: 'result: the status code the plain JSON reply would have had.',
            },
            response: { $ref: '#/components/schemas/ScrapeResponse' },
            message: { type: 'string', description: 'error: unexpected server failure.' },
          },
        },
        ScrapeCancelResponse: {
          type: 'object',
          required: ['scrapeId', 'status'],
          properties: {
            scrapeId: { type: 'string', format: 'uuid' },
            status: {
              type: 'string',
              enum: ['cancelled', 'cancelling'],
              description:
                'cancelled: removed from the queue before it ran. cancelling: running, and stops at the next safe point.',
            },
          },
        },
      },
    },
    paths: {
      '/api/v1/health': {
        get: {
          tags: ['System'],
          summary:
            'Get engine liveness, update/announcement notices, queue depth, and rolling quota telemetry',
          description:
            'Returns service liveness, version metadata, active routingMode and googleFailbackToKayak policy, configured per-engine pacing (pacing.google / pacing.kayak), independent engine states and quotas (engines.google / engines.kayak), GitHub update availability, active announcements, and FIFO queue depth.',
          responses: {
            '200': {
              description:
                'Health, update status, active announcements, and quota telemetry returned',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/HealthResponse' },
                },
              },
            },
            '401': { description: 'Missing, invalid, or revoked API key' },
          },
        },
      },
      '/api/v1/scrape': {
        post: {
          tags: ['Scraper'],
          summary:
            'Execute a one-way or round-trip multi-engine flight scrape query (Google Flights & KAYAK)',
          description:
            'Routes one-way and round-trip requests across Google Flights and KAYAK using the configured routing mode (or explicit provider override) inside the serial FIFO Chromium queue. Supports 1–8 origin/destination airports, one-way flexible date windows up to ±3 days or exact round-trip pairs, 1–9 passengers, carry-on/checked bag filters, automatic Google-to-KAYAK failback, meta.degradedFilters and meta.warnings reporting, and per-person price normalization. Send Accept: application/x-ndjson to receive live progress as newline-delimited ScrapeStreamEvent lines instead of one JSON reply; requests refused before queueing (429, 503) still get the plain JSON reply. Disconnecting cancels the search.',
          parameters: [
            {
              name: 'Accept',
              in: 'header',
              required: false,
              schema: { type: 'string', enum: ['application/json', 'application/x-ndjson'] },
              description: 'application/x-ndjson streams progress updates.',
            },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['origin', 'destination'],
                  properties: {
                    origin: {
                      description:
                        'Single 3-letter IATA airport code (e.g. "DCA") or array of 1–8 unique IATA codes.',
                      oneOf: [
                        { type: 'string', pattern: '^[A-Z]{3}$' },
                        {
                          type: 'array',
                          minItems: 1,
                          maxItems: 8,
                          items: { type: 'string', pattern: '^[A-Z]{3}$' },
                        },
                      ],
                    },
                    destination: {
                      description:
                        'Single 3-letter IATA airport code (e.g. "LAX") or array of 1–8 unique IATA codes.',
                      oneOf: [
                        { type: 'string', pattern: '^[A-Z]{3}$' },
                        {
                          type: 'array',
                          minItems: 1,
                          maxItems: 8,
                          items: { type: 'string', pattern: '^[A-Z]{3}$' },
                        },
                      ],
                    },
                    departureDate: {
                      type: 'string',
                      format: 'date',
                      description:
                        'Single departure date in YYYY-MM-DD format (required for round-trip queries and one-way queries unless departureDates[] is supplied).',
                    },
                    departureDates: {
                      type: 'array',
                      minItems: 1,
                      maxItems: 7,
                      description:
                        'One-way only when >1 date: 1–7 dates within a maximum 7-calendar-day (±3 day) window.',
                      items: { type: 'string', format: 'date' },
                    },
                    departureFlexDays: {
                      type: 'integer',
                      enum: [0, 1, 2, 3],
                      description:
                        'One-way convenience expander: expands single departureDate by ±N days (up to ±3 / 7 dates).',
                    },
                    returnDate: {
                      type: 'string',
                      format: 'date',
                      description:
                        'Exact return date (>= departureDate) for round-trip queries. Flexible date windows are one-way only.',
                    },
                    returnOrigin: {
                      description:
                        'Optional departure airport(s) of the return flight, when different from destination (requires returnDate). Same format as destination, which is the default.',
                      oneOf: [
                        { type: 'string', pattern: '^[A-Z]{3}$' },
                        {
                          type: 'array',
                          minItems: 1,
                          maxItems: 8,
                          items: { type: 'string', pattern: '^[A-Z]{3}$' },
                        },
                      ],
                    },
                    returnDestination: {
                      description:
                        'Optional arrival airport(s) of the return flight, when different from origin (requires returnDate). Same format as origin, which is the default.',
                      oneOf: [
                        { type: 'string', pattern: '^[A-Z]{3}$' },
                        {
                          type: 'array',
                          minItems: 1,
                          maxItems: 8,
                          items: { type: 'string', pattern: '^[A-Z]{3}$' },
                        },
                      ],
                    },
                    cabinClass: {
                      type: 'string',
                      enum: ['economy', 'premium_economy', 'business', 'first'],
                      default: 'economy',
                      description:
                        'Cabin class: "economy", "premium_economy", "business", or "first".',
                    },
                    fareTier: {
                      type: 'string',
                      enum: ['Basic', 'Standard'],
                      default: 'Standard',
                      description:
                        '"Standard" (Economy exclude Basic with automatic KAYAK failback when unsupported) or "Basic".',
                    },
                    currency: {
                      type: 'string',
                      pattern: '^[A-Z]{3}$',
                      default: 'USD',
                      description:
                        '3-letter ISO 4217 currency code passed to the active engine(s).',
                    },
                    passengers: {
                      type: 'integer',
                      minimum: 1,
                      maximum: 9,
                      default: 1,
                      description:
                        'Adult passenger count (1–9). Returned price is normalized per person; totalPrice exposes perPerson × passengers.',
                    },
                    carryOnBags: {
                      type: 'integer',
                      minimum: 0,
                      maximum: 1,
                      default: 0,
                      description:
                        'Carry-on bags per passenger (0–1). Automatically fails back to KAYAK if unavailable on Google Flights.',
                    },
                    checkedBags: {
                      type: 'integer',
                      minimum: 0,
                      maximum: 2,
                      default: 0,
                      description:
                        'Checked bags per passenger (0–2). Automatically fails back to KAYAK if unavailable on Google Flights.',
                    },
                    provider: {
                      type: 'string',
                      enum: ['google', 'kayak'],
                      description:
                        'Optional per-request engine override: "google" or "kayak" (bypasses default routingMode).',
                    },
                    maxStops: {
                      type: 'integer',
                      minimum: 0,
                      maximum: 3,
                      description:
                        'Maximum allowed connection stops (0 = nonstop only, up to 3).',
                    },
                    airline: {
                      type: 'string',
                      pattern: '^[A-Z0-9]{2}$',
                      description:
                        '2-character IATA carrier code filter (e.g. "UA", "DL").',
                    },
                    flightNumber: {
                      type: 'string',
                      description:
                        'Single flight number ("687" or "UA687") or comma-separated multi-leg list ("UA219,UA1283").',
                    },
                    legs: {
                      type: 'array',
                      minItems: 2,
                      maxItems: 4,
                      description:
                        'Array of 2–4 contiguous connecting outbound segments (takes precedence over airline and flightNumber).',
                      items: { $ref: '#/components/schemas/ScrapeLegInput' },
                    },
                    returnAirline: {
                      type: 'string',
                      pattern: '^[A-Z0-9]{2}$',
                      description:
                        'Optional 2-character IATA carrier code filter for the return slice (requires returnDate).',
                    },
                    returnFlightNumber: {
                      type: 'string',
                      description:
                        'Optional single or comma-separated flight number filter for the return slice (requires returnDate).',
                    },
                    returnLegs: {
                      type: 'array',
                      minItems: 2,
                      maxItems: 4,
                      description:
                        'Optional array of 2–4 contiguous connecting return segments from returnOrigin -> returnDestination, which default to destination -> origin (requires returnDate).',
                      items: { $ref: '#/components/schemas/ScrapeLegInput' },
                    },
                    includedAirlines: {
                      type: 'array',
                      maxItems: 20,
                      description:
                        'Allowlist of up to 20 2-character IATA carrier codes.',
                      items: { type: 'string', pattern: '^[A-Z0-9]{2}$' },
                    },
                    excludedAirlines: {
                      type: 'array',
                      maxItems: 20,
                      description:
                        'Denylist of up to 20 2-character IATA carrier codes.',
                      items: { type: 'string', pattern: '^[A-Z0-9]{2}$' },
                    },
                    includeRaw: {
                      type: 'boolean',
                      default: false,
                      description:
                        'Include up to 51,200 bytes of raw upstream payload in meta.rawPayload.',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description:
                'Scrape completed (Success or SoldOut) with per-person price, totalPrice, degradedFilters, and meta.jitterMs / meta.navigationsRun telemetry',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ScrapeResponse' },
                },
                'application/x-ndjson': {
                  schema: { $ref: '#/components/schemas/ScrapeStreamEvent' },
                },
              },
            },
            '400': { description: 'Request payload failed Zod validation' },
            '401': { description: 'Unauthorized' },
            '429': { description: 'Rolling quota exhausted or circuit breaker active' },
            '499': { description: 'Search cancelled (status Cancelled). Streamed replies report it in the result line instead' },
            '502': { description: 'Upstream provider block or navigation error' },
            '503': { description: 'Global pause active' },
          },
        },
      },
      '/api/v1/scrape/{scrapeId}/cancel': {
        post: {
          tags: ['Scraper'],
          summary: 'Cancel a queued or running scrape',
          description:
            'Cancels a search started with the same API key, using the scrapeId from the accepted line of a streamed reply. A waiting search is removed from the queue straight away. A running search stops at the next safe point (never mid-page-load) and skips its remaining days and any KAYAK failback; its reply ends with status Cancelled. Cancelled searches are logged, do not count as failures or trigger cooldowns, and count toward rolling limits only if they loaded a page.',
          parameters: [
            {
              name: 'scrapeId',
              in: 'path',
              required: true,
              schema: { type: 'string', format: 'uuid' },
              description: 'From the accepted line of a streamed reply.',
            },
          ],
          responses: {
            '200': {
              description: 'Removed from the queue before it ran',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ScrapeCancelResponse' },
                },
              },
            },
            '202': {
              description: 'Running; stops at the next safe point',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ScrapeCancelResponse' },
                },
              },
            },
            '400': { description: 'scrapeId is not a UUID' },
            '401': { description: 'Unauthorized' },
            '404': { description: 'Unknown, already finished, or started by another API key' },
          },
        },
      },
      '/api/v1/openapi.json': {
        get: {
          tags: ['System'],
          summary: 'Retrieve machine-readable OpenAPI 3.1 specification',
          description:
            'Returns the OpenAPI 3.1.0 JSON document describing all authenticated /api/v1/* endpoints and request/response schemas.',
          responses: {
            '200': { description: 'OpenAPI 3.1 JSON document' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
    },
  };
}