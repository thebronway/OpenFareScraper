'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import FloatingToast from '@/components/common/FloatingToast';
import ModalShell from '@/components/common/ModalShell';
import type { SettingsTabId } from '@/components/settings/settingsTabs';
import { useToast } from '@/hooks/useToast';
import type { AdminPasskeyRecord, ApiKeyRecord, PublicScraperSettings } from '@/types';
import OnboardingStepperHeader from './OnboardingStepperHeader';
import CompletionStep from './steps/CompletionStep';
import ConnectionsStep from './steps/ConnectionsStep';
import GeneralStep from './steps/GeneralStep';
import GuardrailsStep from './steps/GuardrailsStep';
import RestoreStep from './steps/RestoreStep';
import SecurityStep from './steps/SecurityStep';
import WelcomeStep from './steps/WelcomeStep';
import { ONBOARDING_STEPS, type OnboardingStepId } from './types';
import { useOnboardingAutoSave } from './useOnboardingAutoSave';

interface Props {
  isOpen: boolean;
  launchContext?: 'dashboard' | 'settings';
  activeStepId?: OnboardingStepId;
  settings: PublicScraperSettings | null;
  timezone: string;
  keys: ApiKeyRecord[];
  passkeys: AdminPasskeyRecord[];
  onRefreshKeys: () => Promise<void>;
  onPasskeysUpdated: (passkeys: AdminPasskeyRecord[]) => void;
  onSettingsUpdated: (updated: PublicScraperSettings) => void;
  onStepChange?: (stepId: OnboardingStepId) => void;
  onDismiss?: (updatedSettings?: PublicScraperSettings) => Promise<void> | void;
  onNavigateToSettingsTab?: (tab: SettingsTabId) => void;
  onComplete: (updatedSettings?: PublicScraperSettings) => Promise<void> | void;
}

