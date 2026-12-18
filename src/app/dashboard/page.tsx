import { redirect } from 'next/navigation';
import { settingsDb } from '@/db/settings';

export const dynamic = 'force-dynamic';

export default function DashboardPage({
  searchParams,
}: {
  searchParams?: { wizard?: string | string[] };
}) {
  const settings = settingsDb.getPublic();
  const rawWizard = Array.isArray(searchParams?.wizard)
    ? searchParams?.wizard[0]
    : searchParams?.wizard;
  if (!settings.onboardingCompleted && !rawWizard) {
    redirect('/dashboard?wizard=welcome');
  }

  return null;
}