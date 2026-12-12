/**
 * VENDORED from Fluxline-Pro/fluxline-pro-next (develop @ c80d257),
 * src/lib/search/contract/types.ts. Do not edit here: change it upstream, then
 * re-copy it and bump contractVersion on every publisher together.
 * Contract spec: docs/search/CONTRACT.md in that repo.
 */
/**
 * Ecosystem search: document contract, version 2.
 *
 * Every site in the Fluxline ecosystem publishes its searchable content as a
 * `search-index.json` in this shape. fluxline.pro merges those files at build
 * time into one search index.
 *
 * Spec: docs/search/CONTRACT.md
 * Machine-readable schema: ./searchIndex.schema.json
 * Validator: ./validate.ts
 *
 * This module has no runtime dependencies and no Node imports, so client code
 * and sibling sites can import it as-is.
 */

/** The current contract version. Bump on any breaking change. */
export const SEARCH_CONTRACT_VERSION = 2;

/** The sites that publish a search index. */
export const SEARCH_SITES = [
  'fluxline',
  'store',
  'cms',
  'terencewaters',
  'tri',
] as const;
export type SearchSite = (typeof SEARCH_SITES)[number];

/** Build environments. A file carries the environment of the build that wrote it. */
export const SEARCH_ENVIRONMENTS = ['dev', 'test', 'prod'] as const;
export type SearchEnvironment = (typeof SEARCH_ENVIRONMENTS)[number];

/**
 * `public`: the record is searchable in full.
 * `members`: metadata only. The content sits behind sign-in, so `body` is `''`.
 */
export const SEARCH_AUDIENCES = ['public', 'members'] as const;
export type SearchAudience = (typeof SEARCH_AUDIENCES)[number];

/** Where a record's content comes from. */
export const SEARCH_SOURCE_SYSTEMS = [
  'markdown',
  'sanity',
  'catalog',
  'feed',
] as const;
export type SearchSourceSystem = (typeof SEARCH_SOURCE_SYSTEMS)[number];

/**
 * Each site's trailing-slash rule, matching its Next.js `trailingSlash`
 * setting, so a stored path never answers with a redirect.
 * `always`: the path ends in `/` before any anchor.
 * `never`: the path does not end in `/`, except the root path `/`.
 */
export const SEARCH_TRAILING_SLASH: Readonly<
  Record<SearchSite, 'always' | 'never'>
> = {
  fluxline: 'always',
  store: 'never',
  cms: 'always',
  terencewaters: 'always',
  tri: 'always',
};

/** Maximum `excerpt` length, in characters (Unicode code points). */
export const SEARCH_EXCERPT_MAX = 300;

/** Maximum `body` length, in characters (Unicode code points). */
export const SEARCH_BODY_MAX = 2000;

/**
 * Content type: lowercase words joined by single hyphens, for example
 * `blog-post`, `support-article`, `product`, `episode`. Sites may add types
 * without a contract change; the known types are listed in CONTRACT.md.
 */
export const SEARCH_TYPE_PATTERN = /^[a-z]+(?:-[a-z]+)*$/;

/** Slug part of an id: lowercase letters and digits joined by single hyphens. */
export const SEARCH_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** sha256 digest as 64 lowercase hex characters. */
export const SEARCH_CONTENT_HASH_PATTERN = /^[a-f0-9]{64}$/;

/**
 * Site-relative path: one leading `/`, then no whitespace, backslash, control
 * character, `?` or `#`, then an optional `#anchor`. Kept as a string so the
 * JSON Schema can carry the identical pattern.
 */
export const SEARCH_PATH_PATTERN_SOURCE =
  '^/(?!/)[^\\s?#\\\\\\u0000-\\u001f\\u007f]*(?:#[A-Za-z0-9_-]+)?$';
export const SEARCH_PATH_PATTERN = new RegExp(SEARCH_PATH_PATTERN_SOURCE, 'u');

/** A `.` or `..` path segment, literal or percent-encoded. */
export const SEARCH_DOT_SEGMENT_PATTERN_SOURCE =
  '(^|/)(\\.|%2[eE]){1,2}(/|#|$)';
export const SEARCH_DOT_SEGMENT_PATTERN = new RegExp(
  SEARCH_DOT_SEGMENT_PATTERN_SOURCE
);

