import type { ApiEndpointDoc, ApiEndpointField, ApiEndpointParameter, HttpMethod } from './types';

interface OpenApiSchemaLike {
  type?: string | string[];
  format?: string;
  enum?: unknown[];
  default?: unknown;
  description?: string;
  $ref?: string;
  items?: OpenApiSchemaLike;
  oneOf?: OpenApiSchemaLike[];
  required?: string[];
  properties?: Record<string, OpenApiSchemaLike>;
}

interface OpenApiParameterLike {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: OpenApiSchemaLike;
}

interface OpenApiOperationLike {
  tags?: string[];
  summary?: string;
  description?: string;
  parameters?: OpenApiParameterLike[];
  requestBody?: {
    content?: {
      'application/json'?: {
        schema?: OpenApiSchemaLike;
      };
    };
  };
  responses?: Record<string, { description?: string }>;
}

export interface OpenApiSpecLike {
  info?: { version?: string };
  paths?: Record<string, Record<string, OpenApiOperationLike>>;
}

const HTTP_METHOD_ORDER: Array<{ key: string; label: HttpMethod }> = [
  { key: 'get', label: 'GET' },
  { key: 'post', label: 'POST' },
  { key: 'patch', label: 'PATCH' },
  { key: 'delete', label: 'DELETE' },
];

function computeFutureIsoDate(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

function extractRefName(ref: string): string {
  const parts = ref.split('/');
  return parts[parts.length - 1] || ref;
}

function formatSchemaType(schema?: OpenApiSchemaLike): string {
  if (!schema) return 'unknown';

  if (schema.$ref) {
    return extractRefName(schema.$ref);
  }

  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    return schema.oneOf.map((branch) => formatSchemaType(branch)).join(' | ');
  }

  if (schema.type === 'array' && schema.items) {
    return `${formatSchemaType(schema.items)}[]`;
  }

  if (Array.isArray(schema.type)) {
    return schema.type.join(' | ');
  }

  if (schema.type === 'string' && schema.format === 'date') {
    return 'YYYY-MM-DD';
  }

  if (
    schema.type === 'integer' &&
    Array.isArray(schema.enum) &&
    schema.enum.length > 0
  ) {
    return schema.enum.map(String).join(' | ');
  }

  return schema.type ?? 'object';
}

function formatDefaultValue(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  return JSON.stringify(value);
}

function buildFieldDescription(schema: OpenApiSchemaLike): string {
  if (schema.description) return schema.description;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum.map((v) => JSON.stringify(v)).join(' | ');
  }
  return '';
}

function buildExampleBody(
  schema: OpenApiSchemaLike,
  futureDate: string
): string | undefined {
  if (!schema.properties) return undefined;

  const example: Record<string, unknown> = {};
  const requiredSet = new Set(schema.required ?? []);

  for (const [name, prop] of Object.entries(schema.properties)) {
    if (name === 'origin') {
      example[name] = 'DCA';
    } else if (name === 'destination') {
      example[name] = 'LAX';
    } else if (name === 'departureDate') {
      example[name] = futureDate;
    } else if (prop.default !== undefined && name !== 'includeRaw') {
      example[name] = prop.default;
    } else if (requiredSet.has(name)) {
      example[name] = prop.format === 'date' ? futureDate : '';
    }
  }

  if (Object.keys(example).length === 0) return undefined;
  return JSON.stringify(example, null, 2);
}

export function specToEndpoints(
  spec: OpenApiSpecLike,
  options?: { futureDate?: string }
): ApiEndpointDoc[] {
  const futureDate = options?.futureDate ?? computeFutureIsoDate(30);
  const endpoints: ApiEndpointDoc[] = [];

  for (const [routePath, pathItem] of Object.entries(spec.paths ?? {})) {
    for (const { key, label } of HTTP_METHOD_ORDER) {
      const op = pathItem?.[key];
      if (!op) continue;

      const tag = op.tags?.[0] ?? 'System';
      const summary = op.summary ?? `${label} ${routePath}`;
      const description = op.description ?? summary;

      const parameters: ApiEndpointParameter[] = (op.parameters ?? [])
        .filter((p) => p.in === 'path' || p.in === 'query')
        .map((p) => ({
          name: p.name,
          in: p.in as 'path' | 'query',
          required: Boolean(p.required),
          type: formatSchemaType(p.schema),
          description: p.description ?? '',
          defaultValue:
            p.schema?.default !== undefined ? String(p.schema.default) : undefined,
          enumValues: Array.isArray(p.schema?.enum)
            ? p.schema.enum.map(String)
            : undefined,
        }));

      const jsonSchema = op.requestBody?.content?.['application/json']?.schema;
      const requiredFields = new Set(jsonSchema?.required ?? []);

      const bodyFields: ApiEndpointField[] | undefined = jsonSchema?.properties
        ? Object.entries(jsonSchema.properties).map(([name, prop]) => ({
            name,
            type: formatSchemaType(prop),
            required: requiredFields.has(name),
            defaultLabel: formatDefaultValue(prop.default),
            description: buildFieldDescription(prop),
          }))
        : undefined;

      const exampleBody = jsonSchema
        ? buildExampleBody(jsonSchema, futureDate)
        : undefined;

      const responseCodes = Object.entries(op.responses ?? {})
        .map(([code, resp]) => ({
          status: Number(code),
          description: resp?.description ?? '',
        }))
        .filter((entry) => Number.isFinite(entry.status))
        .sort((a, b) => a.status - b.status);

      const id = `${key}-${routePath.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

      endpoints.push({
        id,
        tag,
        method: label,
        path: routePath,
        summary,
        description,
        parameters,
        ...(bodyFields ? { bodyFields } : {}),
        ...(exampleBody ? { exampleBody } : {}),
        responseCodes,
      });
    }
  }

  return endpoints;
}