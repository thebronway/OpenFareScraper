import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function DashboardOnboardingIndexPage() {
  redirect('/dashboard/onboarding/welcome');
}