#!/usr/bin/env node
/**
 * Writes public/search-index.json (ecosystem search contract v2) and fails
 * the build if it breaks the contract. Runs before build and dev (see
 * `prebuild` / `predev` in package.json); Next copies public/ into the
 * static export, so the file is served at /search-index.json.
 *
 * Usage: tsx scripts/generate-search-index.ts [outFile]
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import { getAllContent, resolveContentFile } from '../src/lib/content';
import { getEnvironment } from '../src/lib/environment';
import {
  CONTENT_TYPES,
  buildSearchIndex,
  type IndexableContent,
} from '../src/lib/search/buildSearchIndex';
import { assertValidSearchIndexFile } from '../src/lib/search/contract/validate';

async function load(
  type: keyof typeof CONTENT_TYPES
): Promise<IndexableContent[]> {
  const items = await getAllContent(type);
  return items.map((item) => {
    const file = resolveContentFile(type, item.slug);
    if (!file) throw new Error(`No source file found for ${type}/${item.slug}`);
    return {
      item,
      sourceRef: path.relative(process.cwd(), file).split(path.sep).join('/'),
      sourceText: fs.readFileSync(file, 'utf-8'),
    };
  });
}

async function main() {
  // Same .env* resolution as `next build`, so the environment matches the site.
  loadEnvConfig(process.cwd());
  const environment = getEnvironment();
  const index = buildSearchIndex({
    environment,
    generatedAt: new Date(),
    blog: await load('blog'),
    portfolio: await load('portfolio'),
  });
  assertValidSearchIndexFile(index, { targetEnvironment: environment });

  const outFile = path.resolve(
    process.argv[2] ?? path.join('public', 'search-index.json')
  );
  fs.writeFileSync(outFile, `${JSON.stringify(index, null, 2)}\n`);
  console.log(
    `search-index.json: ${index.documents.length} documents (${environment})`
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
