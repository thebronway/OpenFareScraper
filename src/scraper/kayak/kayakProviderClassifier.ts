import type { KayakProviderTier } from '@/types';
import { resolveAirlineCodeFromName } from '@/utils/airline';

const IATA_CARRIER_CODE_REGEX = /^(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2}$/;

const MAJOR_OTA_PATTERNS: RegExp[] = [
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

const AIRLINE_NAME_PATTERN =
  /airline|airways|air\s+lines|\bdelta\b|\bunited\b|\bamerican\b|\bjetblue\b|\balaska\b|\bsouthwest\b|\bbritish\b|\blufthansa\b|\bair\s+france\b|\bklm\b|\bvirgin\b|\bemirates\b|\bqatar\b|\bicelandair\b|\baer\s+lingus\b/i;

export const KAYAK_TIER_PRIORITY: Record<KayakProviderTier, number> = {
  airlines: 1,
  major_otas: 2,
  other_otas: 3,
};

export interface ClassifyKayakProviderInput {
  providerName?: string | null;
  providerCode?: string | null;
  providerBadgeType?: string | null;
  isAirlineFlag?: boolean;
  isHackerFare?: boolean;
  knownAirlinesMap?: ReadonlyMap<string, string> | null;
}

/**
 * Airlines Direct is always enabled (locked true); Major OTAs and Other OTAs are opt-in.
 */
export function getEnabledKayakTiers(options: {
  allowMajorOtas?: boolean;
  allowOtherOtas?: boolean;
}): Set<KayakProviderTier> {
  const enabled = new Set<KayakProviderTier>(['airlines']);
  if (options.allowMajorOtas) {
    enabled.add('major_otas');
  }
  if (options.allowOtherOtas) {
    enabled.add('other_otas');
  }
  return enabled;
}

export function classifyKayakProvider(
  input: ClassifyKayakProviderInput
): KayakProviderTier {
  if (input.isHackerFare) {
    return 'other_otas';
  }

  const cleanCode = String(input.providerCode ?? '').trim().toUpperCase();
  const badgeType = String(input.providerBadgeType ?? '').trim().toUpperCase();
  if (
    input.isAirlineFlag ||
    badgeType === 'AIRLINE' ||
    (IATA_CARRIER_CODE_REGEX.test(cleanCode) &&
      input.knownAirlinesMap &&
      input.knownAirlinesMap.has(cleanCode))
  ) {
    return 'airlines';
  }

  const providerName = String(input.providerName ?? '').trim();
  const combined = `${providerName} ${cleanCode}`.trim();
  if (MAJOR_OTA_PATTERNS.some((rx) => rx.test(combined))) {
    return 'major_otas';
  }

  if (
    AIRLINE_NAME_PATTERN.test(providerName) ||
    resolveAirlineCodeFromName(providerName) !== 'XX'
  ) {
    return 'airlines';
  }

  return 'other_otas';
}