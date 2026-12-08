'use strict';

/**
 * Tests for the lead-status handler (#448): the booking flow polls this
 * while showing the TidyCal calendar, to learn when the webhook has
 * recorded a confirmed booking for the lead's email.
 *
 * Graph (Entra ID token + SharePoint list item search) is stubbed through
 * global fetch; nothing leaves the machine.
 *
 * Run with: node --test lead-status/lead-status.test.js (from api/), or `npm test`.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const leadStatus = require('./index');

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

function get(ip, email, headers = {}) {
  return {
    method: 'GET',
    headers: { origin: 'https://terencewaters.com', 'x-forwarded-for': ip, ...headers },
    query: email === undefined ? {} : { email },
  };
}

/** Stubs fetch: token → 200; item search → `search()`. */
function stubGraph(search) {
  const original = globalThis.fetch;
  globalThis.fetch = (url) => {
    const target = String(url);
    if (target.includes('login.microsoftonline.com')) {
      return Promise.resolve(
        new Response(JSON.stringify({ access_token: 'token' }), { status: 200 })
      );
    }
    return search(target);
  };
  return { restore: () => (globalThis.fetch = original) };
}

test('lead-status: missing or invalid email is a 400', async () => {
  const first = createContext();
  await leadStatus(first, get('198.51.200.1', undefined));
  assert.equal(first.res.status, 400);

  const second = createContext();
  await leadStatus(second, get('198.51.200.1', 'not-an-email'));
  assert.equal(second.res.status, 400);
});

test('lead-status: without SharePoint settings, reports unconfirmed (200)', async () => {
  const restoreEnv = withEnv(
    Object.fromEntries(Object.keys(GRAPH_ENV).map((k) => [k, undefined]))
  );
  try {
    const context = createContext();
    await leadStatus(context, get('198.51.200.2', 'ana@example.com'));
    assert.equal(context.res.status, 200);
    assert.equal(JSON.parse(context.res.body).confirmed, false);
  } finally {
    restoreEnv();
  }
});

test('lead-status: a matched item with TidyCalBookingID reports confirmed (200)', async () => {
  const restoreEnv = withEnv(GRAPH_ENV);
  const graph = stubGraph(() =>
    Promise.resolve(
      new Response(
        JSON.stringify({ value: [{ fields: { TidyCalBookingID: '12345' } }] }),
        { status: 200 }
      )
    )
  );
  try {
    const context = createContext();
    await leadStatus(context, get('198.51.200.3', 'ana@example.com'));
    assert.equal(context.res.status, 200);
    assert.equal(JSON.parse(context.res.body).confirmed, true);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('lead-status: a matched item without TidyCalBookingID reports unconfirmed (200)', async () => {
  const restoreEnv = withEnv(GRAPH_ENV);
  const graph = stubGraph(() =>
    Promise.resolve(new Response(JSON.stringify({ value: [{ fields: {} }] }), { status: 200 }))
  );
  try {
    const context = createContext();
    await leadStatus(context, get('198.51.200.4', 'ana@example.com'));
    assert.equal(JSON.parse(context.res.body).confirmed, false);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('lead-status: a Graph search failure reports unconfirmed rather than erroring (200)', async () => {
  const restoreEnv = withEnv(GRAPH_ENV);
  const graph = stubGraph(() =>
    Promise.resolve(new Response('server error', { status: 500 }))
  );
  try {
    const context = createContext();
    await leadStatus(context, get('198.51.200.5', 'ana@example.com'));
    assert.equal(context.res.status, 200);
    assert.equal(JSON.parse(context.res.body).confirmed, false);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('lead-status: a disallowed origin is refused (403), an allowed one passes preflight (204)', async () => {
  const restoreEnv = withEnv({
    LEAD_ALLOWED_ORIGINS: 'https://terencewaters.com,https://www.terencewaters.com',
  });
  try {
    const refused = createContext();
    await leadStatus(
      refused,
      get('198.51.200.6', 'ana@example.com', { origin: 'https://evil.example' })
    );
    assert.equal(refused.res.status, 403);

    const preflight = createContext();
    await leadStatus(preflight, {
      method: 'OPTIONS',
      headers: { origin: 'https://www.terencewaters.com/' },
    });
    assert.equal(preflight.res.status, 204);
    assert.equal(
      preflight.res.headers['Access-Control-Allow-Origin'],
      'https://www.terencewaters.com'
    );
  } finally {
    restoreEnv();
  }
});

test('lead-status: too many requests from one address is a 429 with Retry-After', async () => {
  const restoreEnv = withEnv({ LEAD_STATUS_RATE_LIMIT_MAX_REQUESTS: '1' });
  try {
    const first = createContext();
    await leadStatus(first, get('198.51.200.7', 'ana@example.com'));
    assert.equal(first.res.status, 200);

    const second = createContext();
    await leadStatus(second, get('198.51.200.7', 'ana@example.com'));
    assert.equal(second.res.status, 429);
    assert.ok(Number(second.res.headers['Retry-After']) > 0);
  } finally {
    restoreEnv();
  }
});

test('lead-status: only GET is allowed', async () => {
  const context = createContext();
  await leadStatus(context, { method: 'POST', headers: { 'x-forwarded-for': '198.51.200.8' } });
  assert.equal(context.res.status, 405);
});
