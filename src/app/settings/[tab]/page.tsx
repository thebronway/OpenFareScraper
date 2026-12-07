import { redirect } from 'next/navigation';
import { normalizeSettingsTab } from '@/components/settings/settingsTabs';

export const dynamic = 'force-dynamic';

export default function SettingsTabPage({
  params,
}: {
  params: { tab: string };
}) {
  const normalizedTab = normalizeSettingsTab(params.tab);
  if (!normalizedTab) {
    redirect('/settings/general');
  }

  return null;
}