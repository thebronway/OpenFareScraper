import { redirect } from 'next/navigation';
import { getPublicSettings } from '@/db/settings';

export const dynamic = 'force-dynamic';

export default function DashboardPage() {
  const settings = getPublicSettings();
  if (!settings.onboardingCompleted) {
    redirect('/dashboard/onboarding/welcome');
  }

  return null;
}