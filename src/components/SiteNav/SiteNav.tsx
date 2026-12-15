'use client';

import { useState } from 'react';
import { TwSiteNav } from '@/components/dsm';
import { useBookingModal } from '@/components/BookingFlow';
import { PERSON_NAME } from '@/content/site/identity';
import { PodcastFlyout } from './PodcastFlyout';
import {
  SITE_NAV_BUY_BOOK,
  SITE_NAV_CTA,
  SITE_NAV_LINKS,
  activeNavHref,
} from '@/content/site/navigation';

/**
 * The site nav, bound to the shared nav config (src/content/site): one nav on
 * every route (#281). "Book a Conversation" opens the full-screen booking
 * modal (#278) from the bar, the phone menu and the phone pill; without the
 * modal it is a link to SITE_NAV_CTA.href.
 */
export function SiteNav() {
  const booking = useBookingModal();
  const [flyout, setFlyout] = useState<string | null>(null);
  return (
    <>
      <TwSiteNav
        brand={PERSON_NAME}
        links={SITE_NAV_LINKS}
        cta={{
          ...SITE_NAV_CTA,
          onClick: booking
            ? (event) => {
                event.preventDefault();
                booking.open();
              }
            : undefined,
        }}
        extraCta={SITE_NAV_BUY_BOOK}
        onFlyout={setFlyout}
        activeHref={activeNavHref}
      />
      <PodcastFlyout
        open={flyout === 'podcast'}
        onClose={() => setFlyout(null)}
      />
    </>
  );
}

export default SiteNav;
