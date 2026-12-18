import { redirect } from 'next/navigation';
import { getServerAdminSession } from '@/services/auth/serverSession';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  if (getServerAdminSession()) {
    redirect('/dashboard');
  }
  redirect('/login');
}