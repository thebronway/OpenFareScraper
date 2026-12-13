export const DEFAULT_GUARDRAILS = {
  googleMinJitterMs: 4000,
  googleMaxJitterMs: 9000,
  googleSettleDelayMs: 2500,
  googleMaxRequestsPerHour: 20,
  googleMaxRequestsPerDay: 150,
  googleCooldownMinutes: 60,
  kayakMinJitterMs: 5000,
  kayakMaxJitterMs: 12000,
  kayakSettleDelayMs: 3500,
  kayakMaxRequestsPerHour: 15,
  kayakMaxRequestsPerDay: 100,
  kayakCooldownMinutes: 90,
  browserRecycleScrapes: 100,
} as const;

export interface GuardrailValues {
  googleMinJitterMs: number;
  googleMaxJitterMs: number;
  googleSettleDelayMs: number;
  googleMaxRequestsPerHour: number;
  googleMaxRequestsPerDay: number;
  googleCooldownMinutes: number;
  kayakMinJitterMs: number;
  kayakMaxJitterMs: number;
  kayakSettleDelayMs: number;
  kayakMaxRequestsPerHour: number;
  kayakMaxRequestsPerDay: number;
  kayakCooldownMinutes: number;
  browserRecycleScrapes: number;
}