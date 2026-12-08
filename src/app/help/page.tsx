import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import HelpCenterView from '@/components/help/HelpCenterView';
import { ADMIN_COOKIE_NAME, isAdminSessionValid } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export default function HelpPage() {
  const token = cookies().get(ADMIN_COOKIE_NAME)?.value;
  if (!isAdminSessionValid(token)) {
    redirect('/login?next=/help');
  }

  return <HelpCenterView />;
}