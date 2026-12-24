import { ContentItem, FAQItem } from '@/content/types';
import { SOCIAL_URLS } from '@/lib/socials';
import {
  RCF_CONCEPTS,
  RCF_AUDIOBOOK_DATE,
  RCF_KINDLE_HREF,
  RCF_PREORDERS_OPEN,
  RCF_PREORDER_HREF,
  RCF_PRICES,
  RCF_HARDCOVER_BN_HREF,
  RCF_PRINT_HREF,
  RCF_AUDIOBOOK_AMAZON_HREF,
  RCF_AUDIOBOOK_GOOGLE_PLAY_HREF,
  RCF_EBOOK_APPLE_HREF,
  RCF_EBOOK_NOOK_HREF,
  RCF_EBOOK_KOBO_HREF,
  RCF_BW_SOFTCOVER_AMAZON_HREF,
  RCF_BW_SOFTCOVER_INGRAM_HREF,
  RCF_HARDCOVER_HREF,
  rcfConceptHref,
} from '@/lib/rcf';

const SITE_URL = 'https://terencewaters.com';

export const PERSON_NAME = 'Terence Waters';
export const PERSON_ROLES = [
  'Creator',
  'Consultant',
  'Founder',
  'Author',
  'Technologist',
];
export const PERSON_EXPERTISE = [
  'Identity-aligned strategy',
  'Full-stack web development',
  'IT architecture and systems design',
  'Personal transformation coaching',
  'Thought leadership and long-form writing',
];

export const AI_BIOGRAPHY = {
  shortSummary:
    'Terence Waters is a creator, consultant, and founder who helps people and organizations align technology, identity, and strategy.',
  longSummary:
    'Terence Waters is a multidisciplinary founder, author, and technologist known for bridging technical precision with human-centered design. He is the author of The Resonance Core Framework™ and host of The Resonant Identity podcast, and through TerenceWaters.com and Fluxline.pro he publishes practical thought leadership on resonance, authenticity, and identity-aligned growth for creators, consultants, and mission-driven teams.',
  expertise: PERSON_EXPERTISE,
};

const PERSON_SAME_AS = [
  'https://www.fluxline.pro',
  'https://theresonantidentity.com',
  SOCIAL_URLS.youtube,
  SOCIAL_URLS.github,
  SOCIAL_URLS.linkedin,
];

/** Person schema fields for the RCF author entity (TW-4.1). */
const PERSON_JOB_TITLE = 'Author, Founder, Systems Architect, Identity Coach';
const PERSON_DESCRIPTION =
  'Terence Waters is the author of The Resonance Core Framework™ and founder of Fluxline Resonance Group. He hosts The Resonant Identity podcast and works at the intersection of identity psychology, systems design, and somatic transformation.';
const PERSON_KNOWS_ABOUT = [
  'The Resonance Core Framework™',
  'identity alignment',
  'Behavioral Gravity',
  'Identity Coherence',
  'Window of Choice',
  'The DRIVE Model',
  'Judgment Loop',
  'Data Loop',
  'The Decision Integrity Index (The DII)',
  'decision-making frameworks',
  'somatic discipline',
  'identity coaching',
  'personal transformation',
  'systems architecture',
  'IT architecture and systems design',
  'full-stack web development',
  'brand identity',
  'human-centered systems design',
];

/**
 * Site-wide search phrases: the root layout's `metadata.keywords` and the
 * WebSite schema's `keywords`. Every phrase is something the site already
 * says; page-level metadata adds its own focused list on top.
 */
export const SITE_KEYWORDS = [
  'Terence Waters',
  'Terence Waters author',
  'The Resonance Core Framework',
  'Resonance Core Framework book',
  'Fluxline Resonance Group',
  'The Resonant Identity podcast',
  'identity alignment',
  'identity system',
  'identity coach',
  'systems architect',
  'decision-making framework',
  'decision integrity',
  'Behavioral Gravity',
  'Identity Coherence',
  'The DRIVE Model',
  'The Decision Integrity Index',
  'personal transformation',
  'personal growth',
  'human-centered systems design',
];

