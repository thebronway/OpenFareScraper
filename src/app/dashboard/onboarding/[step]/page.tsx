import { redirect } from 'next/navigation';
import { normalizeOnboardingStep } from '@/components/onboarding/types';

export const dynamic = 'force-dynamic';

export default function DashboardOnboardingStepPage({
  params,
}: {
  params: { step: string };
}) {
  const normalized = normalizeOnboardingStep(params.step) ?? 'welcome';
  redirect(`/dashboard?wizard=${normalized}`);
}