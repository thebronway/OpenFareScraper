'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { normalizeOnboardingStep, type OnboardingStepId } from '@/components/onboarding/types';

export const WIZARD_QUERY_PARAM = 'wizard';

export function parseWizardStepFromSearch(search: string): OnboardingStepId | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  if (!params.has(WIZARD_QUERY_PARAM)) return null;
  const raw = params.get(WIZARD_QUERY_PARAM);
  return normalizeOnboardingStep(raw) ?? 'welcome';
}

export function buildWizardUrl(
  pathname: string,
  search: string,
  step: OnboardingStepId | null,
  hash = ''
): string {
  const params = new URLSearchParams(search);
  if (step) {
    params.set(WIZARD_QUERY_PARAM, step);
  } else {
    params.delete(WIZARD_QUERY_PARAM);
  }
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ''}${hash}`;
}

export function useWizardUrlState() {
  const searchParams = useSearchParams();
  // Read the step on the first render, so a page opened with ?wizard= shows
  // the wizard straight away instead of the page first.
  const [wizardStep, setWizardStepState] = useState<OnboardingStepId | null>(() =>
    parseWizardStepFromSearch(searchParams?.toString() ?? '')
  );

  useEffect(() => {
    const syncFromLocation = () => {
      if (typeof window === 'undefined') return;
      setWizardStepState(parseWizardStepFromSearch(window.location.search));
    };

    syncFromLocation();
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, []);

  const pushWizardState = useCallback((nextStep: OnboardingStepId | null) => {
    setWizardStepState(nextStep);
    if (typeof window === 'undefined') return;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const nextUrl = buildWizardUrl(
      window.location.pathname,
      window.location.search,
      nextStep,
      window.location.hash
    );
    if (nextUrl !== currentUrl) {
      window.history.pushState(null, '', nextUrl);
    }
  }, []);

  const openWizard = useCallback(
    (step: OnboardingStepId = 'welcome') => {
      pushWizardState(step);
    },
    [pushWizardState]
  );

  const setWizardStep = useCallback(
    (step: OnboardingStepId) => {
      pushWizardState(step);
    },
    [pushWizardState]
  );

  const closeWizard = useCallback(() => {
    pushWizardState(null);
  }, [pushWizardState]);

  return {
    isOpen: wizardStep !== null,
    activeStepId: wizardStep ?? ('welcome' as OnboardingStepId),
    openWizard,
    setWizardStep,
    closeWizard,
  };
}