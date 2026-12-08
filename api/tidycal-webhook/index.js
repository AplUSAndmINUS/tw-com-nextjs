/**
 * Azure Function: TidyCal Webhook Handler
 *
 * Receives booking confirmation events from TidyCal and updates the
 * corresponding SharePoint lead item (the same list /api/leads writes to)
 * with the TidyCal booking ID, so /api/lead-status can report when a
 * visitor has actually finished scheduling (#448).
 *
 * Required Environment Variables (shared with /api/leads):
 * - ENTRAID_SP_APP_REGISTRATION_CLIENT_ID      — Entra ID app registration client ID
 * - ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET  — Entra ID app registration client secret
 * - ENTRAID_TENANT_ID                          — Azure AD tenant ID (GUID format)
 * - SHAREPOINT_SITE_ID                         — SharePoint site ID (GUID format)
 * - LEADS_LIST_ID                              — SharePoint list ID for consultation leads
 *
 * Optional Environment Variables:
 * - TIDYCAL_WEBHOOK_SECRET  — HMAC-SHA256 secret for verifying TidyCal webhook signatures
 *
 * POST /api/tidycal-webhook
 * TidyCal sends a JSON payload with booking details. Expected fields used:
 * booking.id, booking.contact.email (or booking.email).
 *
 * Webhook registration: Register this endpoint URL in TidyCal → Settings →
 * Webhooks. This has to be done by hand in the TidyCal dashboard — there is
 * no API to register it.
 */

'use strict';

const crypto = require('crypto');
const { request, isTimeoutError } = require('../httpClient');

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-TidyCal-Signature',
};

const newRequestId = () => crypto.randomBytes(8).toString('hex');

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Doubles single quotes so an email is safe to embed in an OData filter. */
const escapeODataString = (value) => String(value).replace(/'/g, "''");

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
 * Finds the most recent lead item matching the given email address.
 */
async function findLeadByEmail(token, siteId, listId, email, log) {
  if (!isValidEmail(email)) {
    throw new Error(`Invalid email address format: ${email}`);
  }
  const filter = encodeURIComponent(
    `fields/Email eq '${escapeODataString(email)}'`
  );
  const path =
    `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items` +
    `?$filter=${filter}&$orderby=createdDateTime desc&$top=1&$select=id,webUrl`;

  const { statusCode, text: responseBody } = await request(path, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    label: 'Graph list item search',
    log,
  });

  if (statusCode !== 200) {
    throw new Error(`SharePoint search failed (HTTP ${statusCode})`);
  }

  const result = JSON.parse(responseBody);
  const items = result.value || [];
  return items.length > 0 ? items[0] : null;
}

/** PATCHes a SharePoint list item's fields. Idempotent — safe to retry. */
async function updateSharePointItem(token, siteId, listId, itemId, fields, log) {
  const body = JSON.stringify({ fields });

  const { statusCode, text: responseBody } = await request(
    `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}/items/${itemId}/fields`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body,
      label: 'Graph list item update',
      log,
    }
  );

  if (statusCode >= 200 && statusCode < 300) {
    try {
      return JSON.parse(responseBody);
    } catch {
      return {};
    }
  }
  throw new Error(`Graph API PATCH error ${statusCode}: ${responseBody}`);
}

/**
 * Verifies the TidyCal webhook HMAC-SHA256 signature if a secret is
 * configured. TidyCal sends it in the X-TidyCal-Signature header as
 * `sha256=<hex-digest>`. Without rawBody, verification cannot safely
 * proceed against a reconstructed body, so it is treated as a failure.
 */
function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret) return true; // skip verification if not configured
  if (!signatureHeader || !rawBody) return false;

  const expected =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  try {
    return crypto.timingSafeEqual(
      Buffer.from(signatureHeader),
      Buffer.from(expected)
    );
  } catch {
    return false;
  }
}

/**
 * Extracts booking details from a TidyCal webhook payload.
 * {
 *   event: "booking.created" | "booking.cancelled" | ...,
 *   booking: { id: number, contact: { email, name }, starts_at, ... }
 * }
 */
function extractBookingDetails(payload) {
  const booking = payload.booking || payload;
  const contact = booking.contact || {};
  const rawId = booking.id != null ? booking.id : booking.booking_id;

  return {
    bookingId: rawId != null ? String(rawId) : '',
    email: contact.email || booking.email || '',
    eventType: payload.event || 'booking.created',
  };
}

