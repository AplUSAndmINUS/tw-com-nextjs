/**
 * Azure Function: api/subscribe
 *
 * Subscribes an email address to "The Resonant Identity" email newsletter
 * by adding an entry to the SharePoint Online Email Distribution List via the
 * Microsoft Graph API.
 *
 * Environment variables required:
 *   ENTRAID_SP_APP_REGISTRATION_CLIENT_ID  — Entra ID App Registration Client ID
 *   ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET — Entra ID App Registration Client Secret
 *   ENTRAID_TENANT_ID                      — Azure/Entra tenant ID
 *   SHAREPOINT_SITE_ID                     — SharePoint site ID (or use SHAREPOINT_SITE_URL)
 *   SHAREPOINT_LIST_ID                     — SharePoint list ID for the Email Distribution List
 *   RECAPTCHA_SECRET_KEY                   — Google reCAPTCHA v3 secret key for spam protection
 *
 * Request body:
 *   { "email": "user@example.com", "recaptchaToken": "..." }
 *
 * Response:
 *   200 { "message": "Subscribed successfully" }
 *   400 { "error": "..." }
 *   500 { "error": "..." }
 *   504 { "error": "..." }  Upstream (Entra ID, Graph, or reCAPTCHA) timed out.
 */

'use strict';

const { requestJson, isTimeoutError } = require('../httpClient');
const { escapeODataString } = require('../unsubscribe');
const {
  getClientIp,
  takeNewsletterRateLimitToken,
} = require('../newsletterRateLimit');

// Matches terencewaters.com and any subdomain (e.g. www., dev., staging.)
const ALLOWED_ORIGIN_RE =
  /^https:\/\/((?:[a-zA-Z0-9-]+\.)?terencewaters\.com)$/;

/**
 * Returns CORS headers scoped to an allowed origin.
 * Echoes the request origin back instead of '*', blocking disallowed third parties.
 * Set ALLOWED_ORIGIN_EXTRA to permit one additional origin (e.g. Azure SWA preview URLs).
 * @param {string|undefined} origin
 * @returns {object}
 */
function getCorsHeaders(origin) {
  const extra = process.env.ALLOWED_ORIGIN_EXTRA || '';
  const isAllowed =
    (origin && ALLOWED_ORIGIN_RE.test(origin)) || (extra && origin === extra);

  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': isAllowed ? origin : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

const LEAD_PLATFORM = 'TW.com';
const GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';
const RECAPTCHA_VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';
const RECAPTCHA_MIN_SCORE = 0.5; // Minimum score to accept (0.0 - 1.0)

/**
 * Validates an email address format.
 * @param {string} email
 * @returns {boolean}
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Verifies a reCAPTCHA v3 token with Google's API. Mirrors api/contact's
 * verifyRecaptcha (success + score check) via the shared httpClient, plus an
 * action check so a token minted for a different form can't be replayed here.
 * @param {string} token
 * @param {string} secretKey
 * @param {string} expectedAction
 * @param {(msg: string) => void} [log]
 * @returns {Promise<{ success: boolean; score?: number; error?: string }>}
 */
async function verifyRecaptcha(token, secretKey, expectedAction, log) {
  if (!token) {
    return { success: false, error: 'reCAPTCHA token is required' };
  }

  if (!secretKey) {
    return { success: false, error: 'reCAPTCHA secret key not configured' };
  }

  // maxRetries: 0 — a reCAPTCHA token is single-use; see api/contact's
  // identical comment on its own httpPostForm for why a retry here would
  // report a spent-token error instead of the upstream timeout it really is.
  const result = await requestJson(RECAPTCHA_VERIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      secret: secretKey,
      response: token,
    }).toString(),
    maxRetries: 0,
    label: 'reCAPTCHA verify',
    log,
  });

  const { success, score, action, 'error-codes': errorCodes } = result.body;

  if (!success) {
    return {
      success: false,
      error: `reCAPTCHA verification failed: ${errorCodes?.join(', ') || 'unknown error'}`,
    };
  }

  if (action !== expectedAction) {
    return {
      success: false,
      error: `reCAPTCHA action mismatch: expected ${expectedAction}, got ${action}`,
    };
  }

  if (typeof score === 'number' && score < RECAPTCHA_MIN_SCORE) {
    return {
      success: false,
      score,
      error: `reCAPTCHA score too low: ${score} (minimum: ${RECAPTCHA_MIN_SCORE})`,
    };
  }

  return { success: true, score };
}

/**
 * Acquires an OAuth2 access token from Microsoft Entra ID (formerly Azure AD)
 * using the client credentials flow.
 * @param {string} tenantId
 * @param {string} clientId
 * @param {string} clientSecret
 * @param {(msg: string) => void} [log]
 * @returns {Promise<string>} access token
 */
