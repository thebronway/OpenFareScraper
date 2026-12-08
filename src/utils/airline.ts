const AIRLINE_NAME_TO_IATA: Record<string, string> = {
  // US Major & Low-Cost Carriers
  'american airlines': 'AA',
  american: 'AA',
  aal: 'AA',
  'delta air lines': 'DL',
  delta: 'DL',
  dal: 'DL',
  'united airlines': 'UA',
  united: 'UA',
  ual: 'UA',
  'southwest airlines': 'WN',
  southwest: 'WN',
  'south west': 'WN',
  sw: 'WN',
  swa: 'WN',
  luv: 'WN',
  'alaska airlines': 'AS',
  alaska: 'AS',
  asa: 'AS',
  'jetblue airways': 'B6',
  jetblue: 'B6',
  'jet blue': 'B6',
  jb: 'B6',
  jbu: 'B6',
  'spirit airlines': 'NK',
  spirit: 'NK',
  nks: 'NK',
  'frontier airlines': 'F9',
  frontier: 'F9',
  fft: 'F9',
  'hawaiian airlines': 'HA',
  hawaiian: 'HA',
  hal: 'HA',
  'allegiant air': 'G4',
  allegiant: 'G4',
  aay: 'G4',
  'sun country airlines': 'SY',
  'sun country': 'SY',
  suncountry: 'SY',
  sc: 'SY',
  'breeze airways': 'MX',
  breeze: 'MX',
  'avelo airlines': 'XP',
  avelo: 'XP',

  // Azores, North America & Regional Carriers
  azores: 'S4',
  'azores airlines': 'S4',
  sata: 'S4',
  'sata internacional': 'S4',
  rzo: 'S4',
  'sata air acores': 'SP',
  'sata air açores': 'SP',
  sat: 'SP',
  'air canada': 'AC',
  aircanada: 'AC',
  aca: 'AC',
  westjet: 'WS',
  'west jet': 'WS',
  wja: 'WS',
  porter: 'PD',
  'porter airlines': 'PD',
  poe: 'PD',
  'air transat': 'TS',
  transat: 'TS',
  tsc: 'TS',
  flair: 'F8',
  'flair airlines': 'F8',
  fle: 'F8',
  sunwing: 'WG',
  skywest: 'OO',
  'skywest airlines': 'OO',
  skw: 'OO',
  republic: 'YX',
  'republic airways': 'YX',
  rpa: 'YX',
  envoy: 'MQ',
  'envoy air': 'MQ',
  eny: 'MQ',
  endeavor: '9E',
  'endeavor air': '9E',
  edv: '9E',
  'psa airlines': 'OH',
  jia: 'OH',
  mesa: 'YV',
  'mesa airlines': 'YV',
  ash: 'YV',
  horizon: 'QX',
  'horizon air': 'QX',
  qxe: 'QX',
  gojet: 'G7',
  'gojet airlines': 'G7',
  gjs: 'G7',
  piedmont: 'PT',
  'piedmont airlines': 'PT',
  pdt: 'PT',
  commuteair: 'C5',
  uca: 'C5',
  'cape air': '9K',
  capeair: '9K',
  kap: '9K',
  'contour airlines': 'LF',
  'southern airways express': '9X',
  jsx: 'XE',

  // Europe & Transatlantic Carriers
  'british airways': 'BA',
  british: 'BA',
  baw: 'BA',
  lufthansa: 'LH',
  dlh: 'LH',
  'air france': 'AF',
  airfrance: 'AF',
  afr: 'AF',
  klm: 'KL',
  'klm royal dutch airlines': 'KL',
  virgin: 'VS',
  'virgin atlantic': 'VS',
  virginatlantic: 'VS',
  vir: 'VS',
  iberia: 'IB',
  'aer lingus': 'EI',
  swiss: 'LX',
  'swiss international air lines': 'LX',
  'austrian airlines': 'OS',
  brussels: 'SN',
  'brussels airlines': 'SN',
  bel: 'SN',
  'scandinavian airlines': 'SK',
  'sas scandinavian airlines': 'SK',
  sas: 'SK',
  finnair: 'AY',
  fin: 'AY',
  'tap air portugal': 'TP',
  ita: 'AZ',
  'ita airways': 'AZ',
  'turkish airlines': 'TK',
  icelandair: 'FI',
  ice: 'FI',
  'play airlines': 'OG',
  norse: 'N0',
  'norse atlantic airways': 'N0',
  lot: 'LO',
  'lot polish': 'LO',
  'lot polish airlines': 'LO',
  aegean: 'A3',
  'aegean airlines': 'A3',
  aee: 'A3',
  'croatia airlines': 'OU',
  ctn: 'OU',
  ryanair: 'FR',
  ryr: 'FR',
  easyjet: 'U2',
  ezy: 'U2',
  wizz: 'W6',
  'wizz air': 'W6',
  wzz: 'W6',
  vueling: 'VY',
  vlg: 'VY',
  norwegian: 'DY',
  'norwegian air shuttle': 'DY',
  noz: 'DY',
  condor: 'DE',
  cfg: 'DE',
  eurowings: 'EW',
  ewg: 'EW',
  discover: '4Y',
  'discover airlines': '4Y',
  ocn: '4Y',
  edelweiss: 'WK',
  'edelweiss air': 'WK',
  edw: 'WK',
  'air dolomiti': 'EN',
  dla: 'EN',
  'air europa': 'UX',
  aea: 'UX',
  transavia: 'HV',
  tra: 'HV',
  tarom: 'RO',
  rot: 'RO',
  airbaltic: 'BT',
  'french bee': 'BF',
  corsair: 'SS',

  // Asia-Pacific Carriers
  singapore: 'SQ',
  'singapore airlines': 'SQ',
  sia: 'SQ',
  cathay: 'CX',
  'cathay pacific': 'CX',
  cpa: 'CX',
  'japan airlines': 'JL',
  ana: 'NH',
  'all nippon airways': 'NH',
  'korean air': 'KE',
  starlux: 'JX',
  'starlux airlines': 'JX',
  sjx: 'JX',
  asiana: 'OZ',
  'asiana airlines': 'OZ',
  aar: 'OZ',
  eva: 'BR',
  'eva air': 'BR',
  'china airlines': 'CI',
  cal: 'CI',
  'air china': 'CA',
  cca: 'CA',
  shenzhen: 'ZH',
  'shenzhen airlines': 'ZH',
  csz: 'ZH',
  'china eastern': 'MU',
  'china eastern airlines': 'MU',
  'china southern': 'CZ',
  'china southern airlines': 'CZ',
  'air india': 'AI',
  aic: 'AI',
  indigo: '6E',
  igo: '6E',
  malaysia: 'MH',
  'malaysia airlines': 'MH',
  mas: 'MH',
  thai: 'TG',
  'thai airways': 'TG',
  tha: 'TG',
  'vietnam airlines': 'VN',
  hvn: 'VN',
  'philippine airlines': 'PR',
  pal: 'PR',
  garuda: 'GA',
  'garuda indonesia': 'GA',
  gia: 'GA',
  srilankan: 'UL',
  'srilankan airlines': 'UL',
  alk: 'UL',
  jetstar: 'JQ',
  jst: 'JQ',
  airasia: 'AK',
  axm: 'AK',
  scoot: 'TR',
  tgw: 'TR',
  xiamen: 'MF',
  xiamenair: 'MF',
  cxa: 'MF',
  'air tahiti nui': 'TN',
  tht: 'TN',
  miat: 'OM',
  'miat mongolian airlines': 'OM',
  mgl: 'OM',
  qantas: 'QF',
  qfa: 'QF',
  'virgin australia': 'VA',
  virginaustralia: 'VA',
  voz: 'VA',
  'air new zealand': 'NZ',
  fiji: 'FJ',
  'fiji airways': 'FJ',
  fji: 'FJ',
  zipair: 'ZG',
  'cebu pacific': '5J',

  // Middle East, Africa & Latin America Carriers
  emirates: 'EK',
  uae: 'EK',
  qatar: 'QR',
  'qatar airways': 'QR',
  qtr: 'QR',
  'etihad airways': 'EY',
  saudia: 'SV',
  sva: 'SV',
  'royal jordanian': 'RJ',
  rja: 'RJ',
  'el al': 'LY',
  elal: 'LY',
  ely: 'LY',
  'oman air': 'WY',
  oma: 'WY',
  'gulf air': 'GF',
  gfa: 'GF',
  'middle east airlines': 'ME',
  mea: 'ME',
  ethiopian: 'ET',
  'ethiopian airlines': 'ET',
  eth: 'ET',
  'royal air maroc': 'AT',
  ram: 'AT',
  egyptair: 'MS',
  msr: 'MS',
  'kenya airways': 'KQ',
  'south african': 'SA',
  'south african airways': 'SA',
  saa: 'SA',
  aeromexico: 'AM',
  amx: 'AM',
  avianca: 'AV',
  ava: 'AV',
  copa: 'CM',
  'copa airlines': 'CM',
  cmp: 'CM',
  latam: 'LA',
  'latam airlines': 'LA',
  lan: 'LA',
  volaris: 'Y4',
  voi: 'Y4',
  vivaaerobus: 'VB',
  'viva aerobus': 'VB',
  viva: 'VB',
  viv: 'VB',
  azul: 'AD',
  'azul brazilian airlines': 'AD',
  azu: 'AD',
  gol: 'G3',
  'gol linhas aéreas': 'G3',
  glo: 'G3',
  'aerolineas argentinas': 'AR',
  'aerolíneas argentinas': 'AR',
  arg: 'AR',
};

