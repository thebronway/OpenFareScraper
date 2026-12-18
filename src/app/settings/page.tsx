import { redirect } from 'next/navigation';
import { requireServerAuth } from '@/services/auth/serverSession';

export const dynamic = 'force-dynamic';

export default function SettingsIndexPage() {
  requireServerAuth('/settings/general');
  redirect('/settings/general');
}