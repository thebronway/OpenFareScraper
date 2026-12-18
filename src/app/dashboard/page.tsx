import { redirect } from 'next/navigation';
import { getPublicSettings } from '@/db/settings';

export const dynamic = 'force-dynamic';

export default function DashboardPage({
  searchParams,
}: {
  searchParams?: { wizard?: string | string[] };
}) {
  const settings = getPublicSettings();
  const rawWizard = Array.isArray(searchParams?.wizard)
    ? searchParams?.wizard[0]
    : searchParams?.wizard;
  if (!settings.onboardingCompleted && !rawWizard) {
    redirect('/dashboard?wizard=welcome');
  }

  return null;
}