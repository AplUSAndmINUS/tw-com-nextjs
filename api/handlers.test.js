'use strict';

/**
 * End-to-end tests for the Azure Function handlers.
 *
 * These drive the real handlers — not the http client in isolation — against a
 * stubbed upstream, covering:
 *
 *   - the timeout handling added in #133 / #135: an upstream that accepts the
 *     connection and then goes silent used to hang the invocation until the
 *     Functions host killed it, and must now surface as 504;
 *   - the OData filter escaping from #131, which the move from https.request()
 *     to fetch() must not regress.
 *
 * Run with: node --test api/
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const subscribe = require('./subscribe');
const unsubscribe = require('./unsubscribe');
const contact = require('./contact');
const health = require('./health');
const { resetNewsletterRateLimitStore } = require('./newsletterRateLimit');

/**
 * Shrinks the timeout and backoff budget so these tests finish in milliseconds
 * rather than the 5 s x 3 attempts the handlers use in production. The retry
 * count is left at its default of 2 — the attempt-count assertion below
 * depends on it.
 */
const FAST_HTTP_ENV = {
  API_HTTP_TIMEOUT_MS: '20',
  API_HTTP_RETRY_BASE_DELAY_MS: '1',
};

const SHAREPOINT_ENV = {
  ...FAST_HTTP_ENV,
  ENTRAID_TENANT_ID: 'tenant-id',
  ENTRAID_SP_APP_REGISTRATION_CLIENT_ID: 'client-id',
  ENTRAID_SP_APP_REGISTRATION_CLIENT_SECRET: 'client-secret',
  SHAREPOINT_SITE_ID: 'site-id',
  SHAREPOINT_LIST_ID: 'list-id',
};

const CONTACT_ENV = {
  ...FAST_HTTP_ENV,
  SMTP2GO_API_KEY: 'api-key',
  CONTACT_FROM_EMAIL: 'from@terencewaters.com',
  CONTACT_TO_EMAIL: 'to@terencewaters.com',
};

/**
 * Installs env vars for one test and restores the previous values after.
 * @param {object} vars
 * @returns {() => void} restore
 */
