import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import LoginForm from '@/components/auth/LoginForm';
import { getAuthConfig } from '@/db/authConfig';
import { countPasskeys } from '@/db/passkeys';
import { getServerAdminSession } from '@/services/auth/serverSession';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  if (getServerAdminSession()) {
    redirect('/dashboard');
  }

  const auth = getAuthConfig();
  const hasAdminPassword = Boolean(auth.passwordHash);
  const hasPasskeys = hasAdminPassword && countPasskeys() > 0;

  return (
    <Suspense fallback={null}>
      <LoginForm
        hasAdminPassword={hasAdminPassword}
        hasPasskeys={hasPasskeys}
        defaultUsername={auth.username || 'admin'}
      />
    </Suspense>
  );
}