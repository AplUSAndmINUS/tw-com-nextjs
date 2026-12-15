import { describe, expect, it } from 'vitest';
import {
  ROUTES,
  SITE_NAV_BUY_BOOK,
  SITE_NAV_CTA,
  SITE_NAV_LINKS,
  activeNavHref,
} from './navigation';

describe('site navigation', () => {
  it('is About · Work, plus the Book a Conversation button (About is /about/)', () => {
    expect(SITE_NAV_LINKS.map((l) => `${l.label} ${l.href}`)).toEqual([
      'About /about/',
      'Work /blog/',
    ]);
  });

  it('lists the work pages under Work, with Podcast opening a flyout into TheResonantIdentity.com', () => {
    const work = SITE_NAV_LINKS.find((l) => l.label === 'Work');
    expect(work?.href).toBe('/blog/');
    expect(
      work?.children?.map(
        (c) => `${c.label} ${c.href}${c.flyout ? ` (flyout: ${c.flyout})` : ''}`
      )
    ).toEqual([
      'Blog /blog/',
      'Portfolio /portfolio/',
      'Books /resonance-core-framework/',
      'GitHub /github/',
      'Videos /videos/',
      'Podcast https://www.theresonantidentity.com/episodes/ (flyout: podcast)',
    ]);
  });

  it('uses trailing slashes on every internal route (before any #anchor)', () => {
    for (const href of Object.values(ROUTES)) {
      expect(href.split('#')[0].endsWith('/')).toBe(true);
    }
  });

  it('sends the message form and the newsletter to /contact/ (#295), which the footer links', () => {
    // Contact is no longer a nav link (web alignment plan); the footer keeps it.
    expect(activeNavHref('/contact/')).toBeUndefined();
    expect(activeNavHref('/')).toBeUndefined();
    expect(ROUTES.contact).toBe('/contact/');
    expect(ROUTES.conversation).toBe('/contact/#conversation');
    expect(ROUTES.message).toBe('/contact/#message');
    expect(ROUTES.newsletter).toBe('/contact/#newsletter');
  });

  it('pins About so it shows at every width; /about-me stays out of the nav', () => {
    expect(SITE_NAV_LINKS.filter((l) => l.pinned).map((l) => l.href)).toEqual([
      '/about/',
    ]);
    expect(SITE_NAV_LINKS.some((l) => l.href.includes('about-me'))).toBe(false);
  });

  it('has "Book a Conversation" as the main button, plus "Buy My Book" to the store', () => {
    expect(SITE_NAV_CTA.label).toBe('Book a Conversation');
    expect(SITE_NAV_BUY_BOOK.label).toBe('Buy My Book');
    expect(SITE_NAV_BUY_BOOK.href).toBe('https://store.fluxline.pro/deals');
  });

  it('marks the current page, ignoring trailing slashes and hashes', () => {
    expect(activeNavHref('/about/')).toBe('/about/');
    expect(activeNavHref('/about')).toBe('/about/');
    expect(activeNavHref('/')).toBeUndefined();
    // Work sub-pages (including Books) mark Work.
    expect(activeNavHref('/resonance-core-framework/#book')).toBe('/blog/');
    expect(activeNavHref('/blog/behavioral-gravity/')).toBe('/blog/');
    expect(activeNavHref('/portfolio/')).toBe('/blog/');
    // /about-me is not /about.
    expect(activeNavHref('/about-me/')).toBeUndefined();
  });
});
