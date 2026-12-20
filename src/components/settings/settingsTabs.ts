export type SettingsTabId = 'general' | 'connections' | 'scrapers' | 'guardrails' | 'security' | 'data';

export interface SettingsTabDefinition {
  id: SettingsTabId;
  label: string;
}

export const DEFAULT_SETTINGS_TAB: SettingsTabId = 'general';

export const SETTINGS_TABS: SettingsTabDefinition[] = [
  { id: 'general', label: 'General' },
  { id: 'connections', label: 'Connections' },
  { id: 'scrapers', label: 'Scrapers' },
  { id: 'guardrails', label: 'Guardrails' },
  { id: 'security', label: 'Security' },
  { id: 'data', label: 'Backup & Data' },
];

export function isValidSettingsTab(value?: string | null): value is SettingsTabId {
  if (!value) return false;
  return SETTINGS_TABS.some((tab) => tab.id === value);
}

export function normalizeSettingsTab(value?: string | null): SettingsTabId | null {
  if (!value) return null;
  const cleaned = value.trim().toLowerCase();
  if (isValidSettingsTab(cleaned)) {
    return cleaned;
  }
  return null;
}