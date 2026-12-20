import type { SettingsTabId } from '@/components/settings/settingsTabs';

export type OnboardingStepId =
  | 'welcome'
  | 'restore'
  | 'general'
  | 'connections'
  | 'guardrails'
  | 'security'
  | 'summary';

export interface OnboardingStepDefinition {
  id: OnboardingStepId;
  stepNumber: number;
  shortTitle: string;
  title: string;
  subtitle: string;
  settingsTab?: SettingsTabId;
  settingsTabLabel?: string;
}

export const ONBOARDING_STEPS: OnboardingStepDefinition[] = [
  {
    id: 'welcome',
    stepNumber: 1,
    shortTitle: 'Welcome',
    title: 'Welcome to OpenFareScraper',
    subtitle:
      'A quick guided tour to configure your dual-engine Google Flights & KAYAK Chromium scraper, review anti-bot guardrails, and connect your FlightSentry instance.',
  },
  {
    id: 'restore',
    stepNumber: 2,
    shortTitle: 'Restore',
    title: 'Restore from Backup (Optional)',
    subtitle:
      'Migrating from another container or volume? Import a portable OpenFareScraper .json backup now, or continue to configure this instance from scratch.',
    settingsTab: 'data',
    settingsTabLabel: 'Backup & Data',
  },
  {
    id: 'general',
    stepNumber: 3,
    shortTitle: 'General',
    title: 'Environment & Updates',
    subtitle:
      'Verify your container timezone and configure automatic 24-hour GitHub release checks.',
    settingsTab: 'general',
    settingsTabLabel: 'General Settings',
  },
  {
    id: 'connections',
    stepNumber: 4,
    shortTitle: 'Connections',
    title: 'Connections & Backup Proxies (Optional)',
    subtitle:
      'Add proxies to use when Google Flights or KAYAK blocks this server, or to use for every search.',
    settingsTab: 'connections',
    settingsTabLabel: 'Connections',
  },
  {
    id: 'guardrails',
    stepNumber: 5,
    shortTitle: 'Guardrails',
    title: 'Anti-Bot Pacing, Quotas & Lifecycle',
    subtitle:
      'Review human-like jitter delays, rolling hourly/daily request caps, circuit-breaker cooldowns, and periodic Chromium profile recycling.',
    settingsTab: 'guardrails',
    settingsTabLabel: 'Guardrails',
  },
  {
    id: 'security',
    stepNumber: 6,
    shortTitle: 'Security',
    title: 'Passkeys & FlightSentry API Key',
    subtitle:
      'Optionally enroll a WebAuthn passkey, mint your ofs_... API key, and copy the connection details into FlightSentry.',
    settingsTab: 'security',
    settingsTabLabel: 'Security',
  },
  {
    id: 'summary',
    stepNumber: 7,
    shortTitle: 'Summary',
    title: 'Setup Summary & Ready to Scrape',
    subtitle:
      'Review your instance readiness checklist below. Every setting can be adjusted anytime from Settings.',
  },
];

export function isValidOnboardingStep(value?: string | null): value is OnboardingStepId {
  if (!value) return false;
  return ONBOARDING_STEPS.some((step) => step.id === value);
}

export function normalizeOnboardingStep(value?: string | null): OnboardingStepId | null {
  if (!value) return null;
  const cleaned = value.trim().toLowerCase();
  return isValidOnboardingStep(cleaned) ? cleaned : null;
}