/** `YYYY-MM-DD`. The validator also checks it is a real calendar date. */
export const SEARCH_DATE_PATTERN_SOURCE = '^(\\d{4})-(\\d{2})-(\\d{2})$';
export const SEARCH_DATE_PATTERN = new RegExp(SEARCH_DATE_PATTERN_SOURCE);

/** ISO 8601 / RFC 3339 date-time with seconds and a zone. */
export const SEARCH_DATE_TIME_PATTERN_SOURCE =
  '^(\\d{4})-(\\d{2})-(\\d{2})T([01]\\d|2[0-3]):([0-5]\\d):([0-5]\\d)(?:\\.\\d{1,9})?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$';
export const SEARCH_DATE_TIME_PATTERN = new RegExp(
  SEARCH_DATE_TIME_PATTERN_SOURCE
);

/** Expected `id` pattern, built from the site list, type and slug patterns. */
export const SEARCH_ID_PATTERN_SOURCE = `^(${SEARCH_SITES.join('|')}):${SEARCH_TYPE_PATTERN.source.slice(1, -1)}:${SEARCH_SLUG_PATTERN.source.slice(1, -1)}$`;

export interface SearchSource {
  /** The system the content was loaded from. */
  system: SearchSourceSystem;
  /**
   * The record's key inside that system: a repo-relative file path for
   * `markdown`, a document id for `sanity`, a SKU or product id for
   * `catalog`, an item guid for `feed`.
   */
  ref: string;
}

export interface SearchDocument {
  /** `${site}:${type}:${slug}`. Stable across builds; usable as a downstream key. */
  id: string;
  site: SearchSite;
  /** Content type; see {@link SEARCH_TYPE_PATTERN}. */
  type: string;
  title: string;
  /**
   * Site-relative path, optionally followed by `#anchor`. The origin is
   * resolved per environment by the consumer and is never stored here.
   * Trailing slashes follow {@link SEARCH_TRAILING_SLASH}.
   */
  path: string;
  /** Short public description, at most {@link SEARCH_EXCERPT_MAX} characters. */
  excerpt: string;
  /** Section heading text from the source, in document order. */
  headings: string[];
  /**
   * Plain text (no Markdown or HTML), at most {@link SEARCH_BODY_MAX}
   * characters. Always `''` when `audience` is `members`.
   */
  body: string;
  tags: string[];
  category?: string;
  /** `YYYY-MM-DD` or a full ISO 8601 date-time. */
  publishedAt?: string;
  /** `YYYY-MM-DD` or a full ISO 8601 date-time. */
  updatedAt?: string;
  audience: SearchAudience;
  source: SearchSource;
  /**
   * sha256 (hex) of the record's full source text, before any capping, with
   * line endings normalised to `\n`. Changes whenever the source changes.
   */
  contentHash: string;
  /** `true` only on fixture data for dev and test. Rejected in PROD. */
  mock?: true;
}

export interface SearchIndexFile {
  contractVersion: typeof SEARCH_CONTRACT_VERSION;
  /** The publishing site. Every document's `site` must match it. */
  site: SearchSite;
  environment: SearchEnvironment;
  /** Full ISO 8601 date-time of the build that wrote the file. */
  generatedAt: string;
  documents: SearchDocument[];
}

/** Required `SearchDocument` fields, in contract order. */
export const SEARCH_DOCUMENT_REQUIRED_FIELDS = [
  'id',
  'site',
  'type',
  'title',
  'path',
  'excerpt',
  'headings',
  'body',
  'tags',
  'audience',
  'source',
  'contentHash',
] as const satisfies readonly (keyof SearchDocument)[];

/** Optional `SearchDocument` fields. */
export const SEARCH_DOCUMENT_OPTIONAL_FIELDS = [
  'category',
  'publishedAt',
  'updatedAt',
  'mock',
] as const satisfies readonly (keyof SearchDocument)[];

/** Required `SearchIndexFile` fields (all of them). */
export const SEARCH_INDEX_FILE_FIELDS = [
  'contractVersion',
  'site',
  'environment',
  'generatedAt',
  'documents',
] as const satisfies readonly (keyof SearchIndexFile)[];
