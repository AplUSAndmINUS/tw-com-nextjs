import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * RCF_PREORDERS_OPEN in both states (#273). The other tests run with the
 * switch as committed; these pin what each state renders, so turning the
 * switch on for launch is covered before it ships.
 */
async function withSwitch(open: boolean) {
  vi.resetModules();
  vi.doMock('@/lib/rcf', async (orig) => ({
    ...(await orig<typeof import('@/lib/rcf')>()),
    RCF_PREORDERS_OPEN: open,
  }));
  const [{ FooterContent }, { getRcfBookSchema }] = await Promise.all([
    import('@/components/Footer/FooterContent'),
    import('@/utils/structuredData'),
  ]);
  return { FooterContent, getRcfBookSchema };
}

afterEach(() => {
  vi.doUnmock('@/lib/rcf');
  vi.resetModules();
});

describe('RCF_PREORDERS_OPEN (#273)', () => {
  it('off: no footer store link, and the book description makes no pre-order claim', async () => {
    const { FooterContent, getRcfBookSchema } = await withSwitch(false);
    const html = renderToStaticMarkup(<FooterContent />);
    expect(html).not.toContain('Buy the Book Now');
    expect(html).not.toContain('store.fluxline.pro/book');
    const description = getRcfBookSchema().description;
    expect(description).toMatch(/Volume 1 is out now \(released December 21, 2026\)\.$/);
    expect(description).not.toMatch(/pre-?order/i);
  });

  it('on: the footer store link and the pre-order line in the book description come back', async () => {
    const { FooterContent, getRcfBookSchema } = await withSwitch(true);
    const html = renderToStaticMarkup(<FooterContent />);
    expect(html).toContain('Buy the Book Now');
    expect(html).toContain('https://store.fluxline.pro/book');
    expect(getRcfBookSchema().description).toMatch(
      /Volume 1 is out now on the Fluxline Store \(released December 21, 2026\)\.$/
    );
  });
});

describe('RCF_PREORDERS_OPEN on /about-me (#288)', () => {
  async function aboutMeHtml(open: boolean) {
    vi.resetModules();
    vi.doMock('@/lib/rcf', async (orig) => ({
      ...(await orig<typeof import('@/lib/rcf')>()),
      RCF_PREORDERS_OPEN: open,
    }));
    const { default: AboutMePage } = await import('@/app/about-me/page');
    return renderToStaticMarkup(await AboutMePage());
  }

  it('off: no pre-order quick link, badge, button, fact or store link', async () => {
    const html = await aboutMeHtml(false);
    expect(html).not.toContain('Buy the Book Now');
    expect(html).not.toContain('Out now');
    expect(html).not.toMatch(/pre-orders open/i);
    // The nav's "Buy My Book" button always links to the store's book page.
    expect(html).toContain('Volume 1 was released December 21, 2026');
  });

  it('on: the quick link, badge and author fact come back', async () => {
    const html = await aboutMeHtml(true);
    expect(html).toContain('Buy the Book Now');
    expect(html).toContain('Out now');
    expect(html).toContain(
      'Volume 1 is out now'
    );
    expect(html).toContain('https://store.fluxline.pro/book');
  });
});

describe('book formats and prices (#399)', () => {
  it('states the current prices and links in the RCF data and the book schema', async () => {
    const { RCF_BOOK, RCF_KINDLE_HREF } = await import('@/lib/rcf');
    const { getRcfBookSchema } = await import('@/utils/structuredData');
    expect(RCF_BOOK.preorders).toContain('$14.99');
    expect(RCF_BOOK.preorders).not.toContain('34.99');
    expect(RCF_BOOK.formats).toEqual(
      expect.arrayContaining([
        'Black-and-white softcover',
        'Color softcover',
        'Color hardcover',
      ])
    );
    expect(RCF_KINDLE_HREF).toBe('https://www.amazon.com/dp/B0HVDX7BK4');
    const rcf = await import('@/lib/rcf');
    expect(rcf.RCF_PRINT_HREF).toBe('https://www.amazon.com/dp/B0HVGC27ZY');
    expect(rcf.RCF_HARDCOVER_HREF).toBe('https://www.amazon.com/dp/B0HVGN29FL');
    expect(rcf.RCF_AUDIOBOOK_AMAZON_HREF).toBe('https://www.amazon.com/dp/B0HWGKS154');

    const bw = getRcfBookSchema().workExample.filter((e) =>
      e.name.includes('Black-and-white softcover')
    );
    expect(
      bw.map((e) => [e.bookFormat, e.offers.url, e.offers.price])
    ).toEqual([
      ['https://schema.org/Paperback', 'https://www.amazon.com/dp/B0HVDX7BK4', '34.99'],
      [
        'https://schema.org/Paperback',
        rcf.RCF_BW_SOFTCOVER_INGRAM_HREF,
        '29.99',
      ],
    ]);
    expect(rcf.RCF_BW_SOFTCOVER_INGRAM_HREF).toContain('shop.ingramspark.com/b/084');

    const sched = getRcfBookSchema().workExample as Array<{
      name: string;
      sameAs?: string[];
    }>;
    expect(sched.find((e) => e.name.includes('(eBook)'))?.sameAs).toEqual([
      rcf.RCF_EBOOK_APPLE_HREF,
      rcf.RCF_EBOOK_NOOK_HREF,
      rcf.RCF_EBOOK_KOBO_HREF,
    ]);
    expect(
      sched.find((e) => e.name.includes('Audiobook, Amazon'))?.sameAs
    ).toEqual([rcf.RCF_AUDIOBOOK_GOOGLE_PLAY_HREF]);
    expect(JSON.stringify(sched)).not.toMatch(/play\.google\.com.*eBook/);

    const editions = getRcfBookSchema().workExample;
    const price = (format: string, name: string) =>
      editions.find((e) => e.bookFormat === format && e.name.includes(name))
        ?.offers.price;
    expect(price('https://schema.org/EBook', 'eBook')).toBe('14.99');
    expect(price('https://schema.org/EBook', 'Kindle')).toBe('12.99');
    expect(price('https://schema.org/Paperback', 'Color softcover')).toBe('89.99');
    expect(price('https://schema.org/Hardcover', 'hardcover')).toBe('109.99');
    expect(price('https://schema.org/AudiobookFormat', 'Audiobook, Amazon')).toBe(
      '34.99'
    );
    expect(
      price('https://schema.org/AudiobookFormat', 'Audiobook, Fluxline Store')
    ).toBe('24.99');
  });

  async function availability(open: boolean, now: string) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    const { getRcfBookSchema } = await withSwitch(open);
    const byName = (n: string) =>
      getRcfBookSchema().workExample.find((e) => e.name.includes(n))!.offers;
    return { kindle: byName('Kindle'), audio: byName('Audiobook, Amazon') };
  }

  afterEach(() => vi.useRealTimers());

  it('switch on before Dec 21: books in stock, audiobook still a pre-order', async () => {
    const { kindle, audio } = await availability(true, '2026-12-15');
    expect(kindle.availability).toBe('https://schema.org/InStock');
    expect(audio.availability).toBe('https://schema.org/PreOrder');
    expect(audio.availabilityStarts).toBe('2026-12-21');
  });

  it('switch on from Dec 21: every edition is in stock', async () => {
    const { kindle, audio } = await availability(true, '2026-12-22');
    expect(kindle.availability).toBe('https://schema.org/InStock');
    expect(audio.availability).toBe('https://schema.org/InStock');
  });

  it('switch off before Dec 21: books in stock, audiobook still a pre-order', async () => {
    const { kindle, audio } = await availability(false, '2026-12-20');
    expect(kindle.availability).toBe('https://schema.org/InStock');
    expect(audio.availability).toBe('https://schema.org/PreOrder');
  });

  it('switch off from Dec 21: the audiobook is in stock too', async () => {
    const { audio } = await availability(false, '2026-12-22');
    expect(audio.availability).toBe('https://schema.org/InStock');
  });
});
