/**
 * Site navigation for the redesigned pages
 * ========================================
 *
 * One nav config for every route (rendered by TwSiteNav through SiteNav;
 * redesign Slice 6 retired the per-page TwPageNav and the old Header, which
 * only /dsm-preview keeps). See src/lib/navMode.ts.
 *
 * Labels are the site's existing ones (HomePageClient NAV_LINKS, the book
 * section kicker "The Book"). Decision A: "About" is /about/, the full story,
 * and it is pinned: visible in the bar at every width (owner, 2026-11-18).
 * /about-me/ stays out of the nav: it's the one link Terence hands out, and it
 * links to /about/ as a call to action.
 *
 * Every internal href ends in "/" (next.config.ts sets trailingSlash: true),
 * so no link costs a redirect hop.
 */

import { approved, existing } from './copy';
import { RCF_PREORDER_HREF } from '@/lib/rcf';
import { BOOK_A_CONVERSATION } from './booking';

export const ROUTES = {
  home: '/',
  about: '/about/',
  aboutMe: '/about-me/',
  book: '/resonance-core-framework/',
  work: '/blog/',
  tri: 'https://www.theresonantidentity.com/',
  triEpisodes: 'https://www.theresonantidentity.com/episodes/',
  blog: '/blog/',
  podcasts: '/podcasts/',
  videos: '/videos/',
  portfolio: '/portfolio/',
  github: '/github/',
  /**
   * /contact/ (Slice 5): book, write, or subscribe. Home keeps its #contact
   * and #newsletter anchors for old links.
   */
  contact: '/contact/',
  conversation: '/contact/#conversation',
  message: '/contact/#message',
  newsletter: '/contact/#newsletter',
} as const;

export interface SiteNavLink {
  label: string;
  href: string;
  /**
   * Stays visible in the bar at every width (the others fold into the menu
   * below tablet). Owner, 2026-11-18: About must always be in the nav.
   */
  pinned?: boolean;
  /**
   * Sub-pages, shown in a dropdown (desktop) or an expandable drawer in the
   * menu (phones and tablets). The link itself stays clickable.
   */
  children?: { label: string; href: string; flyout?: string }[];
}

const navSrc = 'Existing nav label';

export const SITE_NAV_LINKS: SiteNavLink[] = [
  {
    label: existing('nav.about', 'About', navSrc),
    href: ROUTES.about,
    pinned: true,
  },
  {
    label: existing('nav.work', 'Work', navSrc),
    href: ROUTES.work,
    // Web alignment plan (Phase 1): Work is a menu that replaces the
    // /content-hub landing page. Podcast goes to TheResonantIdentity.com
    // (the flyout into the sister site). The book sits under Books; Contact
    // stays in the footer.
    children: [
      { label: existing('nav.work.blog', 'Blog', navSrc), href: ROUTES.blog },
      {
        label: existing('nav.work.portfolio', 'Portfolio', navSrc),
        href: ROUTES.portfolio,
      },
      {
        label: existing('nav.work.books', 'Books', navSrc),
        href: ROUTES.book,
      },
      {
        label: existing('nav.work.github', 'GitHub', navSrc),
        href: ROUTES.github,
      },
      {
        label: existing('nav.work.videos', 'Videos', 'Footer link label'),
        href: ROUTES.videos,
      },
      {
        label: existing('nav.work.podcast', 'Podcast', navSrc),
        href: ROUTES.triEpisodes,
        flyout: 'podcast',
      },
    ],
  },
];

/** Pre-order button (owner, Dec 14): "Buy My Book", to the store's book page (RCF_PREORDER_HREF). */
export const SITE_NAV_BUY_BOOK = {
  label: approved('nav.buyBook', 'Buy My Book', 'Owner, 2026-12-14'),
  href: RCF_PREORDER_HREF,
  external: true,
};

/** The one persistent button in the nav (DESIGN_BRIEF §6.2–6.3). */
export const SITE_NAV_CTA = BOOK_A_CONVERSATION;

/**
 * Which nav link is "current" for a pathname. Trailing slashes and hashes are
 * ignored; Home has no nav link of its own (the brand is the home link).
 */
export function activeNavHref(pathname: string): string | undefined {
  const clean = (p: string) => p.split('#')[0].replace(/\/+$/, '') || '/';
  const path = clean(pathname);
  if (path === '/') return undefined;
  const matches = (href: string) => {
    const target = clean(href);
    return target !== '/' && (path === target || path.startsWith(`${target}/`));
  };
  // A sub-page (e.g. /blog/some-post/) marks its parent (Content).
  return SITE_NAV_LINKS.find(
    (l) => matches(l.href) || l.children?.some((c) => matches(c.href))
  )?.href;
}