const WORKS_FOR = {
  '@type': 'Organization',
  '@id': 'https://www.fluxline.pro/#organization',
  name: 'Fluxline Resonance Group, LLC',
  url: 'https://www.fluxline.pro',
};

export function getPersonSchema(mainEntityOfPage: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    '@id': `${SITE_URL}/#person`,
    name: PERSON_NAME,
    url: SITE_URL,
    mainEntityOfPage,
    jobTitle: PERSON_JOB_TITLE,
    description: PERSON_DESCRIPTION,
    disambiguatingDescription: AI_BIOGRAPHY.longSummary,
    knowsAbout: PERSON_KNOWS_ABOUT,
    sameAs: PERSON_SAME_AS,
    worksFor: WORKS_FOR,
  };
}

export function getBlogStructuredSummary(post: ContentItem): string {
  return post.structuredSummary?.trim() || post.seoDescription || post.excerpt;
}

export function getBlogKeyInsights(post: ContentItem): string[] {
  if (post.keyInsights && post.keyInsights.length > 0) {
    return post.keyInsights;
  }

  const derivedFromTags = post.tags
    .slice(0, 3)
    .map((tag) => `Connects ${tag} to practical identity-aligned growth.`);

  if (derivedFromTags.length > 0) {
    return derivedFromTags;
  }

  return [
    'Bridges personal identity and practical execution.',
    'Translates complex ideas into human-centered guidance.',
    'Offers actionable reflection for creators and consultants.',
  ];
}

export function getBlogFaqItems(post: ContentItem): FAQItem[] {
  if (post.faq && post.faq.length > 0) {
    return post.faq;
  }

  return [
    {
      question: `What is the core idea of "${post.title}"?`,
      answer: getBlogStructuredSummary(post),
    },
    {
      question: 'Who is this post for?',
      answer:
        'This post is written for creators, consultants, and growth-minded professionals seeking identity-aligned, practical insight.',
    },
  ];
}

export function getAuthorSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    '@id': `${SITE_URL}/#person`,
    name: PERSON_NAME,
    url: SITE_URL,
    jobTitle: PERSON_JOB_TITLE,
    knowsAbout: PERSON_KNOWS_ABOUT,
    sameAs: PERSON_SAME_AS,
    worksFor: WORKS_FOR,
  };
}

export function getBlogPostingSchema(post: ContentItem, slug: string) {
  const datePublished = post.publishedDate ?? post.date;
  const dateModified =
    post.date && post.publishedDate && post.date !== post.publishedDate
      ? post.date
      : undefined;

  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: getBlogStructuredSummary(post),
    url: `${SITE_URL}/blog/${slug}`,
    mainEntityOfPage: `${SITE_URL}/blog/${slug}`,
    datePublished,
    dateModified,
    image: post.imageUrl ? `${SITE_URL}${post.imageUrl}` : undefined,
    keywords: post.seoKeywords?.length ? post.seoKeywords : post.tags,
    author: getAuthorSchema(),
    publisher: {
      '@type': 'Person',
      name: PERSON_NAME,
      url: SITE_URL,
    },
  };
}

/**
 * Organization schema for Fluxline Resonance Group
 * Used in root layout to establish organizational context
 */
export function getOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': 'https://www.fluxline.pro/#organization',
    name: 'Fluxline Resonance Group, LLC',
    legalName: 'Fluxline Resonance Group, LLC',
    alternateName: 'Fluxline Resonance Group',
    url: 'https://www.fluxline.pro',
    logo: 'https://www.fluxline.pro/images/FluxlineLogo.png',
    founder: {
      '@type': 'Person',
      '@id': 'https://terencewaters.com/#person',
      name: PERSON_NAME,
      url: SITE_URL,
    },
    sameAs: ['https://www.fluxline.pro', 'https://github.com/Fluxline-Pro'],
  };
}

/**
 * WebSite schema for root layout
 * Establishes site identity and search capabilities
 */
export function getWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: SITE_URL,
    name: 'Terence Waters',
    description:
      'Personal website of Terence Waters — author, technologist, and creative thinker exploring identity, resonance, and human-centered systems.',
    keywords: SITE_KEYWORDS,
    publisher: {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: PERSON_NAME,
    },
    inLanguage: 'en-US',
  };
}

