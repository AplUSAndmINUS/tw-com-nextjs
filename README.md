# tw-com-nextjs

Next.js rewrite of TW.com
Personal website for Terence Waters — built with Next.js and a custom design system (DSM).

## Stack

- **Framework**: [Next.js](https://nextjs.org/) (App Router, static export)
- **Design System**: 25 `Tw*` DSM components in `src/components/dsm/`
- **Styling**: SCSS Modules + CSS custom property tokens (`--tw-*`)
- **Themes**: 8 modes — dark (default), light, high-contrast, protanopia, deuteranopia, tritanopia, grayscale, grayscale-dark
- **Animations**: CSS-based via DSM (`TwReveal`, `TwParallax`) + Framer Motion for legacy transitions
- **Content**: File-based Markdown/MDX with [gray-matter](https://github.com/jonschlinkert/gray-matter)
- **Hosting**: [Azure Static Web Apps](https://azure.microsoft.com/en-us/products/app-service/static)
- **Package manager**: Yarn

## Getting Started

```bash
yarn install
yarn dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Local Setup

#### Frontend Environment Variables

1. Copy `.env.example` to `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

2. For local development, only `NEXT_PUBLIC_ENVIRONMENT` is required:
   - `NEXT_PUBLIC_ENVIRONMENT=dev` (enables token gate)
   - `NEXT_PUBLIC_RECAPTCHA_SITE_KEY=your-site-key` (optional, for reCAPTCHA)

#### Azure Functions Configuration

1. Copy `api/local.sample.settings.json` to `api/local.settings.json`:

   ```bash
   cp api/local.sample.settings.json api/local.settings.json
   ```

2. Fill in your server-side secrets:
   - `ACCESS_TOKEN` — Token for DEV/TEST gate
   - `ENVIRONMENT` — Should match `NEXT_PUBLIC_ENVIRONMENT`
   - `RECAPTCHA_SECRET_KEY` — reCAPTCHA secret (server-side)
   - `SMTP2GO_API_KEY` — Email service API key
   - `CONTACT_FROM_EMAIL` / `CONTACT_TO_EMAIL` — Contact form emails
   - `YOUTUBE_API_KEY` — YouTube API key (if needed)
   - `ENTRAID_TENANT_ID` — Entra ID tenant ID (for newsletter SharePoint integration)
   - `ENTRAID_SP_APP_REGISTRATION_CLIENT_ID` — Entra ID App Registration client ID
   - `ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET` — Entra ID App Registration client secret
   - `SHAREPOINT_SITE_ID` — SharePoint site ID for the newsletter list
   - `SHAREPOINT_LIST_ID` — SharePoint list ID for the Email Distribution List
   - `SHAREPOINT_EMAIL_FIELD` — Internal field name for the email column (default: `Title` - Change in local.settings.json if different)
   - `SHAREPOINT_PLATFORM_FIELD` — Internal field name for the lead platform column (leave empty to skip)
   - `SHAREPOINT_TIMESTAMP_FIELD` — Internal field name for the timestamp column (leave empty to skip)
   - `SHAREPOINT_STATUS_FIELD` — Internal name of the Status column the unsubscribe function sets (default: `Status`)
   - `SHAREPOINT_UNSUBSCRIBED_AT_FIELD` — Internal name of the Date and Time column set on unsubscribe (default: `UnsubscribedAt`)
   - `ALLOWED_ORIGIN_EXTRA` — One additional CORS-allowed origin, e.g. `http://localhost:3000` for local dev or an Azure SWA preview URL

3. Start Azure Functions:
   ```bash
   cd api && func start
   ```

## Project Structure

```
src/
  app/          # Next.js App Router pages
  components/   # Reusable UI components
  layouts/      # Page layout wrappers
  hooks/        # Custom React hooks
  lib/          # Data loaders (content.ts)
  theme/        # Legacy theme hooks (useAppTheme) + design tokens
  store/        # Zustand state stores
  content/      # TypeScript types for content models
  utils/        # Utility helpers
public/
  blog/           # Blog posts (Markdown/MDX in {slug}/markdown/post.md)
  portfolio/      # Portfolio entries
  images/         # Static assets
docs/             # Developer documentation
prompts/        # AI prompt logs
api/            # Azure Functions (v2 model)
```

## Building

```bash
yarn build
```

Generates a fully static export in `out/`.

## Newsletter Subscribe / Unsubscribe

The `/api/subscribe` and `/api/unsubscribe` Azure Functions handle newsletter signup and removal for the "The Resonant Identity" mailing list.

### How it works

1. Both functions authenticate against Microsoft Entra ID using client credentials to obtain a Graph API access token.
2. Subscribers are written to a SharePoint Online list via the Microsoft Graph API. Unsubscribing keeps the row and sets `Status` = `Unsubscribed` and `UnsubscribedAt`; the list needs a `Status` column (text or Choice) and an `UnsubscribedAt` Date and Time column. Subscribing again with the same email clears both columns on the existing row instead of adding a duplicate.
3. The SharePoint **Email** column is a display-renamed `Title` built-in — set `SHAREPOINT_EMAIL_FIELD=Title` in application settings.
4. Platform and timestamp columns are optional; leave `SHAREPOINT_PLATFORM_FIELD` or `SHAREPOINT_TIMESTAMP_FIELD` empty to skip those fields.
5. **CORS** is restricted to `terencewaters.com` and its subdomains. Set `ALLOWED_ORIGIN_EXTRA` to permit one additional origin (e.g. `http://localhost:3000` locally or an Azure SWA preview URL).
6. **Front-end rate limiting** is enforced via the `useNewsletterRateLimit` hook: max 3 submissions per rolling 1-hour window, tracked in `localStorage` under key `tw_newsletter_submissions`. This limit is shared across subscribe and unsubscribe forms.
7. **Server-side rate limiting** is enforced in the Azure Functions: max 3 requests per IP per rolling 1-hour window across both newsletter endpoints. The limiter is an in-memory per-worker-instance limit (best-effort; resets on cold start and isn't shared across scaled-out instances). Exceeded requests return `429 Too Many Requests`, include a `Retry-After` header, and log repeated violations for monitoring.
8. **Timeouts and retries** are handled by the shared client in `api/httpClient.js`. Every call to Entra ID and Graph times out after 5 seconds per attempt and is retried up to twice with exponential backoff on 5xx responses and timeouts. A request that times out on every attempt returns `504 Gateway Timeout`, and each timeout is logged with the endpoint name.

## Health Monitoring Endpoint

`GET /api/health` is an anonymous Azure Function used by uptime checks. It verifies that:

1. Entra ID can issue a Graph access token.
2. The configured SharePoint list is reachable through Graph.

It returns:

- `200 { "status": "ok" }` when both checks succeed.
- `503` when SharePoint integration is unreachable or not configured.

The endpoint uses a strict timeout budget (1.5s per outbound call, no retries) so monitoring responses stay under 5 seconds.

### Outbound HTTP client

`api/httpClient.js` is shared by the subscribe, unsubscribe, contact, and leads functions. It wraps the global `fetch()` from Node 18+, so it adds no dependency. Defaults can be overridden through application settings:

| Variable                       | Default | Purpose                                     |
| ------------------------------ | ------- | ------------------------------------------- |
| `API_HTTP_TIMEOUT_MS`          | `5000`  | Per-attempt timeout                         |
| `API_HTTP_MAX_RETRIES`         | `2`     | Retries after the first attempt (`0` = off) |
| `API_HTTP_RETRY_BASE_DELAY_MS` | `500`   | First backoff delay; doubles per retry      |

Note that 4xx and 429 responses are deliberately not retried: a 4xx fails identically on a retry, and 429 carries a `Retry-After` that a blind backoff would ignore.

Retries are also switched off for the non-idempotent writes — the subscribe and leads list-item creates, and the contact form's SMTP2Go send. A timeout is exactly the case where the upstream most likely did apply the write and was only slow to acknowledge it, so retrying would add a duplicate subscriber or send a second copy of the email. Those calls still get the 5-second timeout and surface `504` instead.

### Key files

| File                                                         | Role                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------- |
| `api/subscribe/index.js`                                     | Azure Function — adds email to SharePoint list                |
| `api/unsubscribe/index.js`                                   | Azure Function — finds and deletes email from SharePoint list |
| `api/health/index.js`                                        | Azure Function — anonymous SharePoint/Graph health check      |
| `api/httpClient.js`                                          | Shared fetch client — 5s timeout, backoff retry, 504 mapping  |
| `api/newsletterRateLimit.js`                                 | Server-side rate limiting (3 requests / IP / hour)            |
| `src/hooks/useNewsletterRateLimit.ts`                        | Front-end rate limiting hook (3 attempts / 1 hour)            |
| `src/components/NewsletterDrawer/NewsletterDrawer.tsx`       | Slide-up drawer (Framer Motion) with subscribe form           |
| `src/components/NewsletterSignupCTA/NewsletterSignupCTA.tsx` | Inline subscribe CTA (used on /about and /contact)            |
| `src/components/Footer/FooterContent.tsx`                    | Footer subscribe block (`FooterNewsletter`, `#newsletter`)    |
| `src/app/unsubscribe/UnsubscribePageClient.tsx`              | Unsubscribe page form                                         |
| `src/store/newsletterStore.ts`                               | Zustand store — persists dismissed/subscribed state           |

---

## Token-Based Access Control

DEV and TEST deployments of this site are protected by a token gate.
Visitors must enter a valid access token before the site content is shown.
PROD is publicly accessible with no token required.

See [TOKEN_ACCESS_README.md](./TOKEN_ACCESS_README.md) for full setup and configuration instructions.

## Documentation

- [Content Creation Guide](docs/CONTENT-CREATION-GUIDE.md)
- [Component Usage Guide](docs/COMPONENTS.md)
- [Semantic Colors](docs/SEMANTIC-COLORS.md)
- [Adobe Fonts Setup](docs/ADOBE-FONTS-SETUP.md)
- [reCAPTCHA Setup](docs/RECAPTCHA-SETUP.md)

## Contributing

This project is primarily AI-driven with [@Aplusandminus](https://github.com/Aplusandminus) directing architecture and front-end build. Prompt logs are stored in `/prompts`.