// Signature verification needs the exact bytes TidyCal signed, not a
// re-stringified copy of the parsed body (whitespace/key-order could
// differ). The classic Node.js Functions runtime exposes those original
// bytes as `req.rawBody` even though it also pre-parses JSON into
// `req.body` — fall back to the other shapes only for runtimes that don't
// provide it.
async function readRawBody(req) {
  if (typeof req.rawBody === 'string') return req.rawBody;
  return typeof req.body === 'string' ? req.body : ((await req.text?.()) ?? '');
}

module.exports = async function (context, req) {
  const requestId = newRequestId();
  const log = (msg) => context.log(`[TidyCal][${requestId}] ${msg}`);
  const logWarn = (msg) => context.log.warn(`[TidyCal][${requestId}] ${msg}`);
  const logError = (msg) => context.log.error(`[TidyCal][${requestId}] ${msg}`);

  if (req.method === 'OPTIONS') {
    context.res = { status: 204, headers: CORS_HEADERS, body: '' };
    return;
  }

  if (req.method !== 'POST') {
    context.res = {
      status: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
    return;
  }

  const webhookSecret = process.env.TIDYCAL_WEBHOOK_SECRET;
  const signatureHeader = req.headers['x-tidycal-signature'] || '';
  const rawBody = await readRawBody(req);

  if (webhookSecret && !rawBody) {
    logWarn('rawBody unavailable — cannot verify signature');
    context.res = {
      status: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Unable to verify webhook signature.' }),
    };
    return;
  }

  if (!verifyWebhookSignature(rawBody, signatureHeader, webhookSecret)) {
    logWarn('invalid or missing signature — rejected');
    context.res = {
      status: 401,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Invalid webhook signature.' }),
    };
    return;
  }

  let payload;
  try {
    payload = rawBody ? JSON.parse(rawBody) : req.body;
  } catch {
    payload = null;
  }

  if (!payload || typeof payload !== 'object') {
    context.res = {
      status: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Invalid payload.' }),
    };
    return;
  }

  const { bookingId, email, eventType } = extractBookingDetails(payload);
  log(`received — event: ${eventType}, bookingId: ${bookingId}, email: ${email}`);

  if (eventType && !eventType.includes('created') && !eventType.includes('confirmed')) {
    log(`event type "${eventType}" not handled — returning 200`);
    context.res = {
      status: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ received: true }),
    };
    return;
  }

  if (!email) {
    logWarn('no email in payload — cannot match lead');
    context.res = {
      status: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'No email address in webhook payload.' }),
    };
    return;
  }

  const clientId = process.env.ENTRAID_SP_APP_REGISTRATION_CLIENT_ID;
  const clientSecret = process.env.ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET;
  const tenantId = process.env.ENTRAID_TENANT_ID;
  const siteId = process.env.SHAREPOINT_SITE_ID;
  const listId = process.env.LEADS_LIST_ID;

  if (!clientId || !clientSecret || !tenantId || !siteId || !listId) {
    logWarn('SharePoint env vars not configured — accepted without updating');
    context.res = {
      status: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ received: true }),
    };
    return;
  }

  try {
    const token = await getGraphToken(tenantId, clientId, clientSecret, log);
    const item = await findLeadByEmail(token, siteId, listId, email, log);

    if (!item) {
      logWarn(`no lead found for email ${email}`);
      // Still 200 — TidyCal should not retry delivery for an unmatched lead.
      context.res = {
        status: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ received: true, matched: false }),
      };
      return;
    }

    if (bookingId) {
      await updateSharePointItem(
        token,
        siteId,
        listId,
        item.id,
        { TidyCalBookingID: bookingId },
        log
      );
    }

    log(`updated SharePoint item ${item.id} — bookingId: ${bookingId}`);
    context.res = {
      status: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ received: true, matched: true, itemId: item.id }),
    };
  } catch (error) {
    logError(`SharePoint update failed — ${error.message}`);
    // Both are 5xx, so TidyCal retries delivery either way; the update is
    // idempotent. 504 specifically for a timeout, per CLAUDE.md §19, so a
    // slow Graph call is distinguishable from a real application failure.
    if (isTimeoutError(error)) {
      logError(`timed out calling ${error.label} after ${error.timeoutMs} ms`);
      context.res = {
        status: 504,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Timed out updating lead record. Will retry.' }),
      };
      return;
    }
    context.res = {
      status: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Failed to update lead record. Will retry.' }),
    };
  }
};

module.exports.isValidEmail = isValidEmail;
module.exports.escapeODataString = escapeODataString;
module.exports.verifyWebhookSignature = verifyWebhookSignature;
module.exports.extractBookingDetails = extractBookingDetails;
