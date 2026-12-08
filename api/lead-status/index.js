/**
 * Azure Function: Lead Booking Status API
 *
 * Read-only polling endpoint the booking flow uses to learn when TidyCal's
 * booking-confirmation webhook (api/tidycal-webhook) has landed, so
 * "I've Scheduled My Time" can stay disabled until the visitor has actually
 * finished scheduling in the embedded calendar (#448).
 *
 * Required Environment Variables (shared with /api/leads):
 * - ENTRAID_SP_APP_REGISTRATION_CLIENT_ID      — Entra ID app registration client ID
 * - ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET  — Entra ID app registration client secret
 * - ENTRAID_TENANT_ID                          — Azure AD tenant ID (GUID format)
 * - SHAREPOINT_SITE_ID                         — SharePoint site ID (GUID format)
 * - LEADS_LIST_ID                              — SharePoint list ID for consultation leads
 *
 * Optional Environment Variables:
 * - LEAD_ALLOWED_ORIGINS                — Comma-separated allowed browser origins (shared with /api/leads)
 * - LEAD_STATUS_RATE_LIMIT_WINDOW_MS     — Rate-limit window in ms (default: 300000)
 * - LEAD_STATUS_RATE_LIMIT_MAX_REQUESTS  — Max requests per IP per window (default: 60)
 *
 * GET /api/lead-status?itemId=<SharePoint list item id>
 * Response: { confirmed: boolean }
 *
 * Polling is keyed by the opaque SharePoint item ID /api/leads returns on
 * creation, not by email — an email address is guessable/known ahead of
 * time, and a polling endpoint keyed on it would let anyone learn whether
 * an arbitrary address has a booking. The item ID is returned only to the
 * browser that submitted that exact lead.
 *
 * Security: only ever returns a boolean — never booking or contact details —
 * and applies the same origin allowlisting and rate-limiting shape as /api/leads.
 */

'use strict';

const crypto = require('crypto');
const { request, isTimeoutError } = require('../httpClient');

const CORS_BASE_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  Vary: 'Origin',
};

const DEFAULT_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 60;
const leadStatusRateLimitStore = new Map();

const newRequestId = () => crypto.randomBytes(8).toString('hex');

// SharePoint list item IDs are short decimal strings in practice, but this
// also guards against anything unsafe reaching a Graph URL path segment.
const isValidItemId = (itemId) => /^[A-Za-z0-9_-]{1,64}$/.test(itemId);

const normalizeOrigin = (origin) =>
  String(origin || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();

const parseAllowedOrigins = () =>
  String(process.env.LEAD_ALLOWED_ORIGINS || '')
    .split(',')
    .map(normalizeOrigin)
    .filter((origin) => origin.length > 0);

const getCorsHeaders = (origin, allowedOrigins) => {
  const normalizedOrigin = normalizeOrigin(origin);
  const canReflectOrigin =
    normalizedOrigin &&
    (allowedOrigins.length === 0 || allowedOrigins.includes(normalizedOrigin));

  return {
    ...CORS_BASE_HEADERS,
    'Access-Control-Allow-Origin': canReflectOrigin ? normalizedOrigin : 'null',
  };
};

const isAllowedOrigin = (origin, allowedOrigins) => {
  if (allowedOrigins.length === 0) return true;
  const normalizedOrigin = normalizeOrigin(origin);
  return Boolean(normalizedOrigin) && allowedOrigins.includes(normalizedOrigin);
};

const getClientIp = (req) => {
  const xForwardedFor = req.headers['x-forwarded-for'];
  if (xForwardedFor) return xForwardedFor.split(',')[0].trim();
  const clientIp = req.headers['x-client-ip'] || req.headers['x-real-ip'];
  return clientIp ? clientIp.trim() : 'unknown';
};

const takeRateLimitToken = (ipAddress) => {
  const windowMs = Number(process.env.LEAD_STATUS_RATE_LIMIT_WINDOW_MS);
  const maxRequests = Number(process.env.LEAD_STATUS_RATE_LIMIT_MAX_REQUESTS);
  const effectiveWindowMs =
    Number.isFinite(windowMs) && windowMs > 0
      ? windowMs
      : DEFAULT_RATE_LIMIT_WINDOW_MS;
  const effectiveMaxRequests =
    Number.isFinite(maxRequests) && maxRequests > 0
      ? maxRequests
      : DEFAULT_RATE_LIMIT_MAX_REQUESTS;
  const key = ipAddress || 'unknown';
  const now = Date.now();
  const existing = leadStatusRateLimitStore.get(key);

  if (!existing || now >= existing.resetTime) {
    leadStatusRateLimitStore.set(key, {
      count: 1,
      resetTime: now + effectiveWindowMs,
    });
    return {
      allowed: true,
      retryAfterSeconds: Math.ceil(effectiveWindowMs / 1000),
    };
  }

  if (existing.count >= effectiveMaxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((existing.resetTime - now) / 1000)
      ),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((existing.resetTime - now) / 1000)
    ),
  };
};

