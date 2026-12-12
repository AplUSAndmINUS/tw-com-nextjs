/**
 * VENDORED from Fluxline-Pro/fluxline-pro-next (develop @ c80d257),
 * src/lib/search/contract/validate.ts. Do not edit here: change it upstream, then
 * re-copy it and bump contractVersion on every publisher together.
 * Contract spec: docs/search/CONTRACT.md in that repo.
 */
/**
 * Validator for the ecosystem search contract (v2).
 *
 * The validator is the authority. The JSON Schema describes the same structure
 * for other tools, but it cannot express the cross-field rules checked here
 * (document site matches file site, id prefix, unique ids).
 *
 * Pure and dependency-free: no Node imports, no environment reads. Callers
 * pass the consuming build's environment in `targetEnvironment`.
 */

import {
  SEARCH_AUDIENCES,
  SEARCH_BODY_MAX,
  SEARCH_CONTENT_HASH_PATTERN,
  SEARCH_CONTRACT_VERSION,
  SEARCH_DATE_PATTERN,
  SEARCH_DATE_TIME_PATTERN,
  SEARCH_DOT_SEGMENT_PATTERN,
  SEARCH_DOCUMENT_OPTIONAL_FIELDS,
  SEARCH_DOCUMENT_REQUIRED_FIELDS,
  SEARCH_ENVIRONMENTS,
  SEARCH_EXCERPT_MAX,
  SEARCH_INDEX_FILE_FIELDS,
  SEARCH_PATH_PATTERN,
  SEARCH_SITES,
  SEARCH_SLUG_PATTERN,
  SEARCH_SOURCE_SYSTEMS,
  SEARCH_TRAILING_SLASH,
  SEARCH_TYPE_PATTERN,
  type SearchEnvironment,
  type SearchIndexFile,
  type SearchSite,
} from './types';

export interface SearchContractError {
  /** Where the problem is, for example `documents[3].contentHash`. */
  path: string;
  message: string;
}

export interface SearchValidationResult {
  valid: boolean;
  errors: SearchContractError[];
}

export interface SearchValidationOptions {
  /**
   * The environment of the build that will consume the file. When it is
   * `prod`, mock documents are rejected even if the file says `dev` or `test`.
   * Required, so no caller can skip the PROD mock guard by omission.
   */
  targetEnvironment: SearchEnvironment;
}