const IATA_TO_AIRLINE_NAME: Record<string, string> = {
  // US Major & Low-Cost Carriers
  AA: 'American Airlines',
  DL: 'Delta Air Lines',
  UA: 'United Airlines',
  WN: 'Southwest Airlines',
  AS: 'Alaska Airlines',
  B6: 'JetBlue Airways',
  NK: 'Spirit Airlines',
  F9: 'Frontier Airlines',
  HA: 'Hawaiian Airlines',
  G4: 'Allegiant Air',
  SY: 'Sun Country Airlines',
  MX: 'Breeze Airways',
  XP: 'Avelo Airlines',

  // Azores, North America & Regional Carriers
  S4: 'Azores Airlines',
  SP: 'SATA Air Açores',
  AC: 'Air Canada',
  WS: 'WestJet',
  PD: 'Porter Airlines',
  TS: 'Air Transat',
  F8: 'Flair Airlines',
  WG: 'Sunwing Airlines',
  OO: 'SkyWest Airlines',
  YX: 'Republic Airways',
  MQ: 'Envoy Air',
  '9E': 'Endeavor Air',
  OH: 'PSA Airlines',
  YV: 'Mesa Airlines',
  QX: 'Horizon Air',
  G7: 'GoJet Airlines',
  PT: 'Piedmont Airlines',
  C5: 'CommuteAir',
  '9K': 'Cape Air',
  LF: 'Contour Airlines',
  '9X': 'Southern Airways Express',
  XE: 'JSX',

  // Europe & Transatlantic Carriers
  BA: 'British Airways',
  AF: 'Air France',
  LH: 'Lufthansa',
  KL: 'KLM Royal Dutch Airlines',
  IB: 'Iberia',
  EI: 'Aer Lingus',
  AZ: 'ITA Airways',
  LX: 'Swiss International Air Lines',
  OS: 'Austrian Airlines',
  SK: 'SAS Scandinavian Airlines',
  TP: 'TAP Air Portugal',
  TK: 'Turkish Airlines',
  VS: 'Virgin Atlantic',
  FI: 'Icelandair',
  AY: 'Finnair',
  LO: 'LOT Polish Airlines',
  SN: 'Brussels Airlines',
  A3: 'Aegean Airlines',
  OU: 'Croatia Airlines',
  FR: 'Ryanair',
  U2: 'easyJet',
  W6: 'Wizz Air',
  VY: 'Vueling',
  DY: 'Norwegian Air Shuttle',
  DE: 'Condor',
  EW: 'Eurowings',
  '4Y': 'Discover Airlines',
  WK: 'Edelweiss Air',
  EN: 'Air Dolomiti',
  UX: 'Air Europa',
  HV: 'Transavia',
  RO: 'TAROM',
  OG: 'PLAY',
  N0: 'Norse Atlantic Airways',
  BT: 'airBaltic',
  BF: 'French bee',
  SS: 'Corsair',

  // Asia-Pacific Carriers
  SQ: 'Singapore Airlines',
  CX: 'Cathay Pacific',
  NH: 'All Nippon Airways',
  JL: 'Japan Airlines',
  KE: 'Korean Air',
  QF: 'Qantas',
  VA: 'Virgin Australia',
  NZ: 'Air New Zealand',
  FJ: 'Fiji Airways',
  JX: 'STARLUX Airlines',
  OZ: 'Asiana Airlines',
  BR: 'EVA Air',
  CI: 'China Airlines',
  CA: 'Air China',
  ZH: 'Shenzhen Airlines',
  MU: 'China Eastern Airlines',
  CZ: 'China Southern Airlines',
  AI: 'Air India',
  '6E': 'IndiGo',
  MH: 'Malaysia Airlines',
  TG: 'Thai Airways',
  VN: 'Vietnam Airlines',
  PR: 'Philippine Airlines',
  GA: 'Garuda Indonesia',
  UL: 'SriLankan Airlines',
  JQ: 'Jetstar',
  AK: 'AirAsia',
  TR: 'Scoot',
  MF: 'XiamenAir',
  TN: 'Air Tahiti Nui',
  OM: 'MIAT Mongolian Airlines',
  ZG: 'ZIPAIR',
  '5J': 'Cebu Pacific',

  // Middle East, Africa & Latin America Carriers
  QR: 'Qatar Airways',
  EK: 'Emirates',
  EY: 'Etihad Airways',
  SV: 'Saudia',
  RJ: 'Royal Jordanian',
  LY: 'El Al',
  WY: 'Oman Air',
  GF: 'Gulf Air',
  ME: 'Middle East Airlines',
  ET: 'Ethiopian Airlines',
  AT: 'Royal Air Maroc',
  MS: 'EgyptAir',
  KQ: 'Kenya Airways',
  SA: 'South African Airways',
  AM: 'Aeromexico',
  AV: 'Avianca',
  CM: 'Copa Airlines',
  LA: 'LATAM Airlines',
  Y4: 'Volaris',
  VB: 'VivaAerobus',
  AD: 'Azul Brazilian Airlines',
  G3: 'GOL Linhas Aéreas',
  AR: 'Aerolíneas Argentinas',
};