async function getGraphToken(tenantId, clientId, clientSecret, log) {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
  }).toString();

  const { statusCode, text: responseBody } = await request(
    `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      label: 'Entra ID token endpoint',
      log,
    }
  );

  if (statusCode >= 200 && statusCode < 300) {
    try {
      const parsed = JSON.parse(responseBody);
      if (parsed.access_token) return parsed.access_token;
    } catch (err) {
      throw new Error(`Failed to parse Graph token response: ${err.message}`);
    }
  }
  throw new Error(`Failed to obtain Graph token (HTTP ${statusCode})`);
}

/**
 * Looks up the lead by its SharePoint item ID and reports whether TidyCal's
 * webhook has recorded a booking ID against it. A missing item (wrong ID,
 * or not found) reports unconfirmed rather than erroring.
 */
async function isBookingConfirmed(token, siteId, listId, itemId, log) {
  const expand = encodeURIComponent('fields($select=TidyCalBookingID)');
  const path =
    `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items/${encodeURIComponent(itemId)}` +
    `?$expand=${expand}`;

  const { statusCode, text: responseBody } = await request(path, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    label: 'Graph list item lookup',
    log,
  });

  if (statusCode === 404) return false;
  if (statusCode !== 200) {
    throw new Error(`SharePoint lookup failed (HTTP ${statusCode})`);
  }

  const item = JSON.parse(responseBody);
  return Boolean(item && item.fields && item.fields.TidyCalBookingID);
}

module.exports = async function (context, req) {
  const requestId = newRequestId();
  const log = (msg) => context.log(`[${requestId}] ${msg}`);
  const logWarn = (msg) => context.log.warn(`[${requestId}] ${msg}`);
  const logError = (msg) => context.log.error(`[${requestId}] ${msg}`);

  const origin = req.headers.origin || req.headers.Origin || '';
  const allowedOrigins = parseAllowedOrigins();
  const corsHeaders = getCorsHeaders(origin, allowedOrigins);

  if (req.method === 'OPTIONS') {
    if (!isAllowedOrigin(origin, allowedOrigins)) {
      context.res = {
        status: 403,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Forbidden origin' }),
      };
      return;
    }
    context.res = { status: 204, headers: corsHeaders, body: '' };
    return;
  }

  if (req.method !== 'GET') {
    context.res = {
      status: 405,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
    return;
  }

  if (!isAllowedOrigin(origin, allowedOrigins)) {
    logWarn(`rejected — origin not allowed (${origin || 'missing'})`);
    context.res = {
      status: 403,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Forbidden origin' }),
    };
    return;
  }

  const clientIp = getClientIp(req);
  const rateLimit = takeRateLimitToken(clientIp);
  if (!rateLimit.allowed) {
    logWarn(`rate limit exceeded for IP ${clientIp}`);
    context.res = {
      status: 429,
      headers: { ...corsHeaders, 'Retry-After': String(rateLimit.retryAfterSeconds) },
      body: JSON.stringify({
        error: 'Too Many Requests',
        retryAfter: rateLimit.retryAfterSeconds,
      }),
    };
    return;
  }

  const itemId = (req.query && req.query.itemId) || '';
  if (!itemId || !isValidItemId(itemId)) {
    context.res = {
      status: 400,
      headers: corsHeaders,
      body: JSON.stringify({
        error: 'A valid itemId query parameter is required.',
        requestId,
      }),
    };
    return;
  }

  const clientId = process.env.ENTRAID_SP_APP_REGISTRATION_CLIENT_ID;
  const clientSecret = process.env.ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET;
  const tenantId = process.env.ENTRAID_TENANT_ID;
  const siteId = process.env.SHAREPOINT_SITE_ID;
  const listId = process.env.LEADS_LIST_ID;

  if (!clientId || !clientSecret || !tenantId || !siteId || !listId) {
    logWarn('SharePoint env vars not configured — reporting unconfirmed');
    context.res = {
      status: 200,
      headers: corsHeaders,
      body: JSON.stringify({ confirmed: false, requestId }),
    };
    return;
  }

  try {
    const token = await getGraphToken(tenantId, clientId, clientSecret, log);
    const confirmed = await isBookingConfirmed(token, siteId, listId, itemId, log);
    context.res = {
      status: 200,
      headers: corsHeaders,
      body: JSON.stringify({ confirmed, requestId }),
    };
  } catch (error) {
    logError(`lookup failed — ${error.message}`);
    if (isTimeoutError(error)) {
      logError(`timed out calling ${error.label} after ${error.timeoutMs} ms`);
    }
    // Report unconfirmed rather than erroring — the client's own timeout is
    // the real safety valve, and this keeps a transient Graph hiccup from
    // surfacing as a scary error mid-booking.
    context.res = {
      status: 200,
      headers: corsHeaders,
      body: JSON.stringify({ confirmed: false, requestId }),
    };
  }
};

module.exports.isValidItemId = isValidItemId;
module.exports.normalizeOrigin = normalizeOrigin;
module.exports.isAllowedOrigin = isAllowedOrigin;
