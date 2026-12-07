import { redirect } from 'next/navigation';
import { normalizeOnboardingStep } from '@/components/onboarding/types';

export const dynamic = 'force-dynamic';

export default function DashboardOnboardingStepPage({
  params,
}: {
  params: { step: string };
}) {
  const normalized = normalizeOnboardingStep(params.step);
  if (!normalized) {
    redirect('/dashboard/onboarding/welcome');
  }

  return null;
}