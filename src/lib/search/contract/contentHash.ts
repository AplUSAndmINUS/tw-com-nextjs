/**
 * VENDORED from Fluxline-Pro/fluxline-pro-next (develop @ c80d257),
 * src/lib/search/contract/contentHash.ts. Do not edit here: change it upstream, then
 * re-copy it and bump contractVersion on every publisher together.
 * Contract spec: docs/search/CONTRACT.md in that repo.
 */
import { createHash } from 'node:crypto';

/**
 * `contentHash` for a search document: sha256 (hex) of the record's full
 * source text, before any capping.
 *
 * Line endings are normalised to `\n` first, so a Windows checkout (CRLF) and
 * a Linux CI checkout (LF) of the same file produce the same hash.
 *
 * Node only (build time). Keep it out of anything the browser imports.
 */
export function computeContentHash(sourceText: string): string {
  return createHash('sha256')
    .update(sourceText.replace(/\r\n?/g, '\n'), 'utf8')
    .digest('hex');
}
