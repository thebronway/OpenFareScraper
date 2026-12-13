import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOpenApiSpec } from '../src/utils/openapi';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const outputDir = path.join(repoRoot, 'docs');
const outputPath = path.join(outputDir, 'openapi.json');

const spec = buildOpenApiSpec();
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(spec, null, 2)}\n`, 'utf8');

console.log(
  `Exported OpenAPI ${spec.openapi} spec (v${spec.info.version}) to ${path.relative(repoRoot, outputPath)}`
);