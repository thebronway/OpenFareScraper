import { z } from 'zod';
import { isValidSafeProxyUrl } from '@/utils/ssrfValidation';

const IATA_AIRPORT_REGEX = /^[A-Z]{3}$/;
const IATA_CARRIER_REGEX = /^[A-Z0-9]{2}$/;
const FLIGHT_NUMBER_REGEX = /^[A-Za-z0-9]{1,8}$/;
const FLIGHT_NUMBER_LIST_REGEX = /^[A-Za-z0-9]{1,8}(?:,[A-Za-z0-9]{1,8}){0,3}$/;
const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!DATE_YYYY_MM_DD_REGEX.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isValidProxyUrl(value: string): boolean {
  return isValidSafeProxyUrl(value);
}

const ADMIN_USERNAME_REGEX = /^[A-Za-z0-9._-]{3,32}$/;

const strongPasswordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters.')
  .max(128, 'Password cannot exceed 128 characters.')
  .refine((val) => /[A-Z]/.test(val), {
    message: 'Password must include at least one uppercase letter.',
  })
  .refine((val) => /[a-z]/.test(val), {
    message: 'Password must include at least one lowercase letter.',
  })
  .refine((val) => /[0-9[^A-Za-z0-9]/.test(val) || /[^A-Za-z]/.test(val), {
    message: 'Password must include at least one number or symbol.',
  });

export const adminUsernameSchema = z
  .string()
  .trim()
  .regex(
    ADMIN_USERNAME_REGEX,
    'Username must be 3–32 characters (letters, numbers, ., _, -).'
  );

export const authActionSchema = z
  .discriminatedUnion('action', [
    z.object({
      action: z.literal('setup'),
      username: adminUsernameSchema.default('admin'),
      password: strongPasswordSchema,
      confirmPassword: z.string(),
    }),
    z.object({
      action: z.literal('login'),
      username: z.string().trim().min(1, 'Username is required.').max(64),
      password: z.string().min(1, 'Password is required.').max(128),
    }),
    z.object({
      action: z.literal('logout'),
    }),
  ])
  .superRefine((data, ctx) => {
    if (data.action === 'setup' && data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Passwords do not match.',
        path: ['confirmPassword'],
      });
    }
  });

export const renamePasskeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Passkey name is required.')
    .max(64, 'Passkey name must be 64 characters or fewer.'),
});

export const passkeyRegisterVerifySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Device name is required.')
    .max(64, 'Device name must be 64 characters or fewer.'),
  response: z.record(z.unknown()),
});

export const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Key name is required.')
    .max(64, 'Key name must be 64 characters or fewer.'),
});

export const togglePauseSchema = z.object({
  paused: z.boolean(),
});

const proxyUrlSchema = z
  .string()
  .trim()
  .min(1, 'Enter a proxy URL.')
  .max(512, 'Proxy URL must be 512 characters or fewer.')
  .refine((val) => isValidProxyUrl(val), {
    message:
      'Proxy URL must use http://, https://, or socks5:// and cannot target loopback or metadata hosts.',
  });

const connectionNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name for the proxy.')
  .max(40, 'Proxy name must be 40 characters or fewer.');

export const testConnectionSchema = z.discriminatedUnion('target', [
  z.object({ target: z.literal('direct') }),
  z.object({ target: z.literal('connection'), id: z.number().int().positive() }),
  z.object({ target: z.literal('url'), proxyUrl: proxyUrlSchema }),
]);

export const createConnectionSchema = z
  .object({
    name: connectionNameSchema,
    proxyUrl: proxyUrlSchema,
    enabled: z.boolean().optional(),
  })
  .strict();

export const updateConnectionSchema = z
  .object({
    name: connectionNameSchema.optional(),
    proxyUrl: proxyUrlSchema.optional(),
    enabled: z.boolean().optional(),
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'Nothing to update.',
  });

export const reorderConnectionsSchema = z
  .object({
    ids: z.array(z.number().int().positive()).min(1).max(10),
  })
  .strict();

export const dismissUpdateSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('update'),
    version: z.string().trim().min(1).max(32),
    mode: z.enum(['24h', 'forever']),
  }),
  z.object({
    type: z.literal('announcement'),
    id: z.string().trim().min(1).max(128),
  }),
]);

