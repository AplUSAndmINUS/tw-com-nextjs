/**
 * The Resonance Core Framework™ — shared copy for TerenceWaters.com.
 *
 * The homepage book section, the About bio, and /resonance-core-framework all
 * describe the same framework, so the language lives here once.
 *
 * Source of truth: fluxline.pro/resonance-core-framework holds the complete,
 * canonical framework reference. This site keeps the author/book angle and
 * short summaries that link there for more.
 */

export const RCF_PATH = '/resonance-core-framework';
export const RCF_TRADEMARK = 'The Resonance Core Framework™';

/** Owned sister sites (linked with rel="me"). */
export const TRI_URL = 'https://theresonantidentity.com/start-here';
export const FLUXLINE_URL = 'https://www.fluxline.pro';
export const FLUXLINE_RCF_URL =
  'https://www.fluxline.pro/resonance-core-framework';

/**
 * The switch for every book pre-order element in the site's code (#273): the
 * site-wide bar, the home callout, the /about-me badge and button, the /about
 * sentence, the /resonance-core-framework description, hero, "Pre-orders" row
 * and button, the footer link, the content hub note and the book's
 * structured data. On from the 2026-11-20 launch (#285).
 *
 * Turning it on does NOT restore the Markdown and static text, which were
 * edited by hand: the blog post "Building a book the way I build systems"
 * (excerpt, SEO lines, tags, FAQ, body link) and `public/llms.txt` (two
 * phrases and the store link line). Restore those in the same change.
 */
export const RCF_PREORDERS_OPEN: boolean = true;

/** Fluxline Store page for the book (shown only while RCF_PREORDERS_OPEN). */
export const RCF_PREORDER_HREF = 'https://store.fluxline.pro/book';

/** Volume 1 prices in USD; the one place to change them. */
export const RCF_PRICES = {
  ebook: '14.99',
  seriesEbook: '44.99',
  epub: '19.99',
  kindle: '12.99',
  bwSoftcoverAmazon: '34.99',
  bwSoftcoverIngram: '29.99',
  colorSoftcover: '89.99',
  colorHardcover: '109.99',
  audiobook: '34.99', // Amazon / Audible
  audiobookStore: '24.99', // Fluxline Store
} as const;

/** Volume 1 audiobook release (ISO date) and its display form. */
export const RCF_AUDIOBOOK_DATE = '2026-12-21';
export const RCF_AUDIOBOOK_DATE_LABEL = 'December 21, 2026';

/** Kindle edition of Volume 1 on Amazon ($12.99). */
export const RCF_KINDLE_HREF = 'https://www.amazon.com/dp/B0HVDX7BK4';

/**
 * Black-and-white softcover, two sellers (owner): Amazon at $34.99, on the
 * same listing page as the Kindle edition and the audiobook, and IngramSpark
 * at $29.99. Each link goes with its own price only.
 */
export const RCF_BW_SOFTCOVER_AMAZON_HREF = RCF_KINDLE_HREF;
export const RCF_BW_SOFTCOVER_INGRAM_HREF =
  'https://shop.ingramspark.com/b/084?params=qzOmzNNWFHXXdS7A71F09WVjfHbZ1HPTDniiVILH9OF';

/** Color softcover on Amazon (IngramSpark). */
export const RCF_PRINT_HREF = 'https://www.amazon.com/dp/B0HVGC27ZY';

/** Color hardcover on Amazon (IngramSpark). */
export const RCF_HARDCOVER_HREF = 'https://www.amazon.com/dp/B0HVGN29FL';

/** Volume 1 eBook at other retailers (they set their own prices). Google Play has no eBook yet. */
export const RCF_EBOOK_APPLE_HREF =
  'https://books.apple.com/us/book/the-resonance-core-framework/id6847912905';
export const RCF_EBOOK_NOOK_HREF =
  'https://www.barnesandnoble.com/w/the-resonance-core-framework-terence-waters/1152253593?ean=9798994406335';
export const RCF_EBOOK_KOBO_HREF =
  'https://www.kobo.com/us/en/ebook/the-resonance-core-framework';

/** Volume 1 audiobook on Google Play (the retailer sets its own price). */
export const RCF_AUDIOBOOK_GOOGLE_PLAY_HREF =
  'https://play.google.com/store/audiobooks/details/Terence_Waters_The_Resonance_Core_Framework?id=AQAAAECmISphnM';

/** Volume 1 audiobook on Amazon. */
export const RCF_AUDIOBOOK_AMAZON_HREF = 'https://www.amazon.com/dp/B0HWGKS154';

/** Barnes & Noble (book id 1152253593); the EAN picks the edition. */
export const RCF_SOFTCOVER_BN_HREF =
  'https://www.barnesandnoble.com/w/resonance-core-framework/1152253593?ean=9798994406304';
export const RCF_HARDCOVER_BN_HREF =
  'https://www.barnesandnoble.com/w/resonance-core-framework/1152253593?ean=9798994406311';

/**
 * The Volume 1 release, for the book bar (owner, 2026-12-11; the store's bar must match). Used
 * only by the site-wide pre-order bar, which mirrors the store's bar; other
 * copy uses the Volume 1 release line.
 */
