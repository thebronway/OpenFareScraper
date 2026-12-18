import ApiReferenceViewer from '@/components/apiDocs/ApiReferenceViewer';
import { requireServerAuth } from '@/services/auth/serverSession';
import packageInfo from '../../../package.json';

export const dynamic = 'force-dynamic';

export default function ApiDocsPage() {
  requireServerAuth('/api-docs');

  return <ApiReferenceViewer specVersion={packageInfo.version} />;
}