function withEnv(vars) {
  const previous = Object.entries(vars).map(([k, v]) => [k, process.env[k]]);
  for (const [k, v] of Object.entries(vars)) {
    process.env[k] = v;
  }
  return () => {
    for (const [k, v] of previous) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
}

/**
 * Stubs global fetch with an upstream that never answers, so every attempt
 * trips the client's timeout.
 * @returns {{ callCount: () => number; restore: () => void }}
 */
function stubHangingUpstream() {
  const original = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (_url, opts) => {
    calls += 1;
    return new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        const err = new Error('This operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };

  return {
    callCount: () => calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

function createContext() {
  const logs = [];
  const log = (...args) => logs.push(args.join(' '));
  log.warn = (...args) => logs.push(args.join(' '));
  log.error = (...args) => logs.push(args.join(' '));
  return { log, logs };
}

function newsletterRequest(ip) {
  return {
    method: 'POST',
    headers: {
      origin: 'https://terencewaters.com',
      'x-forwarded-for': ip,
    },
    body: { email: 'reader@example.com' },
  };
}

function isEntraTokenUrl(url) {
  try {
    return new URL(String(url)).hostname === 'login.microsoftonline.com';
  } catch {
    return false;
  }
}

test.beforeEach(() => {
  resetNewsletterRateLimitStore();
});

test('subscribe returns 504 when the upstream never responds', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const upstream = stubHangingUpstream();
  const context = createContext();

  try {
    const res = await subscribe(context, newsletterRequest('203.0.113.1'));

    assert.equal(res.status, 504, 'a hung upstream must surface as 504');
    assert.match(JSON.parse(res.body).error, /timed out/i);
    assert.ok(
      context.logs.some((l) => /timed out/i.test(l)),
      `expected a timeout log, got: ${JSON.stringify(context.logs)}`
    );
  } finally {
    upstream.restore();
    restoreEnv();
  }
});

test('subscribe retries the timed-out token call before giving up', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const upstream = stubHangingUpstream();
  const context = createContext();

  try {
    await subscribe(context, newsletterRequest('203.0.113.2'));

    assert.equal(
      upstream.callCount(),
      3,
      'the default of 2 retries means 3 attempts against the token endpoint'
    );
    assert.ok(
      context.logs.some((l) => l.includes('attempt 1/3')),
      'retry logs should carry the attempt number'
    );
  } finally {
    upstream.restore();
    restoreEnv();
  }
});

test('unsubscribe returns 504 when the upstream never responds', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const upstream = stubHangingUpstream();
  const context = createContext();

  try {
    const res = await unsubscribe(context, newsletterRequest('203.0.113.3'));

    assert.equal(res.status, 504);
    assert.match(JSON.parse(res.body).error, /timed out/i);
  } finally {
    upstream.restore();
    restoreEnv();
  }
});

/**
 * Stubs fetch for the unsubscribe path: an Entra token, a list lookup that
 * returns `items`, and a PATCH that answers `patchStatus`. Records every
 * Graph call so a test can assert what was (and was not) sent.
 */
function stubUnsubscribeGraph(items, patchStatus = 200) {
  const original = globalThis.fetch;
  const calls = [];

  globalThis.fetch = (url, opts = {}) => {
    const target = String(url);
    const reply = (status, body) =>
      Promise.resolve({
        status,
        headers: new Headers(),
        text: async () => JSON.stringify(body),
      });

    if (isEntraTokenUrl(target)) {
      return reply(200, { access_token: 'token' });
    }

    const method = opts.method || 'GET';
    calls.push({ method, url: target, body: opts.body });
    if (method === 'GET') return reply(200, { value: items });
    return reply(patchStatus, {});
  };

  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

test('unsubscribe marks the row Unsubscribed with a timestamp and never deletes it', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubUnsubscribeGraph([{ id: '7', fields: {} }]);

  try {
    const res = await unsubscribe(
      createContext(),
      newsletterRequest('203.0.113.20')
    );

    assert.equal(res.status, 200);
    assert.equal(
      graph.calls.some((c) => c.method === 'DELETE'),
      false
    );
    const patch = graph.calls.find((c) => c.method === 'PATCH');
    assert.ok(patch.url.endsWith('/items/7/fields'));
    const sent = JSON.parse(patch.body);
    assert.equal(sent.Status, 'Unsubscribed');
    assert.equal(Number.isNaN(Date.parse(sent.UnsubscribedAt)), false);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('unsubscribe marks every duplicate row and skips one already unsubscribed', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubUnsubscribeGraph([
    { id: '1', fields: {} },
    { id: '2', fields: { Status: 'Unsubscribed' } },
    { id: '3', fields: {} },
  ]);

  try {
    const res = await unsubscribe(
      createContext(),
      newsletterRequest('203.0.113.21')
    );

    assert.equal(res.status, 200);
    const patched = graph.calls
      .filter((c) => c.method === 'PATCH')
      .map((c) => c.url.split('/items/')[1].split('/')[0]);
    assert.deepEqual(patched, ['1', '3']);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('unsubscribe still answers 200 when the email is not on the list', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubUnsubscribeGraph([]);

  try {
    const res = await unsubscribe(
      createContext(),
      newsletterRequest('203.0.113.22')
    );

    assert.equal(res.status, 200);
    assert.equal(
      graph.calls.some((c) => c.method === 'PATCH'),
      false
    );
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('unsubscribe answers 500 when SharePoint rejects the update', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubUnsubscribeGraph([{ id: '7', fields: {} }], 400);

  try {
    const res = await unsubscribe(
      createContext(),
      newsletterRequest('203.0.113.23')
    );

    assert.equal(res.status, 500);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

/**
 * Stubs fetch for the subscribe path: an Entra token, a lookup that returns
 * `items`, a 200 PATCH and a 201 POST. Records every Graph call.
 */
function stubSubscribeGraph(
  items,
  { getStatus = 200, patchStatus = 200 } = {}
) {
  const original = globalThis.fetch;
  const calls = [];

  globalThis.fetch = (url, opts = {}) => {
    const target = String(url);
    const reply = (status, body) =>
      Promise.resolve({
        status,
        headers: new Headers(),
        text: async () => JSON.stringify(body),
      });

    if (isEntraTokenUrl(target)) return reply(200, { access_token: 'token' });

    const method = opts.method || 'GET';
    calls.push({ method, url: target, body: opts.body });
    if (method === 'GET') return reply(getStatus, { value: items });
    if (method === 'PATCH') return reply(patchStatus, {});
    return reply(201, { id: '42' });
  };

  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

test('subscribe reactivates a returning subscriber instead of adding a second row', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubSubscribeGraph([
    {
      id: '7',
      fields: { Status: 'Unsubscribed', UnsubscribedAt: '2026-12-01' },
    },
  ]);

  try {
    const res = await subscribe(
      createContext(),
      newsletterRequest('203.0.113.30')
    );

    assert.equal(res.status, 200);
    assert.equal(
      graph.calls.some((c) => c.method === 'POST'),
      false
    );
    const patch = graph.calls.find((c) => c.method === 'PATCH');
    assert.ok(patch.url.endsWith('/items/7/fields'));
    assert.deepEqual(JSON.parse(patch.body), {
      Status: null,
      UnsubscribedAt: null,
    });
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('subscribe does nothing when the reader is already subscribed', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubSubscribeGraph([{ id: '7', fields: {} }]);

  try {
    const res = await subscribe(
      createContext(),
      newsletterRequest('203.0.113.31')
    );

    assert.equal(res.status, 200);
    assert.equal(
      graph.calls.some((c) => c.method === 'POST' || c.method === 'PATCH'),
      false
    );
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('subscribe reactivates lowercase and duplicate unsubscribed rows only', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubSubscribeGraph([
    { id: '1', fields: { Status: ' unsubscribed ' } },
    { id: '2', fields: {} },
    { id: '3', fields: { Status: 'Unsubscribed' } },
  ]);

  try {
    const res = await subscribe(
      createContext(),
      newsletterRequest('203.0.113.32')
    );

    assert.equal(res.status, 200);
    const patched = graph.calls
      .filter((c) => c.method === 'PATCH')
      .map((c) => c.url.split('/items/')[1].split('/')[0]);
    assert.deepEqual(patched, ['1', '3']);
    assert.equal(
      graph.calls.some((c) => c.method === 'POST'),
      false
    );
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('subscribe answers 500 when the list lookup fails', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubSubscribeGraph([], { getStatus: 500 });

  try {
    const res = await subscribe(
      createContext(),
      newsletterRequest('203.0.113.33')
    );

    assert.equal(res.status, 500);
    assert.equal(
      graph.calls.some((c) => c.method === 'POST'),
      false
    );
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('subscribe answers 500 when reactivating the row fails', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubSubscribeGraph(
    [{ id: '7', fields: { Status: 'Unsubscribed' } }],
    { patchStatus: 400 }
  );

  try {
    const res = await subscribe(
      createContext(),
      newsletterRequest('203.0.113.34')
    );

    assert.equal(res.status, 500);
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('unsubscribe skips a hand-typed lowercase "unsubscribed" row', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const graph = stubUnsubscribeGraph([
    { id: '7', fields: { Status: 'unsubscribed' } },
  ]);

  try {
    const res = await unsubscribe(
      createContext(),
      newsletterRequest('203.0.113.35')
    );

    assert.equal(res.status, 200);
    assert.equal(
      graph.calls.some((c) => c.method === 'PATCH'),
      false
    );
  } finally {
    graph.restore();
    restoreEnv();
  }
});

test('contact returns 504 when SMTP2Go never responds', async () => {
  const restoreEnv = withEnv(CONTACT_ENV);
  const upstream = stubHangingUpstream();
  const context = createContext();

  try {
    // No RECAPTCHA_SECRET_KEY, so verification is skipped and the first
    // outbound call is the SMTP2Go send itself.
    const previousRecaptcha = process.env.RECAPTCHA_SECRET_KEY;
    delete process.env.RECAPTCHA_SECRET_KEY;

    const res = await contact(context, {
      method: 'POST',
      headers: { origin: 'https://terencewaters.com' },
      body: JSON.stringify({
        name: 'Ada',
        email: 'ada@example.com',
        message: 'Hello there',
      }),
    });

    if (previousRecaptcha !== undefined) {
      process.env.RECAPTCHA_SECRET_KEY = previousRecaptcha;
    }

    assert.equal(res.status, 504);
    assert.match(JSON.parse(res.body).error, /timed out/i);
  } finally {
    upstream.restore();
    restoreEnv();
  }
});

test('health returns ok when Graph and SharePoint are reachable', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const original = globalThis.fetch;
  const context = createContext();

  globalThis.fetch = async (url) => ({
    status: 200,
    headers: new Headers(),
    text: async () =>
      isEntraTokenUrl(url)
        ? JSON.stringify({ access_token: 'token' })
        : JSON.stringify({ id: 'list-id' }),
  });

  try {
    const res = await health(context, { method: 'GET', headers: {} });
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(res.body).status, 'ok');
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});

test('health returns 503 when SharePoint is unreachable', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const original = globalThis.fetch;
  const context = createContext();

  globalThis.fetch = async (url) => ({
    status: isEntraTokenUrl(url) ? 200 : 503,
    headers: new Headers(),
    text: async () =>
      isEntraTokenUrl(url)
        ? JSON.stringify({ access_token: 'token' })
        : JSON.stringify({ error: { message: 'Service unavailable' } }),
  });

  try {
    const res = await health(context, { method: 'GET', headers: {} });
    assert.equal(res.status, 503);
    assert.equal(JSON.parse(res.body).error, 'SharePoint unreachable');
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});

test('health does not retry token calls and surfaces a timeout as 503', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const upstream = stubHangingUpstream();
  const context = createContext();

  try {
    const res = await health(context, { method: 'GET', headers: {} });
    assert.equal(upstream.callCount(), 1, 'health checks should not retry');
    assert.equal(res.status, 503);
    assert.ok(
      context.logs.some((l) => /timed out/i.test(l)),
      `expected timeout log, got: ${JSON.stringify(context.logs)}`
    );
  } finally {
    upstream.restore();
    restoreEnv();
  }
});

// --- write safety: a retry must not duplicate a committed write ---

test('subscribe does not retry the list-item POST, so a slow Graph cannot double-subscribe', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const original = globalThis.fetch;
  const context = createContext();
  let creates = 0;

  // Graph answers the token call, then accepts the create and goes silent —
  // the case where the row is most likely already committed.
  globalThis.fetch = (url, opts) => {
    const target = String(url);

    if (target.includes('login.microsoftonline.com')) {
      return Promise.resolve({
        status: 200,
        headers: new Headers(),
        text: async () => JSON.stringify({ access_token: 'token' }),
      });
    }

    // The exists-check finds nobody, so the handler goes on to create.
    if ((opts.method || 'GET') === 'GET') {
      return Promise.resolve({
        status: 200,
        headers: new Headers(),
        text: async () => JSON.stringify({ value: [] }),
      });
    }

    creates += 1;
    return new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        const err = new Error('This operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };

  try {
    const res = await subscribe(context, newsletterRequest('203.0.113.7'));

    assert.equal(creates, 1, 'the create POST must be attempted exactly once');
    assert.equal(
      res.status,
      504,
      'and the timeout must surface, not a false 200'
    );
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});

test('contact does not retry the SMTP2Go send, so a slow upstream cannot double-send', async () => {
  const restoreEnv = withEnv(CONTACT_ENV);
  const original = globalThis.fetch;
  const previousRecaptcha = process.env.RECAPTCHA_SECRET_KEY;
  delete process.env.RECAPTCHA_SECRET_KEY;
  const context = createContext();
  let sends = 0;

  globalThis.fetch = (_url, opts) => {
    sends += 1;
    return new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        const err = new Error('This operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };

  try {
    const res = await contact(context, {
      method: 'POST',
      headers: { origin: 'https://terencewaters.com' },
      body: JSON.stringify({
        name: 'Ada',
        email: 'ada@example.com',
        message: 'Hello there',
      }),
    });

    assert.equal(sends, 1, 'the recipient must not get a second copy');
    assert.equal(res.status, 504);
  } finally {
    globalThis.fetch = original;
    if (previousRecaptcha !== undefined) {
      process.env.RECAPTCHA_SECRET_KEY = previousRecaptcha;
    }
    restoreEnv();
  }
});

test('unsubscribe retries a timed-out PATCH safely and reports success', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const original = globalThis.fetch;
  const context = createContext();
  const bodies = [];
  let patches = 0;

  globalThis.fetch = (url, opts = {}) => {
    const target = String(url);

    if (target.includes('login.microsoftonline.com')) {
      return Promise.resolve({
        status: 200,
        headers: new Headers(),
        text: async () => JSON.stringify({ access_token: 'token' }),
      });
    }

    if (target.includes('$filter=')) {
      return Promise.resolve({
        status: 200,
        headers: new Headers(),
        text: async () => JSON.stringify({ value: [{ id: '7', fields: {} }] }),
      });
    }

    patches += 1;
    bodies.push(opts.body);

    // First PATCH lands but stalls; the retry writes the same values again.
    if (patches === 1) {
      return new Promise((_resolve, reject) => {
        opts.signal.addEventListener('abort', () => {
          const err = new Error('This operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }

    return Promise.resolve({
      status: 200,
      headers: new Headers(),
      text: async () => '{}',
    });
  };

  try {
    const res = await unsubscribe(context, newsletterRequest('203.0.113.8'));

    assert.equal(
      patches,
      2,
      'the PATCH is idempotent (same values), so retrying it is fine'
    );
    assert.equal(bodies[0], bodies[1], 'a retry must send the same timestamp');
    assert.equal(res.status, 200);
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});

test('contact does not retry the reCAPTCHA verify, since the token is single-use', async () => {
  // Google consumes the token, then stalls. A retry would verify an already
  // spent token and get {'error-codes': ['timeout-or-duplicate']} — a
  // definitive failure that would be reported as the user's captcha failing.
  const restoreEnv = withEnv({
    ...CONTACT_ENV,
    RECAPTCHA_SECRET_KEY: 'secret',
  });
  const original = globalThis.fetch;
  const context = createContext();
  let verifies = 0;

  globalThis.fetch = (url, opts) => {
    if (String(url).includes('recaptcha')) {
      verifies += 1;
      return new Promise((_resolve, reject) => {
        opts.signal.addEventListener('abort', () => {
          const err = new Error('This operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }

    throw new Error('SMTP2Go must not be reached when verification failed');
  };

  try {
    const res = await contact(context, {
      method: 'POST',
      headers: { origin: 'https://terencewaters.com' },
      body: JSON.stringify({
        name: 'Ada',
        email: 'ada@example.com',
        message: 'Hello there',
        recaptchaToken: 'token',
      }),
    });

    assert.equal(verifies, 1, 'the single-use token must be spent once');
    assert.equal(res.status, 504);
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});

test('contact still returns 400 for a genuine captcha failure', async () => {
  const restoreEnv = withEnv({
    ...CONTACT_ENV,
    RECAPTCHA_SECRET_KEY: 'secret',
  });
  const original = globalThis.fetch;
  const context = createContext();

  globalThis.fetch = async (url) => {
    if (String(url).includes('recaptcha')) {
      return {
        status: 200,
        headers: new Headers(),
        text: async () =>
          JSON.stringify({ success: false, 'error-codes': ['invalid-input'] }),
      };
    }

    throw new Error('SMTP2Go must not be reached when verification failed');
  };

  try {
    const res = await contact(context, {
      method: 'POST',
      headers: { origin: 'https://terencewaters.com' },
      body: JSON.stringify({
        name: 'Ada',
        email: 'ada@example.com',
        message: 'Hello there',
        recaptchaToken: 'token',
      }),
    });

    assert.equal(
      res.status,
      400,
      'a real captcha rejection is the user’s problem, not an outage'
    );
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});

test('contact returns 504, not 400, when reCAPTCHA times out', async () => {
  // A Google outage is not the user failing a captcha.
  const restoreEnv = withEnv({
    ...CONTACT_ENV,
    RECAPTCHA_SECRET_KEY: 'secret',
  });
  const upstream = stubHangingUpstream();
  const context = createContext();

  try {
    const res = await contact(context, {
      method: 'POST',
      headers: { origin: 'https://terencewaters.com' },
      body: JSON.stringify({
        name: 'Ada',
        email: 'ada@example.com',
        message: 'Hello there',
        recaptchaToken: 'token',
      }),
    });

    assert.equal(res.status, 504);
    assert.match(JSON.parse(res.body).error, /timed out/i);
  } finally {
    upstream.restore();
    restoreEnv();
  }
});

test('unsubscribe still escapes single quotes in the OData filter (#131)', async () => {
  const restoreEnv = withEnv({
    ...SHAREPOINT_ENV,
    SHAREPOINT_EMAIL_FIELD: 'Title',
  });
  const original = globalThis.fetch;
  const context = createContext();
  const requestedUrls = [];

  globalThis.fetch = async (url) => {
    const target = String(url);
    requestedUrls.push(target);

    if (target.includes('login.microsoftonline.com')) {
      return {
        status: 200,
        headers: new Headers(),
        text: async () => JSON.stringify({ access_token: 'token' }),
      };
    }

    // No match, so the handler stops after the lookup.
    return {
      status: 200,
      headers: new Headers(),
      text: async () => JSON.stringify({ value: [] }),
    };
  };

  try {
    // A quote is legal in an address (RFC 5321) and is the injection vector.
    const res = await unsubscribe(context, {
      method: 'POST',
      headers: {
        origin: 'https://terencewaters.com',
        'x-forwarded-for': '203.0.113.6',
      },
      body: { email: "o'hara@example.com" },
    });

    assert.equal(res.status, 200);

    const lookupUrl = requestedUrls.find((u) => u.includes('$filter='));
    assert.ok(lookupUrl, 'expected a list lookup request');

    // fetch percent-encodes ' as %27 in the query of an https URL, so decode
    // before asserting on the OData expression the server will actually parse.
    const filter = decodeURIComponent(
      new URL(lookupUrl).searchParams.get('$filter')
    );
    assert.equal(
      filter,
      "fields/Title eq 'o''hara@example.com'",
      'the quote must reach Graph doubled, not raw'
    );
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});

test('subscribe still returns 200 when the upstream answers', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const original = globalThis.fetch;
  const context = createContext();

  globalThis.fetch = async (url, opts = {}) => {
    const target = String(url);
    const reply = (status, body) => ({
      status,
      headers: new Headers(),
      text: async () => JSON.stringify(body),
    });

    if (target.includes('login.microsoftonline.com')) {
      return reply(200, { access_token: 'token' });
    }
    // Exists-check: nobody on the list yet, so the handler creates the row.
    if ((opts.method || 'GET') === 'GET') return reply(200, { value: [] });
    return reply(201, { id: '42' });
  };

  try {
    const res = await subscribe(context, newsletterRequest('203.0.113.4'));

    assert.equal(res.status, 200, 'the happy path must be unaffected');
    assert.equal(JSON.parse(res.body).message, 'Subscribed successfully');
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});

test('unsubscribe still returns 200 when the upstream answers', async () => {
  const restoreEnv = withEnv(SHAREPOINT_ENV);
  const original = globalThis.fetch;
  const context = createContext();

  globalThis.fetch = async (url) => {
    const target = String(url);

    if (target.includes('login.microsoftonline.com')) {
      return {
        status: 200,
        headers: new Headers(),
        text: async () => JSON.stringify({ access_token: 'token' }),
      };
    }

    // The lookup returns one matching item; the PATCH then returns 200.
    if (target.includes('$filter=')) {
      return {
        status: 200,
        headers: new Headers(),
        text: async () => JSON.stringify({ value: [{ id: '7', fields: {} }] }),
      };
    }

    return { status: 200, headers: new Headers(), text: async () => '{}' };
  };

  try {
    const res = await unsubscribe(context, newsletterRequest('203.0.113.5'));

    assert.equal(res.status, 200);
    assert.equal(JSON.parse(res.body).message, 'Unsubscribed successfully');
  } finally {
    globalThis.fetch = original;
    restoreEnv();
  }
});