const IATA_CARRIER_CODE_REGEX = /^(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2}$/;
const NON_OPERATING_CARRIER_CODES = new Set(['XX', 'UN']);

export function isValidOperatingCarrierCode(code: string): boolean {
  const upper = code.trim().toUpperCase();
  return (
    IATA_CARRIER_CODE_REGEX.test(upper) &&
    !NON_OPERATING_CARRIER_CODES.has(upper)
  );
}

export function normalizeAirlineCode(rawCodeOrName: string): string {
  const trimmed = rawCodeOrName.trim();
  if (!trimmed) return 'XX';

  const mapped = AIRLINE_NAME_TO_IATA[trimmed.toLowerCase()];
  if (mapped) {
    return mapped;
  }

  const upper = trimmed.toUpperCase();
  if (IATA_CARRIER_CODE_REGEX.test(upper)) {
    return NON_OPERATING_CARRIER_CODES.has(upper) ? 'XX' : upper;
  }

  // Handle combined designators like "UA 1492"
  const prefixMatch = upper.match(
    /^((?=[A-Z0-9]*[A-Z])[A-Z0-9]{2})\s*\d+[A-Z]?$/
  );
  if (prefixMatch?.[1]) {
    return NON_OPERATING_CARRIER_CODES.has(prefixMatch[1])
      ? 'XX'
      : prefixMatch[1];
  }

  return 'XX';
}

