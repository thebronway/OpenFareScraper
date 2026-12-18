import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_COOKIE_NAME, getAdminSessionFromToken } from '@/utils/auth';
import { sanitizeRedirectPath } from '@/utils/redirect';

export interface ServerAdminSession {
  id: number;
  username: string;
}

export function getServerAdminSession(): ServerAdminSession | null {
  const token = cookies().get(ADMIN_COOKIE_NAME)?.value;
  return getAdminSessionFromToken(token);
}

export function requireServerAuth(nextPath = '/dashboard'): ServerAdminSession {
  const session = getServerAdminSession();
  if (!session) {
    const safeNext = sanitizeRedirectPath(nextPath, '/dashboard');
    redirect(`/login?next=${encodeURIComponent(safeNext)}`);
  }
  return session;
}