import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import GuideView from '@/components/guide/GuideView';
import { ADMIN_COOKIE_NAME, isAdminSessionValid } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export default function GuidePage() {
  const token = cookies().get(ADMIN_COOKIE_NAME)?.value;
  if (!isAdminSessionValid(token)) {
    redirect('/login?next=/guide');
  }

  return <GuideView />;
}