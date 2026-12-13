const IATA_REGEX = /^[A-Z]{3}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_REGEX = /^[A-Z]{3}$/;
const VALID_ENGINES = new Set(['google', 'kayak', 'both', 'auto-failback']);
const VALID_CABINS = new Set(['economy', 'premium_economy', 'business', 'first']);
const VALID_TIERS = new Set(['Standard', 'Basic']);
const VALID_KAYAK_TIERS = new Set(['airlines', 'major_otas', 'other_otas']);
const VALID_KAYAK_DATE_MODES = new Set(['auto', 'flexible', 'after', 'sequential']);
const ALLOWED_PROXY_PROTOCOLS = new Set(['http:', 'https:', 'socks5:']);

function defaultFutureDate(daysAhead = 45) {
  const dt = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

function parseAirportCodes(raw, flagName) {
  const codes = Array.from(
    new Set(
      String(raw || '')
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
    )
  );
  if (codes.length === 0 || codes.length > 8) {
    throw new Error(`${flagName} requires 1 to 8 comma-separated 3-letter IATA codes.`);
  }
  for (const code of codes) {
    if (!IATA_REGEX.test(code)) {
      throw new Error(`Invalid IATA airport code "${code}" in ${flagName}.`);
    }
  }
  return codes;
}

function parseCalendarDates(raw, flagName) {
  const tokens = Array.from(
    new Set(
      String(raw || '')
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean)
    )
  );
  if (tokens.length === 0 || tokens.length > 7) {
    throw new Error(`${flagName} requires 1 to 7 comma-separated YYYY-MM-DD dates.`);
  }
  for (const token of tokens) {
    if (!DATE_REGEX.test(token)) {
      throw new Error(`Invalid date "${token}" in ${flagName} (expected YYYY-MM-DD).`);
    }
    const [y, m, d] = token.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      throw new Error(`Invalid calendar date "${token}" in ${flagName}.`);
    }
  }
  return tokens.sort();
}

function parseBoundedInt(raw, flagName, min, max) {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new Error(`${flagName} must be an integer between ${min} and ${max}.`);
  }
  return num;
}

function validateSafeProxy(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('--proxy must be a valid URL (http://, https://, or socks5://).');
  }
  if (!ALLOWED_PROXY_PROTOCOLS.has(parsed.protocol)) {
    throw new Error('--proxy protocol must be http://, https://, or socks5://.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('169.254.') ||
    host.includes('metadata')
  ) {
    throw new Error('--proxy cannot target loopback or cloud metadata hosts.');
  }
  return raw;
}

export function printCliHelp() {
  console.log(`
OpenFareScraper Research & Diagnostic CLI (Google Flights + KAYAK)

Usage:
  node scripts/probes/cli.mjs [options]

Options:
  --engine <mode>           google | kayak | both | auto-failback (default: auto-failback)
  --origin <IATA,...>       1-8 origin IATA codes (default: JFK)
  --dest <IATA,...>         1-8 destination IATA codes (default: LHR)
  --date <YYYY-MM-DD,...>   1-7 comma-separated departure dates (default: +45 days from today)
  --kayak-date-mode <mode>  auto | flexible | after | sequential (default: auto)
  --cabin <class>           economy | premium_economy | business | first (default: economy)
  --tier <tier>             Standard | Basic (default: Standard)
  --adults <1-9>            Adult passenger count (default: 1)
  --carry-on <0-1>          Carry-on bags per passenger (default: 0)
  --checked <0-2>           Checked bags per passenger (default: 0)
  --currency <ISO>          3-letter ISO currency code (default: USD)
  --max-stops <0-3>         Optional maximum stops filter (0 = nonstop)
  --kayak-tiers <list>      Comma list: airlines,major_otas,other_otas (default: airlines,major_otas)
  --settle-ms <ms>          Extra settle wait in ms (default: 3500)
  --proxy <url>             Optional outbound proxy URL
  --dump-raw                Save raw JSON/HTML diagnostics to /app/data/research/
  --help                    Show this help message
`);
}

export function parseCliArgs(argv) {
  const initialDate = defaultFutureDate(45);
  const opts = {
    engine: 'auto-failback',
    origin: ['JFK'],
    destination: ['LHR'],
    departureDate: initialDate,
    departureDates: [initialDate],
    kayakDateMode: 'auto',
    cabinClass: 'economy',
    fareTier: 'Standard',
    adults: 1,
    carryOnBags: 0,
    checkedBags: 0,
    currency: 'USD',
    maxStops: undefined,
    kayakTiers: new Set(['airlines', 'major_otas']),
    settleMs: 3500,
    proxyUrl: null,
    dumpRaw: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      return opts;
    }
    if (arg === '--dump-raw') {
      opts.dumpRaw = true;
      continue;
    }

    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new Error(`Missing value for flag "${arg}".`);
    }
    i += 1;

    switch (arg) {
      case '--engine':
        if (!VALID_ENGINES.has(next)) {
          throw new Error(`--engine must be one of: ${Array.from(VALID_ENGINES).join(', ')}`);
        }
        opts.engine = next;
        break;
      case '--origin':
        opts.origin = parseAirportCodes(next, '--origin');
        break;
      case '--dest':
        opts.destination = parseAirportCodes(next, '--dest');
        break;
      case '--date': {
        const dates = parseCalendarDates(next, '--date');
        opts.departureDates = dates;
        opts.departureDate = dates[0];
        break;
      }
      case '--kayak-date-mode':
        if (!VALID_KAYAK_DATE_MODES.has(next)) {
          throw new Error(
            `--kayak-date-mode must be one of: ${Array.from(VALID_KAYAK_DATE_MODES).join(', ')}`
          );
        }
        opts.kayakDateMode = next;
        break;
      case '--cabin':
        if (!VALID_CABINS.has(next)) {
          throw new Error(`--cabin must be one of: ${Array.from(VALID_CABINS).join(', ')}`);
        }
        opts.cabinClass = next;
        break;
      case '--tier':
        if (!VALID_TIERS.has(next)) {
          throw new Error('--tier must be Standard or Basic.');
        }
        opts.fareTier = next;
        break;
      case '--adults':
        opts.adults = parseBoundedInt(next, '--adults', 1, 9);
        break;
      case '--carry-on':
        opts.carryOnBags = parseBoundedInt(next, '--carry-on', 0, 1);
        break;
      case '--checked':
        opts.checkedBags = parseBoundedInt(next, '--checked', 0, 2);
        break;
      case '--currency': {
        const curr = next.trim().toUpperCase();
        if (!CURRENCY_REGEX.test(curr)) {
          throw new Error('--currency must be a 3-letter ISO currency code (e.g. USD).');
        }
        opts.currency = curr;
        break;
      }
      case '--max-stops':
        opts.maxStops = parseBoundedInt(next, '--max-stops', 0, 3);
        break;
      case '--kayak-tiers': {
        const tiers = next
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        if (tiers.length === 0) {
          throw new Error('--kayak-tiers must enable at least one provider tier.');
        }
        for (const t of tiers) {
          if (!VALID_KAYAK_TIERS.has(t)) {
            throw new Error(`Unknown KAYAK tier "${t}". Use: airlines, major_otas, other_otas`);
          }
        }
        opts.kayakTiers = new Set(tiers);
        break;
      }
      case '--settle-ms':
        opts.settleMs = parseBoundedInt(next, '--settle-ms', 500, 30000);
        break;
      case '--proxy':
        opts.proxyUrl = validateSafeProxy(next.trim());
        break;
      default:
        throw new Error(`Unknown CLI flag "${arg}". Use --help for options.`);
    }
  }

  return opts;
}