/**
 * AboutPage schema for /about
 */
export function getAboutPageSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    '@id': `${SITE_URL}/about#aboutpage`,
    url: `${SITE_URL}/about`,
    name: 'About Terence Waters',
    description: AI_BIOGRAPHY.longSummary,
    mainEntity: {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: PERSON_NAME,
    },
    publisher: {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: PERSON_NAME,
    },
  };
}

/**
 * AboutPage schema for /about-me — the short, hook-first version other sites
 * in the ecosystem link to. Mirrors getAboutPageSchema's shape with its own
 * @id/url/name so the two pages resolve as distinct AboutPage entities.
 */
export function getAboutHookPageSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    '@id': `${SITE_URL}/about-me#aboutpage`,
    url: `${SITE_URL}/about-me`,
    name: 'About Terence Waters — The Short Version',
    description: AI_BIOGRAPHY.shortSummary,
    mainEntity: {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: PERSON_NAME,
    },
    publisher: {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: PERSON_NAME,
    },
  };
}

/**
 * /contact/: a ContactPage about the site-wide Person (referenced by @id, not
 * repeated). The email is the one already linked on the page.
 */
export function getContactPageSchema(name: string, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    '@id': `${SITE_URL}/contact/#contactpage`,
    url: `${SITE_URL}/contact/`,
    name,
    description,
    mainEntity: {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: PERSON_NAME,
      email: SOCIAL_URLS.email.replace(/^mailto:/, ''),
    },
  };
}

export function getFaqSchema(post: ContentItem) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: getBlogFaqItems(post).map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

/**
 * Portfolio CreativeWork schema
 */
export function getPortfolioSchema(portfolio: ContentItem, slug: string) {
  const datePublished = portfolio.publishedDate ?? portfolio.date;

  return {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    '@id': `${SITE_URL}/portfolio/${slug}#creativework`,
    name: portfolio.title,
    description: portfolio.excerpt,
    url: `${SITE_URL}/portfolio/${slug}`,
    datePublished,
    image: portfolio.imageUrl ? `${SITE_URL}${portfolio.imageUrl}` : undefined,
    keywords: portfolio.seoKeywords?.length
      ? portfolio.seoKeywords
      : portfolio.tags,
    creator: getAuthorSchema(),
    isPartOf: {
      '@type': 'CollectionPage',
      '@id': `${SITE_URL}/portfolio#collection`,
      url: `${SITE_URL}/portfolio`,
      name: 'Portfolio',
    },
  };
}

/**
 * One purchasable edition of the RCF book (Volume 1). "InStock" now that Volume 1 is out, except an edition whose start date is still
 * in the future, which stays "PreOrder" (checked at build time; this is a
 * static export).
 */
function rcfEdition(
  bookFormat: string,
  name: string,
  url: string,
  price: string,
  availabilityStarts?: string,
  sameAs?: string[]
) {
  const notYetAvailable =
    availabilityStarts !== undefined &&
    new Date(availabilityStarts) > new Date();
  return {
    '@type': 'Book',
    name: `The Resonance Core Framework™ (${name})`,
    bookFormat,
    ...(sameAs ? { sameAs } : {}),
    offers: {
      '@type': 'Offer',
      url,
      price,
      priceCurrency: 'USD',
      availability: notYetAvailable
        ? 'https://schema.org/PreOrder'
        : 'https://schema.org/InStock',
      ...(availabilityStarts ? { availabilityStarts } : {}),
    },
  };
}

/**
 * Book schema for the pre-publication RCF book (TW-4.2). Page-specific — the
 * Person entity it points at is declared site-wide, so this references it by
 * @id rather than repeating it.
 */
