'use strict';

/**
 * Tests for the tidycal-webhook handler (#448): TidyCal calls this once a
 * visitor finishes scheduling, so lead-status can report the booking as
 * confirmed. Graph (Entra ID token + SharePoint search/update) is stubbed
 * through global fetch; nothing leaves the machine.
 *
 * Run with: node --test tidycal-webhook/tidycal-webhook.test.js (from api/),
 * or `npm test`.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const webhook = require('./index');
const { escapeODataString, verifyWebhookSignature, extractBookingDetails } = webhook;

const FAST_HTTP_ENV = {
  API_HTTP_TIMEOUT_MS: '20',
  API_HTTP_RETRY_BASE_DELAY_MS: '1',
};

const GRAPH_ENV = {
  ...FAST_HTTP_ENV,
  ENTRAID_TENANT_ID: 'tenant-id',
  ENTRAID_SP_APP_REGISTRATION_CLIENT_ID: 'client-id',
  ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET: 'client-secret',
  SHAREPOINT_SITE_ID: 'site-id',
  LEADS_LIST_ID: 'leads-list-id',
};

function withEnv(vars) {
  const previous = Object.entries(vars).map(([k]) => [k, process.env[k]]);
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return () => {
    for (const [k, v] of previous) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
}

function createContext() {
  const logs = [];
  const log = (...args) => logs.push(args.join(' '));
  log.warn = (...args) => logs.push(args.join(' '));
  log.error = (...args) => logs.push(args.join(' '));
  return { log, logs, res: undefined };
}

// Mirrors the real Azure Functions runtime: Content-Type: application/json
// pre-parses `body` into an object *and* exposes the original bytes as
// `rawBody` — this is what signature verification must read from (#448).
function post(body, headers = {}) {
  const rawBody = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    method: 'POST',
    headers: { ...headers },
    rawBody,
    body: JSON.parse(rawBody),
  };
}

/** Stubs fetch: token → 200; everything else → `graph(url, opts)`. */
function stubGraph(graph) {
  const original = globalThis.fetch;
  globalThis.fetch = (url, opts) => {
    const target = String(url);
    if (target.includes('login.microsoftonline.com')) {
      return Promise.resolve(
        new Response(JSON.stringify({ access_token: 'token' }), { status: 200 })
      );
    }
    return graph(target, opts);
  };
  return { restore: () => (globalThis.fetch = original) };
}

const bookingPayload = (overrides = {}) => ({
  event: 'booking.created',
  booking: {
    id: 456,
    contact: { email: 'ana@example.com', name: 'Ana Li' },
    ...overrides,
  },
});

// --- pure helpers ---

test('escapeODataString doubles single quotes', () => {
  assert.equal(escapeODataString("o'hara@example.com"), "o''hara@example.com");
  assert.equal(escapeODataString('ana@example.com'), 'ana@example.com');
});

test('verifyWebhookSignature: no secret configured always passes', () => {
  assert.equal(verifyWebhookSignature('{}', '', undefined), true);
});

test('verifyWebhookSignature: rejects a missing or wrong signature, accepts the right one', () => {
  const secret = 'shh';
  const body = JSON.stringify({ a: 1 });
  assert.equal(verifyWebhookSignature(body, '', secret), false);
  assert.equal(verifyWebhookSignature(body, 'sha256=deadbeef', secret), false);
  const good =
    'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(verifyWebhookSignature(body, good, secret), true);
});

test('extractBookingDetails reads id, email and event type from the TidyCal shape', () => {
  const details = extractBookingDetails(bookingPayload());
  assert.equal(details.bookingId, '456');
  assert.equal(details.email, 'ana@example.com');
  assert.equal(details.eventType, 'booking.created');
});

// --- handler ---