async function getAccessToken(tenantId, clientId, clientSecret, log) {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
  }).toString();

  const result = await requestJson(
    `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      label: 'Entra ID token endpoint',
      log,
    }
  );

  if (result.statusCode !== 200 || !result.body.access_token) {
    throw new Error(
      `Failed to acquire token: ${result.body.error_description || 'Unknown error'}`
    );
  }

  return result.body.access_token;
}

/**
 * Finds the list rows already holding this email, with their fields, so a
 * returning subscriber is reactivated instead of getting a second row.
 * @param {string} accessToken
 * @param {string} siteId
 * @param {string} listId
 * @param {string} email
 * @param {(msg: string) => void} [log]
 * @returns {Promise<Array<{ id: string, fields?: object }>>}
 */
async function findExistingRows(accessToken, siteId, listId, email, log) {
  const emailField = process.env.SHAREPOINT_EMAIL_FIELD || 'Email';
  const encodedFilter = encodeURIComponent(
    `fields/${emailField} eq '${escapeODataString(email)}'`
  );

  const result = await requestJson(
    `${GRAPH_BASE_URL}/sites/${siteId}/lists/${listId}/items?$filter=${encodedFilter}&$expand=fields`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Prefer: 'HonorNonIndexedQueriesWarningMayFailRandomly',
      },
      label: 'Graph list item lookup',
      log,
    }
  );

  if (result.statusCode !== 200) {
    const detail = result.body?.error?.message || JSON.stringify(result.body);
    throw new Error(
      `Failed to query SharePoint: HTTP ${result.statusCode} — ${detail}`
    );
  }

  return result.body.value || [];
}

/**
 * Clears the unsubscribe on a row: Status and UnsubscribedAt are blanked, and
 * a blank Status means subscribed. The body is fixed, so the shared client's
 * retry rewrites the same values and is safe.
 */
async function reactivateRow(accessToken, siteId, listId, itemId, log) {
  const statusField = process.env.SHAREPOINT_STATUS_FIELD || 'Status';
  const unsubscribedAtField =
    process.env.SHAREPOINT_UNSUBSCRIBED_AT_FIELD || 'UnsubscribedAt';

  const result = await requestJson(
    `${GRAPH_BASE_URL}/sites/${siteId}/lists/${listId}/items/${itemId}/fields`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        [statusField]: null,
        [unsubscribedAtField]: null,
      }),
      label: 'Graph list item update',
      log,
    }
  );

  if (result.statusCode !== 200) {
    const detail = result.body?.error?.message || JSON.stringify(result.body);
    throw new Error(
      `Failed to reactivate item in SharePoint: HTTP ${result.statusCode} — ${detail}`
    );
  }
}

/**
 * Adds a new item to the SharePoint Email Distribution List.
 *
 * Note: the email value is sent as a JSON field in the POST body, not
 * embedded in an OData $filter string, so no OData string escaping is
 * required here. The filter-based lookup (findExistingRows) escapes the email
 * with escapeODataString from api/unsubscribe/index.js.
 *
 * @param {string} accessToken
 * @param {string} siteId
 * @param {string} listId
 * @param {string} email
 * @param {(msg: string) => void} [log]
 * @returns {Promise<object>} created item
 */
async function addEmailToSharePoint(accessToken, siteId, listId, email, log) {
  const emailField = process.env.SHAREPOINT_EMAIL_FIELD || 'Email';
  const platformField =
    process.env.SHAREPOINT_PLATFORM_FIELD || 'Lead_x0020_Platform';
  const timestampField = process.env.SHAREPOINT_TIMESTAMP_FIELD || 'Timestamp';
  const timestamp = new Date().toISOString();

  const fields = {
    [emailField]: email,
  };
  if (platformField) fields[platformField] = LEAD_PLATFORM;
  if (timestampField) fields[timestampField] = timestamp;

  const payload = JSON.stringify({ fields });

  // maxRetries: 0 — this POST creates a list row and Graph offers no
  // idempotency key. A timeout is precisely the case where Graph most likely
  // *did* commit the write and was merely slow to say so, so a retry would
  // silently subscribe the reader twice. The exists-check in the handler only
  // guards a *later* request. Failing loudly (504) beats a duplicate the user
  // cannot see.
  const result = await requestJson(
    `${GRAPH_BASE_URL}/sites/${siteId}/lists/${listId}/items`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: payload,
      maxRetries: 0,
      label: 'Graph list item create',
      log,
    }
  );

  if (result.statusCode !== 201) {
    const detail = result.body?.error?.message || JSON.stringify(result.body);
    throw new Error(
      `Failed to add email to SharePoint: HTTP ${result.statusCode} — ${detail}`
    );
  }

  return result.body;
}

module.exports = async function (context, req) {
  const origin = req.headers['origin'];
  const corsHeaders = getCorsHeaders(origin);

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return {
      status: 204,
      headers: corsHeaders,
      body: '',
    };
  }

  if (req.method !== 'POST') {
    return {
      status: 405,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  const clientIp = getClientIp(req);
  const rateLimitResult = takeNewsletterRateLimitToken(clientIp);

  if (!rateLimitResult.allowed) {
    context.log.warn(
      `Newsletter subscribe rate limit exceeded for IP ${clientIp}. Violation #${rateLimitResult.violations}. Retry after ${rateLimitResult.retryAfterSeconds} seconds.`
    );
    return {
      status: 429,
      headers: {
        ...corsHeaders,
        'Retry-After': String(rateLimitResult.retryAfterSeconds),
      },
      body: JSON.stringify({
        error: 'Too Many Requests',
        retryAfter: rateLimitResult.retryAfterSeconds,
      }),
    };
  }

  const { email, recaptchaToken } = req.body || {};
  const log = (msg) => context.log(msg);

  if (!email || typeof email !== 'string') {
    return {
      status: 400,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Email is required' }),
    };
  }

  const trimmedEmail = email.trim().toLowerCase();

  if (!isValidEmail(trimmedEmail)) {
    return {
      status: 400,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Invalid email address' }),
    };
  }

  const recaptchaSecretKey = process.env.RECAPTCHA_SECRET_KEY;
  if (recaptchaSecretKey) {
    try {
      const recaptchaResult = await verifyRecaptcha(
        recaptchaToken,
        recaptchaSecretKey,
        'newsletter_subscribe',
        log
      );

      if (!recaptchaResult.success) {
        context.log.warn(
          'Newsletter subscribe: reCAPTCHA verification failed:',
          recaptchaResult.error
        );
        return {
          status: 400,
          headers: corsHeaders,
          body: JSON.stringify({
            error: 'Failed to verify reCAPTCHA. Please try again.',
          }),
        };
      }
    } catch (err) {
      if (isTimeoutError(err)) {
        context.log.error(
          `Newsletter subscribe timed out calling ${err.label} after ${err.timeoutMs} ms`
        );
        return {
          status: 504,
          headers: corsHeaders,
          body: JSON.stringify({
            error: 'The request timed out. Please try again.',
          }),
        };
      }

      context.log.error(
        'Newsletter subscribe: reCAPTCHA verification error:',
        err
      );
      return {
        status: 500,
        headers: corsHeaders,
        body: JSON.stringify({
          error: 'Failed to verify reCAPTCHA. Please try again.',
        }),
      };
    }
  } else {
    context.log.warn(
      'Newsletter subscribe: RECAPTCHA_SECRET_KEY not configured, skipping verification.'
    );
  }

  const tenantId = process.env.ENTRAID_TENANT_ID;
  const clientId = process.env.ENTRAID_SP_APP_REGISTRATION_CLIENT_ID;
  const clientSecret = process.env.ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET;
  const siteId = process.env.SHAREPOINT_SITE_ID;
  const listId = process.env.SHAREPOINT_LIST_ID;

  if (!tenantId || !clientId || !clientSecret || !siteId || !listId) {
    context.log.error(
      'Missing required environment variables for SharePoint integration'
    );
    return {
      status: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Server configuration error' }),
    };
  }

  try {
    const accessToken = await getAccessToken(
      tenantId,
      clientId,
      clientSecret,
      log
    );
    const existing = await findExistingRows(
      accessToken,
      siteId,
      listId,
      trimmedEmail,
      log
    );

    if (existing.length > 0) {
      // Already on the list. A returning subscriber who unsubscribed earlier
      // is reactivated (the unsubscribe keeps the row); nothing new is created.
      const statusField = process.env.SHAREPOINT_STATUS_FIELD || 'Status';
      let reactivated = 0;
      for (const item of existing) {
        // Case-insensitive, like Fluxline Books, so a hand-typed value counts.
        const status = String(item.fields?.[statusField] ?? '')
          .trim()
          .toLowerCase();
        if (status !== 'unsubscribed') continue;
        await reactivateRow(accessToken, siteId, listId, item.id, log);
        reactivated += 1;
      }
      context.log(
        reactivated > 0
          ? `Newsletter subscription reactivated (${reactivated} row${reactivated === 1 ? '' : 's'}) for: ${trimmedEmail}`
          : `Newsletter subscription already exists for: ${trimmedEmail}`
      );
    } else {
      await addEmailToSharePoint(
        accessToken,
        siteId,
        listId,
        trimmedEmail,
        log
      );
      context.log(`Newsletter subscription added for: ${trimmedEmail}`);
    }

    return {
      status: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Subscribed successfully' }),
    };
  } catch (err) {
    if (isTimeoutError(err)) {
      context.log.error(
        `Newsletter subscribe timed out calling ${err.label} after ${err.timeoutMs} ms`
      );
      return {
        status: 504,
        headers: corsHeaders,
        body: JSON.stringify({
          error: 'The request timed out. Please try again.',
        }),
      };
    }

    context.log.error('Newsletter subscribe error:', err.message);
    return {
      status: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Failed to subscribe. Please try again.' }),
    };
  }
};
