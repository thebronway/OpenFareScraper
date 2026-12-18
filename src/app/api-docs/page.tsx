import ApiReferenceViewer from '@/components/apiDocs/ApiReferenceViewer';
import { specToEndpoints } from '@/components/apiDocs/specToEndpoints';
import { requireServerAuth } from '@/services/auth/serverSession';
import { buildOpenApiSpec } from '@/utils/openapi';

export const dynamic = 'force-dynamic';

export default function ApiDocsPage() {
  requireServerAuth('/api-docs');

  const spec = buildOpenApiSpec();
  const endpoints = specToEndpoints(spec);

  return (
    <ApiReferenceViewer
      specVersion={spec.info.version}
      endpoints={endpoints}
    />
  );
}