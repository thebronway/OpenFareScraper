import packageInfo from '../../package.json';

const DEFAULT_SERVER_URL = 'http://localhost:4001';

export function buildOpenApiSpec(serverUrl: string = DEFAULT_SERVER_URL) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'OpenFareScraper REST API',
      version: packageInfo.version,
      description:
        'Authenticated headless Chromium Google Flights scraper microservice REST API with serial FIFO queue execution, native Basic vs. Standard fare filtering, and multi-leg itinerary extraction.',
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
            statusReason: { type: ['string', 'null'] },
            retryAfter: { type: ['string', 'null'], format: 'date-time' },
            usage: { $ref: '#/components/schemas/UsageQuotaStats' },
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
            'circuitBreakerActive',
            'rateLimited',
            'statusReason',
            'retryAfter',
            'queueDepth',
            'usage',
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
            circuitBreakerActive: { type: 'boolean' },
            rateLimited: { type: 'boolean' },
            statusReason: { type: ['string', 'null'] },
            retryAfter: { type: ['string', 'null'], format: 'date-time' },
            queueDepth: { type: 'integer', minimum: 0 },
            usage: { $ref: '#/components/schemas/UsageQuotaStats' },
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
      },
    },
    paths: {
      '/api/v1/health': {
        get: {
          tags: ['System'],
          summary:
            'Get engine liveness, update/announcement notices, queue depth, and rolling quota telemetry',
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
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['origin', 'destination'],
                  properties: {
                    origin: {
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
                    departureDate: { type: 'string', format: 'date' },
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
                    cabinClass: {
                      type: 'string',
                      enum: ['economy', 'premium_economy', 'business', 'first'],
                      default: 'economy',
                    },
                    fareTier: {
                      type: 'string',
                      enum: ['Basic', 'Standard'],
                      default: 'Standard',
                    },
                    currency: { type: 'string', pattern: '^[A-Z]{3}$', default: 'USD' },
                    passengers: {
                      type: 'integer',
                      minimum: 1,
                      maximum: 9,
                      default: 1,
                    },
                    carryOnBags: {
                      type: 'integer',
                      minimum: 0,
                      maximum: 1,
                      default: 0,
                    },
                    checkedBags: {
                      type: 'integer',
                      minimum: 0,
                      maximum: 2,
                      default: 0,
                    },
                    provider: {
                      type: 'string',
                      enum: ['google', 'kayak'],
                    },
                    maxStops: { type: 'integer', minimum: 0, maximum: 3 },
                    airline: { type: 'string', pattern: '^[A-Z0-9]{2}$' },
                    flightNumber: { type: 'string' },
                    legs: { type: 'array', minItems: 2, maxItems: 4 },
                    returnAirline: { type: 'string', pattern: '^[A-Z0-9]{2}$' },
                    returnFlightNumber: { type: 'string' },
                    returnLegs: { type: 'array', minItems: 2, maxItems: 4 },
                    includedAirlines: {
                      type: 'array',
                      maxItems: 20,
                      items: { type: 'string', pattern: '^[A-Z0-9]{2}$' },
                    },
                    excludedAirlines: {
                      type: 'array',
                      maxItems: 20,
                      items: { type: 'string', pattern: '^[A-Z0-9]{2}$' },
                    },
                    includeRaw: { type: 'boolean', default: false },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description:
                'Scrape completed (Success or SoldOut) with per-person price, totalPrice, and meta.jitterMs / meta.navigationsRun telemetry',
            },
            '400': { description: 'Request payload failed Zod validation' },
            '401': { description: 'Unauthorized' },
            '429': { description: 'Rolling quota exhausted or circuit breaker active' },
            '502': { description: 'Upstream provider block or navigation error' },
            '503': { description: 'Global pause active' },
          },
        },
      },
      '/api/v1/openapi.json': {
        get: {
          tags: ['System'],
          summary: 'Retrieve machine-readable OpenAPI 3.1 specification',
          responses: {
            '200': { description: 'OpenAPI 3.1 JSON document' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
    },
  };
}