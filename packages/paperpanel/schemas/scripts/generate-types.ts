// Generates src/generated/types.ts from the JSON Schemas (the schemas are the source of truth).
// Usage: npm run generate -w packages/schemas
// A test (src/generated.test.ts) fails when the committed file is out of date.
import { compile } from 'json-schema-to-typescript';
import { writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { SCHEMA_FILES, EXTRA_TYPE_REFS } from '../src/schema-list.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMAS_DIR = path.resolve(here, '../schemas');
export const OUTPUT_FILE = path.resolve(here, '../src/generated/types.ts');

const BANNER = `/* eslint-disable */
// GENERATED FILE — do not edit. Source of truth: packages/schemas/schemas/*.schema.json
// Regenerate with: npm run generate -w packages/schemas`;

export async function generateTypes(): Promise<string> {
  // One synthetic root that references every schema, so each named type is emitted exactly once.
  const properties: Record<string, { $ref: string }> = {};
  for (const [key, file] of Object.entries(SCHEMA_FILES)) {
    if (key === 'common' || key === 'catalog') continue; // definition-only files, reached via EXTRA_TYPE_REFS
    properties[key] = { $ref: file };
  }
  EXTRA_TYPE_REFS.forEach((ref, i) => {
    properties[`extra${i}`] = { $ref: ref };
  });
  const root = {
    title: 'PaperPanelContractsRoot',
    type: 'object',
    properties,
    additionalProperties: false,
  };
  const ts = await compile(root as never, 'PaperPanelContractsRoot', {
    cwd: SCHEMAS_DIR,
    bannerComment: BANNER,
    declareExternallyReferenced: true,
    additionalProperties: false,
    unreachableDefinitions: false,
    strictIndexSignatures: true,
    format: true,
    style: { singleQuote: true, printWidth: 100 },
  });
  // The synthetic root interface is an artefact of generation; drop it.
  return ts.replace(/export interface PaperPanelContractsRoot \{[\s\S]*?\n\}\n/, '');
}

// Run as a script? Compare real paths as file URLs: a plain `file://${argv[1]}` breaks on paths with
// spaces or Chinese characters, and on macOS /tmp and /var are symlinks to /private/... (Node reports
// the resolved path in import.meta.url, argv keeps the one typed).
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const out = await generateTypes();
  await writeFile(OUTPUT_FILE, out);
  console.log(`wrote ${path.relative(process.cwd(), OUTPUT_FILE)}`);
}