test('tidycal-webhook: a matched lead is updated with the booking ID (200)', async () => {
  const restoreEnv = withEnv(GRAPH_ENV);
  let patchedFields;
  const graph = stubGraph((url, opts) => {
    if (opts.method === 'GET') {
      return Promise.resolve(
        new Response(JSON.stringify({ value: [{ id: '7', webUrl: 'https://sp/item/7' }] }), {
          status: 200,
        })
      );
    }
    patchedFields = JSON.parse(opts.body).fields;
    return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
  });
  const context = createContext();
  try {
    await webhook(context, post(bookingPayload()));
    assert.equal(context.res.status, 200);
    const body = JSON.parse(context.res.body);
    assert.equal(body.matched, true);
    assert.equal(patchedFields.TidyCalBookingID, '456');
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('tidycal-webhook: a SharePoint update that never answers surfaces as 504 (CLAUDE.md §19)', async () => {
  const restoreEnv = withEnv(GRAPH_ENV);
  const graph = stubGraph((url, opts) => {
    if (opts.method === 'GET') {
      return Promise.resolve(
        new Response(JSON.stringify({ value: [{ id: '7', webUrl: 'https://sp/item/7' }] }), {
          status: 200,
        })
      );
    }
    return new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        const err = new Error('This operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  });
  const context = createContext();
  try {
    await webhook(context, post(bookingPayload()));
    assert.equal(context.res.status, 504);
    assert.match(JSON.parse(context.res.body).error, /timed out/i);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('tidycal-webhook: no matching lead is still a 200 (matched: false)', async () => {
  const restoreEnv = withEnv(GRAPH_ENV);
  const graph = stubGraph(() =>
    Promise.resolve(new Response(JSON.stringify({ value: [] }), { status: 200 }))
  );
  const context = createContext();
  try {
    await webhook(context, post(bookingPayload()));
    assert.equal(context.res.status, 200);
    assert.equal(JSON.parse(context.res.body).matched, false);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('tidycal-webhook: an unhandled event type is a 200 with no Graph calls', async () => {
  const restoreEnv = withEnv(GRAPH_ENV);
  let called = false;
  const graph = stubGraph(() => {
    called = true;
    return Promise.resolve(new Response('{}', { status: 200 }));
  });
  const context = createContext();
  try {
    await webhook(
      context,
      post({ event: 'booking.cancelled', booking: { id: 1, contact: { email: 'a@b.com' } } })
    );
    assert.equal(context.res.status, 200);
    assert.equal(called, false, 'an unhandled event type never reaches Graph');
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('tidycal-webhook: missing email is a 400', async () => {
  const context = createContext();
  await webhook(context, post({ event: 'booking.created', booking: { id: 1 } }));
  assert.equal(context.res.status, 400);
});

test('tidycal-webhook: without SharePoint settings, accepted without updating (200)', async () => {
  const restoreEnv = withEnv(
    Object.fromEntries(Object.keys(GRAPH_ENV).map((k) => [k, undefined]))
  );
  const context = createContext();
  try {
    await webhook(context, post(bookingPayload()));
    assert.equal(context.res.status, 200);
    assert.equal(JSON.parse(context.res.body).received, true);
  } finally {
    restoreEnv();
  }
});

test('tidycal-webhook: a configured secret rejects a bad signature (401)', async () => {
  const restoreEnv = withEnv({ TIDYCAL_WEBHOOK_SECRET: 'shh' });
  const context = createContext();
  try {
    await webhook(context, post(bookingPayload(), { 'x-tidycal-signature': 'sha256=bad' }));
    assert.equal(context.res.status, 401);
  } finally {
    restoreEnv();
  }
});

test('tidycal-webhook: a configured secret accepts a correct signature', async () => {
  const restoreEnv = withEnv({
    ...Object.fromEntries(Object.keys(GRAPH_ENV).map((k) => [k, undefined])),
    TIDYCAL_WEBHOOK_SECRET: 'shh',
  });
  const body = JSON.stringify(bookingPayload());
  const signature =
    'sha256=' + crypto.createHmac('sha256', 'shh').update(body).digest('hex');
  const context = createContext();
  try {
    await webhook(context, post(body, { 'x-tidycal-signature': signature }));
    // No SharePoint config: accepted (200), but not rejected for the signature.
    assert.equal(context.res.status, 200);
  } finally {
    restoreEnv();
  }
});

test('tidycal-webhook: only POST is allowed, OPTIONS preflights with 204', async () => {
  const methodNotAllowed = createContext();
  await webhook(methodNotAllowed, { method: 'GET', headers: {} });
  assert.equal(methodNotAllowed.res.status, 405);

  const preflight = createContext();
  await webhook(preflight, { method: 'OPTIONS', headers: {} });
  assert.equal(preflight.res.status, 204);
});
