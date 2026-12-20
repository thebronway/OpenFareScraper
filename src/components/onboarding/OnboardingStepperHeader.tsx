'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ExternalLink, SlidersHorizontal, X } from 'lucide-react';
import type { SettingsTabId } from '@/components/settings/settingsTabs';
import { ONBOARDING_STEPS, type OnboardingStepDefinition } from './types';

interface OnboardingStepperHeaderProps {
  isOpen: boolean;
  stepIndex: number;
  currentStep: OnboardingStepDefinition;
  isLastStep: boolean;
  isNavigating: boolean;
  launchContext: 'dashboard' | 'settings';
  dismissLabelDesktop: string;
  onDismiss: () => void;
  onSelectStep: (index: number) => void;
  onMarkCompleted: () => void;
  onNavigateToSettingsTab?: (tab: SettingsTabId) => void;
}

export default function OnboardingStepperHeader({
  isOpen,
  stepIndex,
  currentStep,
  isLastStep,
  isNavigating,
  launchContext,
  dismissLabelDesktop,
  onDismiss,
  onSelectStep,
  onMarkCompleted,
  onNavigateToSettingsTab,
}: OnboardingStepperHeaderProps) {
  const stepButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;
    const activeBtn = stepButtonRefs.current[stepIndex];
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [stepIndex, isOpen]);

  return (
    <div className="bg-gunmetal-nav/90 border-b border-gunmetal-border px-4 sm:px-6 pt-3.5 pb-3 space-y-3 flex-shrink-0">
      <div className="flex items-start justify-between gap-2 sm:gap-3 min-w-0">
        <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
          <Image
            src="/OpenFareScraper-icon-sm.png"
            alt="OpenFareScraper"
            width={36}
            height={36}
            className="h-9 w-auto object-contain flex-shrink-0"
          />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-950/60 border border-sky-800/60 text-sky-300">
                Step {currentStep.stepNumber} of {ONBOARDING_STEPS.length}
              </span>
              {currentStep.settingsTab && currentStep.settingsTabLabel && (
                onNavigateToSettingsTab ? (
                  <button
                    type="button"
                    onClick={() => onNavigateToSettingsTab(currentStep.settingsTab!)}
                    className="text-[11px] text-gunmetal-muted hover:text-sky-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>{currentStep.settingsTabLabel}</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                ) : (
                  <Link
                    href={`/settings/${currentStep.settingsTab}`}
                    onClick={onMarkCompleted}
                    className="text-[11px] text-gunmetal-muted hover:text-sky-300 inline-flex items-center gap-1 transition-colors"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>{currentStep.settingsTabLabel}</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </Link>
                )
              )}
            </div>
            <h2
              id="onboarding-modal-title"
              className="text-base sm:text-lg font-bold text-slate-100 truncate mt-0.5"
            >
              {currentStep.title}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {!isLastStep && (
            <button
              type="button"
              disabled={isNavigating}
              onClick={onDismiss}
              className="hidden sm:inline-flex items-center justify-center min-h-[36px] px-3.5 py-1.5 rounded-lg bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-gunmetal-muted hover:text-slate-100 leading-none transition-colors cursor-pointer"
            >
              {dismissLabelDesktop}
            </button>
          )}
          <button
            type="button"
            disabled={isNavigating}
            onClick={onDismiss}
            aria-label={
              launchContext === 'settings'
                ? 'Close setup wizard and return to Settings'
                : 'Close setup wizard and configure in Settings later'
            }
            title={
              launchContext === 'settings'
                ? 'Back to Settings'
                : 'Close setup wizard (configure in Settings later)'
            }
            className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-border/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Progress Bar & Clickable Step Pills */}
      <div className="space-y-2">
        <div className="relative w-full h-1.5 rounded-full bg-gunmetal-canvas overflow-hidden">
          <div
            className="absolute inset-y-0 left-0 bg-sky-500 transition-all duration-300 w-[var(--bar-fallback)] lg:w-[var(--bar-grid)]"
            style={
              {
                '--bar-fallback': `${((stepIndex + 1) / ONBOARDING_STEPS.length) * 100}%`,
                '--bar-grid': `calc(((100% - ${(ONBOARDING_STEPS.length - 1) * 0.375}rem) / ${ONBOARDING_STEPS.length}) * ${stepIndex + 1} + ${stepIndex * 0.375}rem)`,
              } as CSSProperties
            }
          />
        </div>

        <div className="flex flex-nowrap overflow-x-auto lg:grid lg:grid-cols-7 lg:overflow-visible gap-1.5 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {ONBOARDING_STEPS.map((s, idx) => {
            const isActive = idx === stepIndex;
            const isVisited = idx < stepIndex;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  stepButtonRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => onSelectStep(idx)}
                className={`flex-shrink-0 lg:flex-shrink min-h-[44px] sm:min-h-[34px] lg:min-h-0 px-3 lg:px-2 py-1.5 rounded-md text-xs sm:text-[11px] font-semibold border transition-colors cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap lg:min-w-0 ${
                  isActive
                    ? 'bg-gunmetal-border border-sky-500/80 border-b-2 border-b-sky-400 text-slate-100 shadow-sm'
                    : isVisited
                    ? 'bg-gunmetal-canvas/80 border-gunmetal-border text-slate-300 hover:text-white'
                    : 'bg-gunmetal-canvas/40 border-gunmetal-border/60 text-gunmetal-muted hover:text-slate-200'
                }`}
              >
                <span className="font-mono text-[10px] opacity-80 flex-shrink-0">
                  {s.stepNumber}.
                </span>
                <span className="truncate">{s.shortTitle}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}