export default function OnboardingModal({
  isOpen,
  launchContext = 'dashboard',
  activeStepId,
  settings,
  timezone,
  keys,
  passkeys,
  onRefreshKeys,
  onPasskeysUpdated,
  onSettingsUpdated,
  onStepChange,
  onDismiss,
  onNavigateToSettingsTab,
  onComplete,
}: Props) {
  const [stepIndex, setStepIndex] = useState(() => {
    if (!activeStepId) return 0;
    const found = ONBOARDING_STEPS.findIndex((s) => s.id === activeStepId);
    return found >= 0 ? found : 0;
  });

  const {
    toast: bannerFeedback,
    showToast: showFeedback,
    dismissToast: dismissFeedback,
    pauseToastTimer: pauseFeedbackTimer,
    resumeToastTimer: resumeFeedbackTimer,
  } = useToast();

  const {
    draftSettings,
    setDraftSettings,
    isNavigating,
    lastPersistedSettingsRef,
    syncFromSettings,
    flushPendingChanges,
    markOnboardingCompleted,
  } = useOnboardingAutoSave({
    isOpen,
    settings,
    onSettingsUpdated,
    showFeedback,
  });

  const wasOpenRef = useRef(false);
  const prevActiveStepIdRef = useRef<OnboardingStepId | undefined>(activeStepId);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeStepId && activeStepId !== prevActiveStepIdRef.current) {
      const found = ONBOARDING_STEPS.findIndex((s) => s.id === activeStepId);
      if (found >= 0) {
        setStepIndex(found);
      }
    }
    prevActiveStepIdRef.current = activeStepId;
  }, [activeStepId]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const initialIdx = activeStepId
        ? Math.max(0, ONBOARDING_STEPS.findIndex((s) => s.id === activeStepId))
        : 0;
      setStepIndex(initialIdx);
      prevActiveStepIdRef.current = activeStepId;
      dismissFeedback();
      syncFromSettings(settings);
    } else if (isOpen && !draftSettings && settings) {
      syncFromSettings(settings);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, activeStepId, settings, draftSettings, dismissFeedback, syncFromSettings]);

  // Synchronously reset scroll position to top before paint when opening or switching steps
  useLayoutEffect(() => {
    if (!isOpen) return;
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [stepIndex, isOpen]);

  const handleFinishAndClose = useCallback(async () => {
    if (!draftSettings || isNavigating) return;
    const finalized = await markOnboardingCompleted();
    await onComplete(finalized);
  }, [draftSettings, isNavigating, markOnboardingCompleted, onComplete]);

  const handleDismiss = useCallback(async () => {
    if (!draftSettings || isNavigating) return;
    if (launchContext === 'settings') {
      await flushPendingChanges();
      const latest = lastPersistedSettingsRef.current ?? draftSettings;
      if (onDismiss) {
        await onDismiss(latest);
      } else {
        await onComplete(latest);
      }
      return;
    }
    const finalized = await markOnboardingCompleted();
    if (onDismiss) {
      await onDismiss(finalized);
    } else {
      await onComplete(finalized);
    }
  }, [
    draftSettings,
    isNavigating,
    launchContext,
    flushPendingChanges,
    lastPersistedSettingsRef,
    markOnboardingCompleted,
    onDismiss,
    onComplete,
  ]);

  const handleJumpToSettingsTab = useCallback(
    async (tab: SettingsTabId) => {
      if (isNavigating) return;
      await flushPendingChanges();
      if (onNavigateToSettingsTab) {
        onNavigateToSettingsTab(tab);
      }
    },
    [isNavigating, flushPendingChanges, onNavigateToSettingsTab]
  );

  const handleDirectSettingsSync = useCallback(
    (updated: PublicScraperSettings) => {
      syncFromSettings(updated);
      onSettingsUpdated(updated);
    },
    [syncFromSettings, onSettingsUpdated]
  );

  if (!isOpen || !draftSettings) return null;

  const currentStep = ONBOARDING_STEPS[stepIndex] || ONBOARDING_STEPS[0];
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === ONBOARDING_STEPS.length - 1;

  const navigateToStepIndex = (targetIdx: number) => {
    const clamped = Math.min(ONBOARDING_STEPS.length - 1, Math.max(0, targetIdx));
    setStepIndex(clamped);
    const targetStep = ONBOARDING_STEPS[clamped];
    if (targetStep && onStepChange) {
      onStepChange(targetStep.id);
    }
  };

  const goNext = async () => {
    dismissFeedback();
    if (isLastStep) {
      await handleFinishAndClose();
      return;
    }
    const ok = await flushPendingChanges();
    if (ok) {
      navigateToStepIndex(stepIndex + 1);
    }
  };

  const goBack = async () => {
    dismissFeedback();
    const ok = await flushPendingChanges();
    if (ok) {
      navigateToStepIndex(stepIndex - 1);
    }
  };

  const handleSelectStep = async (targetIdx: number) => {
    if (targetIdx === stepIndex) return;
    dismissFeedback();
    const ok = await flushPendingChanges();
    if (ok) {
      navigateToStepIndex(targetIdx);
    }
  };

  const renderStepContent = (stepId: OnboardingStepId) => {
    switch (stepId) {
      case 'welcome':
        return <WelcomeStep />;
      case 'restore':
        return (
          <RestoreStep
            settings={draftSettings}
            onRestored={async (updated) => {
              handleDirectSettingsSync(updated);
              await onRefreshKeys();
            }}
            onJumpToSummary={() => navigateToStepIndex(ONBOARDING_STEPS.length - 1)}
            onNotify={showFeedback}
          />
        );
      case 'general':
        return (
          <GeneralStep
            settings={draftSettings}
            timezone={timezone}
            onChange={setDraftSettings}
          />
        );
      case 'connections':
        return (
          <ConnectionsStep
            settings={draftSettings}
            onSettingsSynced={handleDirectSettingsSync}
            onNotify={showFeedback}
          />
        );
      case 'guardrails':
        return (
          <GuardrailsStep
            settings={draftSettings}
            onChange={setDraftSettings}
          />
        );
      case 'security':
        return (
          <SecurityStep
            keys={keys}
            passkeys={passkeys}
            onRefreshKeys={onRefreshKeys}
            onPasskeysUpdated={onPasskeysUpdated}
            onNotify={showFeedback}
          />
        );
      case 'summary':
        return (
          <CompletionStep
            settings={draftSettings}
            keys={keys}
            passkeys={passkeys}
            onFinish={() => void markOnboardingCompleted()}
            onNavigateToSettingsTab={
              onNavigateToSettingsTab
                ? (tab) => void handleJumpToSettingsTab(tab)
                : undefined
            }
          />
        );
    }
  };

  const dismissLabelDesktop =
    launchContext === 'settings' ? 'Back to Settings' : 'Set up in Settings later';
  const dismissLabelMobile =
    launchContext === 'settings' ? 'Back' : 'Set up later';

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={() => void handleDismiss()}
        tier="tier3"
        ariaLabelledBy="onboarding-modal-title"
        disableEscape={isNavigating}
      >
        <OnboardingStepperHeader
          isOpen={isOpen}
          stepIndex={stepIndex}
          currentStep={currentStep}
          isLastStep={isLastStep}
          isNavigating={isNavigating}
          launchContext={launchContext}
          dismissLabelDesktop={dismissLabelDesktop}
          onDismiss={() => void handleDismiss()}
          onSelectStep={(idx) => void handleSelectStep(idx)}
          onMarkCompleted={() => void markOnboardingCompleted()}
          onNavigateToSettingsTab={
            onNavigateToSettingsTab
              ? (tab) => void handleJumpToSettingsTab(tab)
              : undefined
          }
        />

        {/* Scrollable Step Body */}
        <div
          ref={bodyScrollRef}
          className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [overflow-anchor:none] p-4 sm:p-6 space-y-5 min-h-0"
        >
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed bg-gunmetal-canvas/50 border border-gunmetal-border/80 rounded-xl p-3.5">
            {currentStep.subtitle}
          </p>

          <div key={currentStep.id}>{renderStepContent(currentStep.id)}</div>
        </div>

        {/* Sticky Footer */}
        <div className="bg-gunmetal-card border-t border-gunmetal-border px-4 sm:px-6 pt-3.5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 z-20 flex-shrink-0">
          <div className="flex items-center justify-between sm:justify-start gap-3">
            {!isFirstStep && (
              <button
                type="button"
                disabled={isNavigating}
                onClick={() => void goBack()}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 text-xs font-semibold text-slate-200 bg-gunmetal-canvas border border-gunmetal-border hover:bg-gunmetal-border rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>
            )}

            <span className="text-[11px] text-gunmetal-muted">
              All changes auto-save · Editable anytime in Settings
            </span>

            <button
              type="button"
              disabled={isNavigating}
              onClick={() => void handleDismiss()}
              className="sm:hidden min-h-[44px] px-3 py-1.5 text-xs font-semibold text-gunmetal-muted hover:text-slate-100 bg-gunmetal-canvas border border-gunmetal-border rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {dismissLabelMobile}
            </button>
          </div>

          <button
            type="button"
            disabled={isNavigating}
            onClick={() => void goNext()}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg shadow-sm transition-colors bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-slate-100 hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
          >
            <span>
              {isNavigating
                ? 'Saving...'
                : isFirstStep
                ? 'Start Guided Setup'
                : isLastStep
                ? 'Finish & Open Dashboard'
                : 'Continue'}
            </span>
            {!isLastStep && <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </ModalShell>

      <FloatingToast
        toast={bannerFeedback}
        onDismiss={dismissFeedback}
        onPause={pauseFeedbackTimer}
        onResume={resumeFeedbackTimer}
      />
    </>
  );
}