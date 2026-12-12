/**
 * Entry point to the ecosystem search on fluxline.pro (#391). This site has
 * no search UI of its own: fluxline.pro merges every sibling site's
 * /search-index.json at its build time and hosts the one results page.
 *
 * fluxline.pro's /search/ is DEV/TEST only for now, so the footer shows the
 * link only off PROD (see `isEcosystemSearchLinkVisible`). Append `?q=` to the URL to pre-fill a query. Turn it on for PROD
 * by returning true here once fluxline.pro ships the page there.
 */
import { getEnvironment } from '@/lib/environment';

export const ECOSYSTEM_SEARCH_URL = 'https://www.fluxline.pro/search/';

export function isEcosystemSearchLinkVisible(): boolean {
  return getEnvironment() !== 'prod';
}