export const updateSettingsSchema = z
  .object({
    googleMinJitterMs: z.number().int().min(500).max(60000).optional(),
    googleMaxJitterMs: z.number().int().min(500).max(120000).optional(),
    googleSettleDelayMs: z.number().int().min(500).max(30000).optional(),
    googleMaxRequestsPerHour: z.number().int().min(1).max(500).optional(),
    googleMaxRequestsPerDay: z.number().int().min(1).max(5000).optional(),
    googleCooldownMinutes: z.number().int().min(1).max(1440).optional(),
    browserRecycleScrapes: z.number().int().min(10).max(1000).optional(),
    scraperRoutingMode: z
      .enum(['us_ca_google_else_kayak', 'google_only', 'kayak_only', 'both'])
      .optional(),
    googleFailbackToKayak: z.boolean().optional(),
    kayakAllowMajorOtas: z.boolean().optional(),
    kayakAllowOtherOtas: z.boolean().optional(),
    kayakMinJitterMs: z.number().int().min(500).max(60000).optional(),
    kayakMaxJitterMs: z.number().int().min(500).max(120000).optional(),
    kayakSettleDelayMs: z.number().int().min(500).max(30000).optional(),
    kayakMaxRequestsPerHour: z.number().int().min(1).max(500).optional(),
    kayakMaxRequestsPerDay: z.number().int().min(1).max(5000).optional(),
    kayakCooldownMinutes: z.number().int().min(1).max(1440).optional(),
    connectionMode: z.enum(['always_proxy', 'proxy_when_blocked']).optional(),
    adminUsername: adminUsernameSchema.optional(),
    sessionTtlDays: z
      .number()
      .int()
      .refine((val) => [1, 7, 14, 30, 90].includes(val), {
        message: 'Session lifetime must be 1, 7, 14, 30, or 90 days.',
      })
      .optional(),
    updateCheckEnabled: z.boolean().optional(),
    onboardingCompleted: z.boolean().optional(),
    timeFormat: z.enum(['12h', '24h']).optional(),
    currentPassword: z.string().max(128).optional(),
    newPassword: strongPasswordSchema.optional(),
    confirmNewPassword: z.string().max(128).optional(),
  })
  .refine(
    (data) =>
      data.googleMinJitterMs === undefined ||
      data.googleMaxJitterMs === undefined ||
      data.googleMaxJitterMs >= data.googleMinJitterMs,
    {
      message: 'Google max jitter must be greater than or equal to min jitter.',
      path: ['googleMaxJitterMs'],
    }
  )
  .refine(
    (data) =>
      data.googleMaxRequestsPerHour === undefined ||
      data.googleMaxRequestsPerDay === undefined ||
      data.googleMaxRequestsPerDay >= data.googleMaxRequestsPerHour,
    {
      message:
        'Google daily limit must be greater than or equal to Google hourly limit.',
      path: ['googleMaxRequestsPerDay'],
    }
  )
  .refine(
    (data) =>
      data.kayakMinJitterMs === undefined ||
      data.kayakMaxJitterMs === undefined ||
      data.kayakMaxJitterMs >= data.kayakMinJitterMs,
    {
      message: 'KAYAK max jitter must be greater than or equal to min jitter.',
      path: ['kayakMaxJitterMs'],
    }
  )
  .refine(
    (data) =>
      data.kayakMaxRequestsPerHour === undefined ||
      data.kayakMaxRequestsPerDay === undefined ||
      data.kayakMaxRequestsPerDay >= data.kayakMaxRequestsPerHour,
    {
      message:
        'KAYAK daily limit must be greater than or equal to KAYAK hourly limit.',
      path: ['kayakMaxRequestsPerDay'],
    }
  )
  .refine(
    (data) => {
      if (!data.newPassword && !data.adminUsername) return true;
      return Boolean(data.currentPassword && data.currentPassword.length > 0);
    },
    {
      message: 'Current password is required to update credentials.',
      path: ['currentPassword'],
    }
  )
  .refine(
    (data) => {
      if (!data.newPassword) return true;
      return data.newPassword === data.confirmNewPassword;
    },
    {
      message: 'New passwords do not match.',
      path: ['confirmNewPassword'],
    }
  );

const singleAirportSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    IATA_AIRPORT_REGEX,
    'Airport code must be a 3-letter uppercase IATA code (e.g. DFW).'
  );

const airportLocationSchema = z.union([
  singleAirportSchema,
  z
    .array(singleAirportSchema)
    .min(1, 'At least 1 airport code is required.')
    .max(8, 'At most 8 unique airport codes are allowed.')
    .transform((codes) => Array.from(new Set(codes))),
]);

const scrapeLegSchema = z.object({
  airline: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      IATA_CARRIER_REGEX,
      'Leg airline must be a 2-character uppercase IATA carrier code (e.g. AA).'
    ),
  bookingAirline: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        IATA_CARRIER_REGEX,
        'Leg bookingAirline must be a 2-character uppercase IATA carrier code.'
      )
      .nullable()
      .optional()
  ),
  flightNumber: z
    .string()
    .trim()
    .toUpperCase()
    .transform((val) => val.replace(/\s+/g, ''))
    .pipe(
      z
        .string()
        .regex(
          FLIGHT_NUMBER_REGEX,
          'Leg flightNumber must be 1 to 8 alphanumeric characters.'
        )
    ),
  origin: singleAirportSchema,
  destination: singleAirportSchema,
});

const calendarDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, {
    message: 'Date must be a valid YYYY-MM-DD calendar date.',
  });

function parseCalendarDateUtcMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function addCalendarDaysIso(isoDate: string, deltaDays: number): string {
  const dt = new Date(parseCalendarDateUtcMs(isoDate) + deltaDays * 86_400_000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffCalendarDaysIso(startIso: string, endIso: string): number {
  return Math.round(
    (parseCalendarDateUtcMs(endIso) - parseCalendarDateUtcMs(startIso)) /
      86_400_000
  );
}

function validateLegChain(
  legs: Array<z.infer<typeof scrapeLegSchema>>,
  allowedStartSet: Set<string>,
  allowedEndSet: Set<string>,
  maxStops: number | undefined,
  pathPrefix: 'legs' | 'returnLegs',
  labelPrefix: string,
  startLabel: string,
  endLabel: string,
  ctx: z.RefinementCtx
): void {
  if (!allowedStartSet.has(legs[0].origin)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `First ${labelPrefix} leg origin (${legs[0].origin}) must match requested ${startLabel}.`,
      path: [pathPrefix, 0, 'origin'],
    });
  }

  const lastLeg = legs[legs.length - 1];
  if (!allowedEndSet.has(lastLeg.destination)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Final ${labelPrefix} leg destination (${lastLeg.destination}) must match requested ${endLabel}.`,
      path: [pathPrefix, legs.length - 1, 'destination'],
    });
  }

  if (maxStops !== undefined && maxStops < legs.length - 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `maxStops (${maxStops}) cannot be less than required stops (${legs.length - 1}) for ${legs.length} ${labelPrefix} legs.`,
      path: ['maxStops'],
    });
  }

  for (let i = 0; i < legs.length; i++) {
    if (legs[i].origin === legs[i].destination) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${labelPrefix} leg ${i + 1} origin and destination cannot be identical (${legs[i].origin}).`,
        path: [pathPrefix, i, 'destination'],
      });
    }
    if (
      i < legs.length - 1 &&
      legs[i].destination !== legs[i + 1].origin
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${labelPrefix} leg ${i + 1} destination (${legs[i].destination}) must match leg ${i + 2} origin (${legs[i + 1].origin}).`,
        path: [pathPrefix, i + 1, 'origin'],
      });
    }
  }
}

export const scrapeRequestSchema = z
  .object({
    origin: airportLocationSchema,
    destination: airportLocationSchema,
    departureDate: calendarDateSchema.optional(),
    departureDates: z
      .array(calendarDateSchema)
      .min(1, 'At least 1 departure date is required.')
      .max(7, 'At most 7 departure dates within a 7-day (±3 day) window are supported.')
      .optional(),
    departureFlexDays: z
      .union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)])
      .optional(),
    returnDate: calendarDateSchema.optional(),
    returnOrigin: airportLocationSchema.optional(),
    returnDestination: airportLocationSchema.optional(),
    cabinClass: z
      .enum(['economy', 'premium_economy', 'business', 'first'])
      .default('economy'),
    fareTier: z.enum(['Basic', 'Standard']).default('Standard'),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code (e.g. USD).')
      .default('USD'),
    passengers: z.number().int().min(1).max(9).default(1),
    carryOnBags: z.number().int().min(0).max(1).default(0),
    checkedBags: z.number().int().min(0).max(2).default(0),
    provider: z.enum(['google', 'kayak']).optional(),
    maxStops: z.number().int().min(0).max(3).optional(),
    includedAirlines: z
      .array(z.string().trim().toUpperCase().regex(IATA_CARRIER_REGEX))
      .max(20)
      .optional(),
    excludedAirlines: z
      .array(z.string().trim().toUpperCase().regex(IATA_CARRIER_REGEX))
      .max(20)
      .optional(),
    airline: z
      .string()
      .trim()
      .toUpperCase()
      .regex(IATA_CARRIER_REGEX)
      .optional(),
    flightNumber: z
      .string()
      .trim()
      .toUpperCase()
      .transform((val) => val.replace(/\s+/g, ''))
      .pipe(z.string().regex(FLIGHT_NUMBER_LIST_REGEX))
      .optional(),
    legs: z
      .array(scrapeLegSchema)
      .min(2, 'At least 2 legs are required when specifying connecting legs.')
      .max(4, 'At most 4 legs are supported.')
      .optional(),
    returnAirline: z
      .string()
      .trim()
      .toUpperCase()
      .regex(IATA_CARRIER_REGEX)
      .optional(),
    returnFlightNumber: z
      .string()
      .trim()
      .toUpperCase()
      .transform((val) => val.replace(/\s+/g, ''))
      .pipe(z.string().regex(FLIGHT_NUMBER_LIST_REGEX))
      .optional(),
    returnLegs: z
      .array(scrapeLegSchema)
      .min(2, 'At least 2 return legs are required when specifying connecting return legs.')
      .max(4, 'At most 4 return legs are supported.')
      .optional(),
    includeRaw: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    const combinedDates = Array.from(
      new Set([
        ...(data.departureDates ?? []),
        ...(data.departureDate ? [data.departureDate] : []),
      ])
    ).sort();

    if (combinedDates.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Either departureDate or departureDates[] must be provided.',
        path: ['departureDate'],
      });
      return;
    }

    if (data.departureFlexDays && data.departureFlexDays > 0) {
      if (!data.departureDate || (data.departureDates && data.departureDates.length > 0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'departureFlexDays requires a single anchor departureDate and cannot be combined with departureDates[].',
          path: ['departureFlexDays'],
        });
        return;
      }
      if (data.returnDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'Flexible departure date windows (±1–3 days) are supported on one-way queries only.',
          path: ['departureFlexDays'],
        });
        return;
      }
    }

    if (data.returnDate) {
      if (combinedDates.length > 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'Round-trip queries require a single exact departureDate and exact returnDate (flexible date windows are supported on one-way queries only).',
          path: ['departureDates'],
        });
      }

      const exactDeparture = combinedDates[0];
      if (data.returnDate < exactDeparture) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `returnDate (${data.returnDate}) must be on or after departureDate (${exactDeparture}).`,
          path: ['returnDate'],
        });
      }
    } else {
      if (combinedDates.length > 1) {
        const spanDays = diffCalendarDaysIso(
          combinedDates[0],
          combinedDates[combinedDates.length - 1]
        );
        if (spanDays > 6) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `One-way departureDates[] must fall within a maximum 7-calendar-day (±3 day) window (received ${spanDays + 1}-day span from ${combinedDates[0]} to ${combinedDates[combinedDates.length - 1]}).`,
            path: ['departureDates'],
          });
        }
      }

      if (data.returnOrigin || data.returnDestination) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'returnDate is required when returnOrigin or returnDestination is specified.',
          path: ['returnDate'],
        });
      }

      if (
        data.returnAirline ||
        data.returnFlightNumber ||
        (data.returnLegs && data.returnLegs.length > 0)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'returnDate is required when returnAirline, returnFlightNumber, or returnLegs is specified.',
          path: ['returnDate'],
        });
      }
    }

    const originSet = new Set(
      Array.isArray(data.origin) ? data.origin : [data.origin]
    );
    const destSet = new Set(
      Array.isArray(data.destination) ? data.destination : [data.destination]
    );

    if (data.legs && data.legs.length > 0) {
      validateLegChain(
        data.legs,
        originSet,
        destSet,
        data.maxStops,
        'legs',
        'outbound',
        'origin',
        'destination',
        ctx
      );
    }

    if (data.returnLegs && data.returnLegs.length > 0) {
      validateLegChain(
        data.returnLegs,
        new Set([data.returnOrigin ?? data.destination].flat()),
        new Set([data.returnDestination ?? data.origin].flat()),
        data.maxStops,
        'returnLegs',
        'return',
        data.returnOrigin ? 'returnOrigin' : 'destination',
        data.returnDestination ? 'returnDestination' : 'origin',
        ctx
      );
    }
  })
  .transform((data) => {
    let normalizedDates: string[];
    if (
      data.departureDate &&
      data.departureFlexDays &&
      data.departureFlexDays > 0
    ) {
      const expanded: string[] = [];
      for (
        let offset = -data.departureFlexDays;
        offset <= data.departureFlexDays;
        offset++
      ) {
        expanded.push(addCalendarDaysIso(data.departureDate, offset));
      }
      normalizedDates = expanded;
    } else {
      const combinedDates = [
        ...(data.departureDates ?? []),
        ...(data.departureDate ? [data.departureDate] : []),
      ];
      normalizedDates = Array.from(new Set(combinedDates)).sort().slice(0, 7);
    }

    return {
      ...data,
      departureDate: data.departureDate ?? normalizedDates[0],
      departureDates: normalizedDates,
    };
  });
export const scrapeIdSchema = z.string().uuid('Invalid search ID.');