const DOCUMENT_FIELDS = new Set<string>([
  ...SEARCH_DOCUMENT_REQUIRED_FIELDS,
  ...SEARCH_DOCUMENT_OPTIONAL_FIELDS,
]);
const FILE_FIELDS = new Set<string>(SEARCH_INDEX_FILE_FIELDS);
const SOURCE_FIELDS = new Set(['system', 'ref']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRealDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/** Length in Unicode code points, the unit JSON Schema `maxLength` counts. */
function codePointLength(text: string): number {
  return Array.from(text).length;
}

/** `YYYY-MM-DD` or a full ISO 8601 date-time with seconds and a zone, on a real calendar day. */
export function isContractDate(value: unknown, dateTimeOnly = false): boolean {
  if (typeof value !== 'string') return false;
  const match =
    SEARCH_DATE_TIME_PATTERN.exec(value) ??
    (dateTimeOnly ? null : SEARCH_DATE_PATTERN.exec(value));
  if (!match) return false;
  return isRealDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

/** Whether `path` is a valid site-relative path for `site`. */
export function isContractPath(path: unknown, site: SearchSite): boolean {
  if (typeof path !== 'string' || !SEARCH_PATH_PATTERN.test(path)) return false;
  if (SEARCH_DOT_SEGMENT_PATTERN.test(path)) return false;
  const pathname = path.split('#')[0];
  return SEARCH_TRAILING_SLASH[site] === 'always'
    ? pathname.endsWith('/')
    : pathname === '/' || !pathname.endsWith('/');
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function includes<T extends string>(
  list: readonly T[],
  value: unknown
): value is T {
  return (
    typeof value === 'string' && (list as readonly string[]).includes(value)
  );
}

interface DocumentContext {
  fileSite: unknown;
  fileEnvironment: unknown;
  targetEnvironment: SearchEnvironment;
}

/** Validates one document. `at` prefixes every error path. */
export function validateSearchDocument(
  doc: unknown,
  context: DocumentContext,
  at = 'document'
): SearchContractError[] {
  const errors: SearchContractError[] = [];
  const fail = (field: string, message: string) =>
    errors.push({ path: field ? `${at}.${field}` : at, message });

  if (!isRecord(doc)) {
    fail('', 'must be an object');
    return errors;
  }

  for (const key of Object.keys(doc)) {
    if (!DOCUMENT_FIELDS.has(key)) fail(key, 'is not a contract field');
  }
  for (const key of SEARCH_DOCUMENT_REQUIRED_FIELDS) {
    if (!(key in doc)) fail(key, 'is required');
  }

  const { site, type } = doc;
  if ('site' in doc) {
    if (!includes(SEARCH_SITES, site)) {
      fail('site', `must be one of ${SEARCH_SITES.join(', ')}`);
    } else if (
      includes(SEARCH_SITES, context.fileSite) &&
      site !== context.fileSite
    ) {
      fail('site', `must match the file's site "${context.fileSite}"`);
    }
  }
  if (
    'type' in doc &&
    (typeof type !== 'string' || !SEARCH_TYPE_PATTERN.test(type))
  ) {
    fail('type', 'must be lowercase words joined by hyphens');
  }

  if ('id' in doc) {
    const id = doc.id;
    const parts = typeof id === 'string' ? id.split(':') : [];
    if (parts.length !== 3 || !SEARCH_SLUG_PATTERN.test(parts[2])) {
      fail('id', 'must be "site:type:slug" with a lowercase, hyphenated slug');
    } else if (parts[0] !== site || parts[1] !== type) {
      fail('id', `must start with "${String(site)}:${String(type)}:"`);
    }
  }

  if ('title' in doc && !isNonEmptyString(doc.title)) {
    fail('title', 'must be a non-empty string');
  }
  if (
    'path' in doc &&
    includes(SEARCH_SITES, site) &&
    !isContractPath(doc.path, site)
  ) {
    fail(
      'path',
      SEARCH_TRAILING_SLASH[site] === 'always'
        ? 'must be a site-relative path ending in "/" (optionally followed by #anchor)'
        : 'must be a site-relative path not ending in "/" (optionally followed by #anchor)'
    );
  }
  if ('excerpt' in doc) {
    if (typeof doc.excerpt !== 'string') fail('excerpt', 'must be a string');
    else if (codePointLength(doc.excerpt) > SEARCH_EXCERPT_MAX) {
      fail('excerpt', `must be at most ${SEARCH_EXCERPT_MAX} characters`);
    }
  }
  if ('headings' in doc && !isStringArray(doc.headings)) {
    fail('headings', 'must be an array of strings');
  }
  if ('tags' in doc && !isStringArray(doc.tags)) {
    fail('tags', 'must be an array of strings');
  }

  if ('audience' in doc && !includes(SEARCH_AUDIENCES, doc.audience)) {
    fail('audience', `must be one of ${SEARCH_AUDIENCES.join(', ')}`);
  }
  if ('body' in doc) {
    if (typeof doc.body !== 'string') fail('body', 'must be a string');
    else if (codePointLength(doc.body) > SEARCH_BODY_MAX) {
      fail('body', `must be at most ${SEARCH_BODY_MAX} characters`);
    } else if (doc.audience === 'members' && doc.body !== '') {
      fail('body', 'must be empty on a members record');
    }
  }

  if ('category' in doc && !isNonEmptyString(doc.category)) {
    fail('category', 'must be a non-empty string when present');
  }
  for (const field of ['publishedAt', 'updatedAt'] as const) {
    if (field in doc && !isContractDate(doc[field])) {
      fail(
        field,
        'must be YYYY-MM-DD or an ISO 8601 date-time (with seconds and zone) on a real date'
      );
    }
  }

  if ('source' in doc) {
    const source = doc.source;
    if (!isRecord(source)) {
      fail('source', 'must be an object');
    } else {
      for (const key of Object.keys(source)) {
        if (!SOURCE_FIELDS.has(key))
          fail(`source.${key}`, 'is not a contract field');
      }
      if (!includes(SEARCH_SOURCE_SYSTEMS, source.system)) {
        fail(
          'source.system',
          `must be one of ${SEARCH_SOURCE_SYSTEMS.join(', ')}`
        );
      }
      if (!isNonEmptyString(source.ref))
        fail('source.ref', 'must be a non-empty string');
    }
  }

  if (
    'contentHash' in doc &&
    (typeof doc.contentHash !== 'string' ||
      !SEARCH_CONTENT_HASH_PATTERN.test(doc.contentHash))
  ) {
    fail(
      'contentHash',
      'must be a sha256 digest (64 lowercase hex characters)'
    );
  }

  if ('mock' in doc) {
    if (doc.mock !== true) {
      fail('mock', 'must be true when present');
    } else if (
      context.fileEnvironment === 'prod' ||
      context.targetEnvironment === 'prod'
    ) {
      fail('mock', 'mock documents are not allowed in PROD');
    }
  }

  return errors;
}

/** Validates a whole `search-index.json` file. */
export function validateSearchIndexFile(
  file: unknown,
  options: SearchValidationOptions
): SearchValidationResult {
  const errors: SearchContractError[] = [];
  const fail = (path: string, message: string) =>
    errors.push({ path, message });

  if (!isRecord(file)) {
    return {
      valid: false,
      errors: [{ path: '', message: 'must be an object' }],
    };
  }

  for (const key of Object.keys(file)) {
    if (!FILE_FIELDS.has(key)) fail(key, 'is not a contract field');
  }
  for (const key of SEARCH_INDEX_FILE_FIELDS) {
    if (!(key in file)) fail(key, 'is required');
  }

  if (
    'contractVersion' in file &&
    file.contractVersion !== SEARCH_CONTRACT_VERSION
  ) {
    fail('contractVersion', `must be ${SEARCH_CONTRACT_VERSION}`);
  }
  if ('site' in file && !includes(SEARCH_SITES, file.site)) {
    fail('site', `must be one of ${SEARCH_SITES.join(', ')}`);
  }
  if (
    'environment' in file &&
    !includes(SEARCH_ENVIRONMENTS, file.environment)
  ) {
    fail('environment', `must be one of ${SEARCH_ENVIRONMENTS.join(', ')}`);
  }
  if ('generatedAt' in file && !isContractDate(file.generatedAt, true)) {
    fail(
      'generatedAt',
      'must be an ISO 8601 date-time (with seconds and zone) on a real date'
    );
  }

  if ('documents' in file) {
    if (!Array.isArray(file.documents)) {
      fail('documents', 'must be an array');
    } else {
      const seen = new Set<string>();
      file.documents.forEach((doc, i) => {
        const at = `documents[${i}]`;
        errors.push(
          ...validateSearchDocument(
            doc,
            {
              fileSite: file.site,
              fileEnvironment: file.environment,
              targetEnvironment: options.targetEnvironment,
            },
            at
          )
        );
        const id = isRecord(doc) ? doc.id : undefined;
        if (typeof id === 'string') {
          if (seen.has(id)) fail(`${at}.id`, `duplicates id "${id}"`);
          seen.add(id);
        }
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

/** Formats errors one per line, capped at `limit` lines. */
export function formatSearchContractErrors(
  errors: SearchContractError[],
  limit = 20
): string {
  const lines = errors
    .slice(0, limit)
    .map((e) => (e.path ? `${e.path}: ${e.message}` : e.message));
  if (errors.length > limit) lines.push(`…and ${errors.length - limit} more`);
  return lines.join('\n');
}

/**
 * Throws when the file breaks the contract. Use at build time, so a bad index
 * fails the build instead of shipping.
 */
export function assertValidSearchIndexFile(
  file: unknown,
  options: SearchValidationOptions
): asserts file is SearchIndexFile {
  const { valid, errors } = validateSearchIndexFile(file, options);
  if (!valid) {
    throw new Error(
      `search-index.json breaks search contract v${SEARCH_CONTRACT_VERSION}:\n${formatSearchContractErrors(errors)}`
    );
  }
}
