import GuideView from '@/components/guide/GuideView';
import { requireServerAuth } from '@/services/auth/serverSession';

export const dynamic = 'force-dynamic';

export default function GuidePage() {
  requireServerAuth('/guide');

  return <GuideView />;
}