export const DEFAULT_GUARDRAILS = {
  googleMinJitterMs: 4000,
  googleMaxJitterMs: 9000,
  googleSettleDelayMs: 2500,
  googleMaxRequestsPerHour: 20,
  googleMaxRequestsPerDay: 150,
  googleCooldownMinutes: 60,
  browserRecycleScrapes: 100,
} as const;

export interface GuardrailValues {
  googleMinJitterMs: number;
  googleMaxJitterMs: number;
  googleSettleDelayMs: number;
  googleMaxRequestsPerHour: number;
  googleMaxRequestsPerDay: number;
  googleCooldownMinutes: number;
  browserRecycleScrapes: number;
}