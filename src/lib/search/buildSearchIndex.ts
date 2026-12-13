/**
 * Builds this site's ecosystem search index (contract v2, site
 * `terencewaters`). fluxline.pro fetches the written file at its own build
 * time, so the file is served from this origin with no CORS headers.
 *
 * The pure functions here take their inputs as arguments; the filesystem
 * read and the file write live in scripts/generate-search-index.ts.
 *
 * Only content a signed-out visitor can already see goes in: blog posts and
 * portfolio items come through `getAllContent` (the script then drops drafts
 * in every environment), and the RCF page copy comes from `src/lib/rcf.ts`,
 * the same constants the page renders.
 * Nothing here is mock data.
 */
import type { ContentItem } from '@/content/types';
import { portfolioCategoryLabel } from '@/app/portfolio/portfolioMeta';
import { RCF_CANONICAL_PARAGRAPH, RCF_CONCEPTS, RCF_PATH } from '@/lib/rcf';
import { computeContentHash } from './contract/contentHash';
import {
  SEARCH_BODY_MAX,
  SEARCH_CONTRACT_VERSION,
  SEARCH_EXCERPT_MAX,
  type SearchDocument,
  type SearchEnvironment,
  type SearchIndexFile,
} from './contract/types';
import {
  extractHeadings,
  markdownToPlainText,
  truncateCodePoints,
} from './plainText';

const SITE = 'terencewaters' as const;

export const RCF_PAGE_HEADINGS = [
  'What the Framework Is',
  'Why I Wrote It',
  'Core Concepts',
  'The Book',
];

/** A content item plus the source file it was read from. */
export interface IndexableContent {
  item: ContentItem;
  /** Repo-relative path of the source file, with `/` separators. */
  sourceRef: string;
  /** The full file text as read from disk (frontmatter included). */
  sourceText: string;
}

/** Content types this site indexes, with their search type and route. */
export const CONTENT_TYPES = {
  blog: { searchType: 'blog-post', route: '/blog' },
  portfolio: { searchType: 'portfolio', route: '/portfolio' },
} as const;

/** `YYYY-MM-DD` from a frontmatter date, or undefined when it is not one. */
export function toContractDate(value: string | undefined): string | undefined {
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value?.trim() ?? '');
  return match?.[1];
}

export function buildContentDocument(
  type: keyof typeof CONTENT_TYPES,
  { item, sourceRef, sourceText }: IndexableContent
): SearchDocument {
  const { searchType, route } = CONTENT_TYPES[type];
  const body = markdownToPlainText(item.content);
  const excerptSource = item.excerpt.trim() ? item.excerpt : body;
  const category = item.category?.trim()
    ? type === 'portfolio'
      ? portfolioCategoryLabel(item.category)
      : item.category.trim()
    : undefined;
  const publishedAt = toContractDate(item.publishedDate ?? item.date);

  return {
    id: `${SITE}:${searchType}:${item.slug}`,
    site: SITE,
    type: searchType,
    title: item.title,
    path: `${route}/${item.slug}/`,
    excerpt: truncateCodePoints(
      markdownToPlainText(excerptSource),
      SEARCH_EXCERPT_MAX
    ),
    headings: extractHeadings(item.content),
    body: truncateCodePoints(body, SEARCH_BODY_MAX),
    tags: item.tags,
    ...(category ? { category } : {}),
    ...(publishedAt ? { publishedAt } : {}),
    audience: 'public',
    source: { system: 'markdown', ref: sourceRef },
    contentHash: computeContentHash(sourceText),
  };
}

/**
 * The /resonance-core-framework page. Its copy lives in `src/lib/rcf.ts`
 * (shared with the home page), so that file is the source.
 */
export function buildRcfPageDocument(): SearchDocument {
  const concepts = RCF_CONCEPTS.map((c) => `${c.name}. ${c.summary}`);
  const sourceText = [RCF_CANONICAL_PARAGRAPH, ...concepts].join('\n');
  return {
    id: `${SITE}:page:resonance-core-framework`,
    site: SITE,
    type: 'page',
    title: 'The Resonance Core Framework™',
    path: `${RCF_PATH}/`,
    excerpt: truncateCodePoints(RCF_CANONICAL_PARAGRAPH, SEARCH_EXCERPT_MAX),
    // Section titles on the page; a test checks they still appear in page.tsx.
    headings: RCF_PAGE_HEADINGS,
    body: truncateCodePoints(sourceText.replace(/\n/g, ' '), SEARCH_BODY_MAX),
    tags: RCF_CONCEPTS.map((c) => c.name),
    audience: 'public',
    source: { system: 'markdown', ref: 'src/lib/rcf.ts' },
    contentHash: computeContentHash(sourceText),
  };
}

export interface BuildSearchIndexInput {
  environment: SearchEnvironment;
  generatedAt: Date;
  blog: IndexableContent[];
  portfolio: IndexableContent[];
}

export function buildSearchIndex(
  input: BuildSearchIndexInput
): SearchIndexFile {
  // getAllContent keeps drafts on DEV/TEST so they can be reviewed, but the
  // index must only list what signed-out visitors can reach.
  const published = (list: IndexableContent[]) =>
    list.filter(({ item }) => !item.draft);
  const documents: SearchDocument[] = [
    buildRcfPageDocument(),
    ...published(input.blog).map((c) => buildContentDocument('blog', c)),
    ...published(input.portfolio).map((c) =>
      buildContentDocument('portfolio', c)
    ),
  ];
  return {
    contractVersion: SEARCH_CONTRACT_VERSION,
    site: SITE,
    environment: input.environment,
    // Whole seconds, as the contract's date-time pattern requires.
    generatedAt: input.generatedAt.toISOString().replace(/\.\d+Z$/, 'Z'),
    documents,
  };
}
