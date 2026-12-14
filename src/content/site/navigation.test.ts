import { describe, expect, it } from 'vitest';
import {
  ROUTES,
  SITE_NAV_BUY_BOOK,
  SITE_NAV_CTA,
  SITE_NAV_LINKS,
  activeNavHref,
} from './navigation';

describe('site navigation', () => {
  it('is About · The Book · Content · Contact (Decision A: About is /about/)', () => {
    expect(SITE_NAV_LINKS.map((l) => `${l.label} ${l.href}`)).toEqual([
      'About /about/',
      'The Book /resonance-core-framework/',
      'Content /content-hub/',
      'Contact /contact/',
    ]);
  });

  it('lists the content pages under Content, with Content still a link', () => {
    const content = SITE_NAV_LINKS.find((l) => l.label === 'Content');
    expect(content?.href).toBe('/content-hub/');
    expect(content?.children?.map((c) => c.label)).toEqual([
      'Blog',
      'Podcasts',
      'Videos',
      'Portfolio',
      'GitHub',
    ]);
  });

  it('uses trailing slashes on every internal route (before any #anchor)', () => {
    for (const href of Object.values(ROUTES)) {
      expect(href.split('#')[0].endsWith('/')).toBe(true);
    }
  });

  it('sends Contact, the message form and the newsletter to /contact/ (#295)', () => {
    expect(activeNavHref('/contact/')).toBe('/contact/');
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
    expect(activeNavHref('/resonance-core-framework/#book')).toBe(
      '/resonance-core-framework/'
    );
    expect(activeNavHref('/')).toBeUndefined();
    // Content sub-pages mark Content.
    expect(activeNavHref('/blog/behavioral-gravity/')).toBe('/content-hub/');
    expect(activeNavHref('/portfolio/')).toBe('/content-hub/');
    // /about-me is not /about.
    expect(activeNavHref('/about-me/')).toBeUndefined();
  });
});