export const RCF_EXPECTED_RELEASE = 'Volume 1 on December 21, 2026';

/** Where every "Be notified at launch" CTA points: the launch sign-up on the RCF page. */
export const RCF_NOTIFY_HREF =
  'https://www.fluxline.pro/resonance-core-framework/#notify';

export const RCF_BOOK = {
  title: 'The Resonance Core Framework™',
  publisher: 'Fluxline Resonance Group',
  publicationDate: 'Volume 1: released December 21, 2026; Volume 2 in summer 2027 and Volume 3 in winter 2027',
  preorders:
    'Available on the Fluxline Store (Volume 1 eBook $' +
    RCF_PRICES.ebook +
    ', Series eBook $' +
    RCF_PRICES.seriesEbook +
    '). Kindle $' +
    RCF_PRICES.kindle +
    '; EPUB $' +
    RCF_PRICES.epub +
    ' at Apple Books, Kobo and Nook',
  formats: [
    'eBook',
    'Black-and-white softcover',
    'Color softcover',
    'Color hardcover',
    `Audiobook (${RCF_AUDIOBOOK_DATE_LABEL})`,
  ],
  structure:
    '31 chapters in three parts (The Self, The Outward Reach, and Systemic Architecture & Legacy)',
};

/**
 * Canonical RCF paragraph, TW variant ("written by…", Volume 1 released December 21, 2026).
 * It opens the Overview on /resonance-core-framework, so it points to the Core
 * Concepts section instead of naming concepts before they are glossed.
 */
export const RCF_CANONICAL_PARAGRAPH =
  'The Resonance Core Framework™ is a structured identity system built on the principle that sustainable change requires alignment, not force. Written by Terence Waters and developed through Fluxline Resonance Group, the RCF maps three dimensions of identity (inner signal, outward expression, and systemic impact) and provides named conceptual tools, each defined in one sentence under Core Concepts below. It is the foundation of The Resonant Identity podcast and of the book, whose Volume 1 was released December 21, 2026.';

/**
 * Homepage book section body (TW-1.3). Kept to about three lines on purpose:
 * the homepage teases the book, and the concepts are glossed on
 * /resonance-core-framework. The launch date sits in the section's pre-order
 * callout, not here.
 */
export const RCF_BOOK_BLURB =
  'The book that maps what the podcast has been building toward: a structured identity system for individuals, founders, and leaders who need more than motivation. They need architecture.';

/**
 * Core concepts — one-line summaries only. The full, canonical definitions
 * live on fluxline.pro/resonance-core-framework (the RCF's single source of
 * truth); `id` matches the anchor there, so each summary links to its
 * definition.
 */
export const RCF_CONCEPTS: { id: string; name: string; summary: string }[] = [
  {
    id: 'behavioral-gravity',
    name: 'Behavioral Gravity',
    summary:
      'The pull a steady, regulated person has on the people around them, drawing others toward calm, presence, and clarity through how they show up.',
  },
  {
    id: 'identity-coherence',
    name: 'Identity Coherence',
    summary:
      'When your values, expression, and behavior agree. Not perfection — alignment.',
  },
  {
    id: 'window-of-choice',
    name: 'Window of Choice',
    summary:
      'The space between a trigger and your response where a conscious, identity-aligned choice becomes possible.',
  },
  // Keeps the old "drive-system" slug: it is the anchor on fluxline.pro.
  {
    id: 'drive-system',
    name: 'The DRIVE Model',
    summary:
      'DRIVE stands for Directional, Repeatable, Identity-Aligned Virtuous Expressions: repeatable actions that move you toward the person you are becoming. The model has six stages (Spark, Coherence, Activation, Momentum, Endurance, Embodiment) that carry a DRIVE from first spark to lived identity.',
  },
  // The two loop ids keep their old slugs because they are anchors on
  // fluxline.pro/resonance-core-framework. Change them when that page does.
  {
    id: 'identity-distortion-loop',
    name: 'Judgment Loop',
    summary:
      'The cycle where judgments about yourself and others reinforce a distorted view of identity.',
  },
  {
    id: 'identity-alignment-loop',
    name: 'Data Loop',
    summary:
      'The practice of treating Cues as information: notice them, trace where they come from, test whether they are true, then decide.',
  },
  {
    id: 'dii-protocol',
    name: 'The Decision Integrity Index (The DII)',
    summary:
      "The RCF's way of checking whether a decision lines up with your identity and values.",
  },
  {
    id: 'decision-alignment-score',
    name: 'Decision Alignment Score (DAS)',
    summary:
      'The score a single decision earns inside The DII, drawn from Self-State Integrity (SSI), Emotional Return on Investment (EROI), and System Impact / Shadow Index (SI).',
  },
];

/**
 * Concepts whose full definition lives under a different anchor on the
 * source-of-truth page. Creative Truth is a Core Value, not a framework
 * concept (owner, 2026-10-19), so it is not listed here or in RCF_CONCEPTS.
 */
const RCF_CONCEPT_ANCHORS: Record<string, string> = {};

/** Link to a concept's full definition on the source-of-truth page. */
export const rcfConceptHref = (id: string) =>
  `${FLUXLINE_RCF_URL}#${RCF_CONCEPT_ANCHORS[id] ?? id}`;