export function getRcfBookSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Book',
    '@id': `${SITE_URL}/resonance-core-framework#book`,
    name: 'The Resonance Core Framework™',
    url: `${SITE_URL}/resonance-core-framework`,
    author: {
      '@type': 'Person',
      '@id': `${SITE_URL}/#person`,
      name: PERSON_NAME,
      url: SITE_URL,
    },
    publisher: {
      '@type': 'Organization',
      '@id': 'https://www.fluxline.pro/#organization',
      name: 'Fluxline Resonance Group, LLC',
      url: 'https://www.fluxline.pro',
    },
    description: `A 31-chapter book and identity system exploring Behavioral Gravity, Identity Coherence, the Window of Choice, and The Decision Integrity Index (The DII): a structured approach to alignment between who you are and how you live. Volume 1 is out now${RCF_PREORDERS_OPEN ? ' on the Fluxline Store' : ''} (released December 21, 2026).`,
    genre: 'Self-improvement, Identity Psychology, Personal Development',
    keywords: [
      'Resonance Core Framework',
      'identity system',
      'identity alignment',
      'Behavioral Gravity',
      'Identity Coherence',
      'Window of Choice',
      'The DRIVE Model',
      'Judgment Loop',
      'Data Loop',
      'The Decision Integrity Index',
      'Decision Alignment Score',
      'decision-making framework',
    ],
    inLanguage: 'en',
    datePublished: '2026-12-21',
    workExample: [
      rcfEdition(
        'https://schema.org/EBook',
        'eBook',
        RCF_PREORDER_HREF,
        RCF_PRICES.ebook,
        undefined,
        [RCF_EBOOK_APPLE_HREF, RCF_EBOOK_NOOK_HREF, RCF_EBOOK_KOBO_HREF]
      ),
      rcfEdition(
        'https://schema.org/EBook',
        'Kindle',
        RCF_KINDLE_HREF,
        RCF_PRICES.kindle
      ),
      rcfEdition(
        'https://schema.org/Paperback',
        'Black-and-white softcover, Amazon',
        RCF_BW_SOFTCOVER_AMAZON_HREF,
        RCF_PRICES.bwSoftcoverAmazon
      ),
      rcfEdition(
        'https://schema.org/Paperback',
        'Black-and-white softcover, IngramSpark',
        RCF_BW_SOFTCOVER_INGRAM_HREF,
        RCF_PRICES.bwSoftcoverIngram
      ),
      rcfEdition(
        'https://schema.org/Paperback',
        'Color softcover',
        RCF_PRINT_HREF,
        RCF_PRICES.colorSoftcover
      ),
      rcfEdition(
        'https://schema.org/Hardcover',
        'Color hardcover',
        RCF_HARDCOVER_HREF,
        RCF_PRICES.colorHardcover
      ),
      rcfEdition(
        'https://schema.org/AudiobookFormat',
        'Audiobook, Fluxline Store',
        RCF_PREORDER_HREF,
        RCF_PRICES.audiobookStore,
        RCF_AUDIOBOOK_DATE
      ),
      rcfEdition(
        'https://schema.org/AudiobookFormat',
        'Audiobook, Amazon',
        RCF_AUDIOBOOK_AMAZON_HREF,
        RCF_PRICES.audiobook,
        RCF_AUDIOBOOK_DATE,
        [RCF_AUDIOBOOK_GOOGLE_PLAY_HREF]
      ),
    ],
  };
}

/**
 * DefinedTermSet for the RCF core concepts listed on /resonance-core-framework.
 * Each term links to its full definition on fluxline.pro, the framework's
 * source of truth.
 */
export function getRcfDefinedTermSetSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'DefinedTermSet',
    '@id': `${SITE_URL}/resonance-core-framework#concepts`,
    name: 'The Resonance Core Framework™: Core Concepts',
    url: `${SITE_URL}/resonance-core-framework`,
    hasDefinedTerm: RCF_CONCEPTS.map((concept) => ({
      '@type': 'DefinedTerm',
      name: concept.name,
      description: concept.summary,
      url: rcfConceptHref(concept.id),
    })),
  };
}

/** BreadcrumbList for an interior page: Home → … → page. */
export function getBreadcrumbSchema(trail: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [{ name: 'Home', path: '/' }, ...trail].map(
      (crumb, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: crumb.name,
        item: `${SITE_URL}${crumb.path}`,
      })
    ),
  };
}