export function resolveAirlineCodeFromName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) return 'XX';

  const direct = AIRLINE_NAME_TO_IATA[trimmed.toLowerCase()];
  if (direct) {
    return direct;
  }

  // Handle multi-carrier DOM labels such as "Delta, Virgin Atlantic" or "United • Lufthansa"
  const parts = trimmed
    .split(/[,•·/|]+/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  for (const part of parts) {
    const mapped = AIRLINE_NAME_TO_IATA[part];
    if (mapped) {
      return mapped;
    }
  }

  return 'XX';
}

export function resolveAirlineName(
  iataCode: string,
  fallbackName?: string | null
): string {
  if (fallbackName && fallbackName.trim().length > 1) {
    return fallbackName.trim();
  }
  const normalized = normalizeAirlineCode(iataCode);
  return IATA_TO_AIRLINE_NAME[normalized] ?? normalized;
}

export function cleanFlightNumber(
  rawFlightNumber: string,
  carrierCode?: string
): string {
  const cleaned = rawFlightNumber.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return '';

  if (/^\d+[A-Z]?$/.test(cleaned)) {
    return cleaned;
  }

  if (carrierCode) {
    const normalizedCarrier = normalizeAirlineCode(carrierCode);
    if (cleaned.startsWith(normalizedCarrier) && cleaned.length > 2) {
      return cleaned.slice(normalizedCarrier.length);
    }
  }

  const match = cleaned.match(/^(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2}(\d+[A-Z]?)$/);
  if (match?.[1]) {
    return match[1];
  }

  return cleaned;
}