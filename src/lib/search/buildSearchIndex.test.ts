import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ContentItem } from '@/content/types';
import {
  buildContentDocument,
  buildRcfPageDocument,
  buildSearchIndex,
  RCF_PAGE_HEADINGS,
  toContractDate,
  type IndexableContent,
} from './buildSearchIndex';
import { computeContentHash } from './contract/contentHash';
import { assertValidSearchIndexFile } from './contract/validate';
import {
  extractHeadings,
  markdownToPlainText,
  truncateCodePoints,
} from './plainText';

function content(
  overrides: Partial<ContentItem> = {},
  text = ''
): IndexableContent {
  const item: ContentItem = {
    slug: 'sample-post',
    title: 'Sample Post',
    date: '2026-01-15',
    publishedDate: '2026-01-15',
    excerpt: 'A short **public** description.',
    tags: ['One', 'Two'],
    content:
      '# Sample Post\n\nHello [world](https://x.test).\n\n## Second\n\nMore.',
    category: 'Fitness',
    ...overrides,
  };
  return {
    item,
    sourceRef: 'public/blog/sample-post/markdown/post.md',
    sourceText: text || `---\ntitle: x\n---\n${item.content}`,
  };
}

describe('plain text', () => {
  it('strips markdown, html, code fences and mdx imports', () => {
    const md = [
      "import X from 'x'",
      '# Title',
      '> quote **bold** and _it_',
      '- item [link](u) ![img](i.png)',
      '```js',
      '# not a heading',
      '```',
      '<div>raw</div> tail',
    ].join('\n');
    expect(markdownToPlainText(md)).toBe(
      'Title quote bold and it item link img raw tail'
    );
  });

  it('extracts headings in order and skips fenced code', () => {
    expect(
      extractHeadings('# A\ntext\n```\n# no\n```\n## B *x* ##\r\n### C')
    ).toEqual(['A', 'B x', 'C']);
  });

  it('truncates by code point without splitting a pair', () => {
    expect(truncateCodePoints('a😀b😀c', 3)).toBe('a😀b');
    expect(truncateCodePoints('short', 10)).toBe('short');
  });
});

describe('toContractDate', () => {
  it('keeps YYYY-MM-DD and drops anything else', () => {
    expect(toContractDate('2026-02-05')).toBe('2026-02-05');
    expect(toContractDate('2026-02-05T10:00:00Z')).toBe('2026-02-05');
    expect(toContractDate('Thu Feb 05 2026')).toBeUndefined();
    expect(toContractDate('')).toBeUndefined();
    expect(toContractDate(undefined)).toBeUndefined();
  });
});

describe('buildContentDocument', () => {
  it('maps a blog post with a trailing-slash path and public audience', () => {
    const doc = buildContentDocument('blog', content());
    expect(doc).toMatchObject({
      id: 'terencewaters:blog-post:sample-post',
      site: 'terencewaters',
      type: 'blog-post',
      title: 'Sample Post',
      path: '/blog/sample-post/',
      excerpt: 'A short public description.',
      headings: ['Sample Post', 'Second'],
      tags: ['One', 'Two'],
      category: 'Fitness',
      publishedAt: '2026-01-15',
      audience: 'public',
      source: {
        system: 'markdown',
        ref: 'public/blog/sample-post/markdown/post.md',
      },
    });
    expect(doc.body).toBe('Sample Post Hello world. Second More.');
    expect('mock' in doc).toBe(false);
  });

  it('hashes the full source text, not the capped body, with LF line endings', () => {
    const long = 'word '.repeat(1000);
    const a = buildContentDocument(
      'blog',
      content({ content: long }, 'a\r\nb')
    );
    expect(a.body.length).toBeLessThanOrEqual(2000);
    expect(a.contentHash).toBe(computeContentHash('a\nb'));
  });

  it('caps excerpt at 300 and falls back to the body when empty', () => {
    const doc = buildContentDocument(
      'blog',
      content({ excerpt: 'x'.repeat(500) })
    );
    expect(Array.from(doc.excerpt).length).toBe(300);
    const fallback = buildContentDocument('blog', content({ excerpt: '' }));
    expect(fallback.excerpt).toContain('Hello world.');
  });

  it('labels portfolio categories as the site shows them', () => {
    const doc = buildContentDocument(
      'portfolio',
      content({ category: 'business-intelligence' })
    );
    expect(doc.type).toBe('portfolio');
    expect(doc.path).toBe('/portfolio/sample-post/');
    expect(doc.category).toBe('Data & BI');
  });

  it('omits category and date when the source has none', () => {
    const doc = buildContentDocument(
      'blog',
      content({ category: undefined, date: '', publishedDate: undefined })
    );
    expect('category' in doc).toBe(false);
    expect('publishedAt' in doc).toBe(false);
  });
});

describe('buildSearchIndex', () => {
  const generatedAt = new Date('2026-12-12T10:20:30.456Z');

  it('writes a contract v2 file that validates, with the RCF page', () => {
    const index = buildSearchIndex({
      environment: 'prod',
      generatedAt,
      blog: [content()],
      portfolio: [content({ slug: 'proj' })],
    });
    expect(index).toMatchObject({
      contractVersion: 2,
      site: 'terencewaters',
      environment: 'prod',
      generatedAt: '2026-12-12T10:20:30Z',
    });
    expect(index.documents.map((d) => d.id)).toEqual([
      'terencewaters:page:resonance-core-framework',
      'terencewaters:blog-post:sample-post',
      'terencewaters:portfolio:proj',
    ]);
    expect(() =>
      assertValidSearchIndexFile(index, { targetEnvironment: 'prod' })
    ).not.toThrow();
  });

  it('fails validation for a bad slug so a bad index fails the build', () => {
    const index = buildSearchIndex({
      environment: 'dev',
      generatedAt,
      blog: [content({ slug: 'Bad Slug' })],
      portfolio: [],
    });
    expect(() =>
      assertValidSearchIndexFile(index, { targetEnvironment: 'dev' })
    ).toThrow(/search contract v2/);
  });

  it('leaves drafts out in every environment', () => {
    const index = buildSearchIndex({
      environment: 'dev',
      generatedAt,
      blog: [content({ slug: 'wip', draft: true }), content()],
      portfolio: [content({ slug: 'wip-2', draft: true })],
    });
    expect(index.documents.map((d) => d.id)).toEqual([
      'terencewaters:page:resonance-core-framework',
      'terencewaters:blog-post:sample-post',
    ]);
  });

  it('never emits mock records', () => {
    const index = buildSearchIndex({
      environment: 'prod',
      generatedAt,
      blog: [content()],
      portfolio: [],
    });
    expect(index.documents.some((d) => 'mock' in d)).toBe(false);
  });
});

describe('buildRcfPageDocument', () => {
  it('is a public page under /resonance-core-framework/', () => {
    const doc = buildRcfPageDocument();
    expect(doc).toMatchObject({
      type: 'page',
      path: '/resonance-core-framework/',
      audience: 'public',
    });
    expect(doc.body.length).toBeGreaterThan(0);
    expect(doc.body.length).toBeLessThanOrEqual(2000);
  });
});

describe('RCF page headings', () => {
  it('still appear as section titles in the page', () => {
    const page = fs.readFileSync(
      path.join(process.cwd(), 'src/app/resonance-core-framework/page.tsx'),
      'utf-8'
    );
    for (const heading of RCF_PAGE_HEADINGS) {
      expect(page).toContain(`title='${heading}'`);
    }
  });
});
