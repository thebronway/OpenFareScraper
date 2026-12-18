import HelpCenterView from '@/components/help/HelpCenterView';
import { requireServerAuth } from '@/services/auth/serverSession';

export const dynamic = 'force-dynamic';

export default function HelpPage() {
  requireServerAuth('/help');

  return <HelpCenterView />;
}