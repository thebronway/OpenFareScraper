import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const specModulePath = path.join(repoRoot, 'src', 'utils', 'openapi.ts');
const outputDir = path.join(repoRoot, 'docs');
const outputPath = path.join(outputDir, 'openapi.json');

const source = fs.readFileSync(specModulePath, 'utf8');
const { outputText } = ts.transpileModule(source, {
  fileName: specModulePath,
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
    resolveJsonModule: true,
  },
});

const localRequire = createRequire(specModulePath);
const mod = { exports: {} };
const wrapper = vm.runInThisContext(
  `(function (exports, require, module, __filename, __dirname) { ${outputText}\n})`,
  { filename: specModulePath }
);
wrapper(
  mod.exports,
  localRequire,
  mod,
  specModulePath,
  path.dirname(specModulePath)
);

const { buildOpenApiSpec } = mod.exports;
if (typeof buildOpenApiSpec !== 'function') {
  throw new Error('buildOpenApiSpec export not found in src/utils/openapi.ts');
}

const spec = buildOpenApiSpec();
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(spec, null, 2)}\n`, 'utf8');

console.log(
  `Exported OpenAPI ${spec.openapi} spec (v${spec.info.version}) to ${path.relative(repoRoot, outputPath)}`
);