import { describe, expect, it } from 'vitest';
import { buildWizardUrl, parseWizardStepFromSearch } from '@/hooks/useWizardUrlState';

describe('v0.7.5 Shared ?wizard=<step> URL State Helpers', () => {
  it('parses valid onboarding steps, defaults invalid or empty wizard params to welcome, and returns null when absent', () => {
    expect(parseWizardStepFromSearch('')).toBeNull();
    expect(parseWizardStepFromSearch('?tab=general')).toBeNull();

    expect(parseWizardStepFromSearch('?wizard=welcome')).toBe('welcome');
    expect(parseWizardStepFromSearch('?wizard=restore')).toBe('restore');
    expect(parseWizardStepFromSearch('?wizard=general')).toBe('general');
    expect(parseWizardStepFromSearch('?wizard=connections')).toBe('connections');
    expect(parseWizardStepFromSearch('?wizard=guardrails')).toBe('guardrails');
    expect(parseWizardStepFromSearch('?wizard=security')).toBe('security');
    expect(parseWizardStepFromSearch('?wizard=summary')).toBe('summary');
    expect(parseWizardStepFromSearch('?foo=1&wizard=GUARDRAILS')).toBe('guardrails');

    expect(parseWizardStepFromSearch('?wizard=')).toBe('welcome');
    expect(parseWizardStepFromSearch('?wizard=unknown-step')).toBe('welcome');
  });

  it('adds, updates, and removes ?wizard while preserving other query parameters and hash fragments', () => {
    expect(buildWizardUrl('/dashboard', '', 'welcome')).toBe(
      '/dashboard?wizard=welcome'
    );
    expect(buildWizardUrl('/settings/general', '?wizard=welcome', 'guardrails')).toBe(
      '/settings/general?wizard=guardrails'
    );
    expect(
      buildWizardUrl('/settings/general', '?foo=bar&wizard=security', 'summary', '#top')
    ).toBe('/settings/general?foo=bar&wizard=summary#top');

    expect(buildWizardUrl('/dashboard', '?wizard=summary', null)).toBe('/dashboard');
    expect(
      buildWizardUrl('/settings/general', '?foo=bar&wizard=summary', null, '#top')
    ).toBe('/settings/general?foo=bar#top');
  });
});