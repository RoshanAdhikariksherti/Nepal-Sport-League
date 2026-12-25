const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/welcome-email/index.ts');
const securityPath = resolve(__dirname, '../functions/_shared/security.ts');
const privateBody = 'provider response contains secret test key and owner@example.test';

function transpile(filePath) {
  return ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
}

function harness({
  user = { email: 'owner@example.test', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: { full_name: 'Test Player' } },
  authError = null,
  providerResponse = Response.json({ id: 'email-test' }),
  providerError = null,
} = {}) {
  const events = [];
  const requests = [];
  let handler;
  const env = {
    SUPABASE_URL: 'http://localhost',
    SUPABASE_ANON_KEY: 'test-anon',
    RESEND_API_KEY: 'test-resend-secret',
    WELCOME_EMAIL_FROM: 'NSL <test@example.test>',
    ALLOWED_ORIGINS: 'https://nepalsportleague.com',
  };
  const context = vm.createContext({
    Deno: {
      env: { get: (key) => env[key] },
      serve: (fn) => { handler = fn; },
    },
    console: { error: (...args) => events.push(args), warn() {}, log() {} },
    Response,
    Request,
    URL,
    AbortSignal,
    fetch: async (...args) => {
      requests.push(args);
      if (providerError) throw providerError;
      return providerResponse;
    },
  });

  const execMod = (filePath, requireFn) => {
    const mod = { exports: {} };
    vm.runInContext(`(function(exports, require, module) { ${transpile(filePath)}\n})`, context)(mod.exports, requireFn, mod);
    return mod.exports;
  };

  const securityMod = execMod(securityPath, (name) => {
    throw new Error(`Unexpected import in _shared/security.ts: ${name}`);
  });

  execMod(handlerPath, (name) => {
    if (name === 'npm:@supabase/supabase-js@2') {
      return { createClient: () => ({ auth: { getUser: async () => ({ data: { user }, error: authError }) } }) };
    }
    if (name === '../_shared/security.ts') return securityMod;
    throw new Error(`Unexpected import in welcome-email: ${name}`);
  });

  const request = (authorization = 'Bearer test-user-jwt', extraHeaders = {}) => new Request('http://localhost/welcome-email', {
    method: 'POST',
    headers: { ...(authorization ? { Authorization: authorization } : {}), ...extraHeaders },
  });
  return { handler, events, requests, request };
}

test('welcome email requires a verified caller before delivery', async () => {
  for (const [harnessOptions, expectedStatus] of [
    [{ user: { email: 'owner@example.test', email_confirmed_at: null } }, 409],
    [{ authError: { message: 'invalid jwt' }, user: null }, 401],
  ]) {
    const h = harness(harnessOptions);
    const response = await h.handler(h.request());
    assert.equal(response.status, expectedStatus);
    assert.equal(h.requests.length, 0);
  }
});

test('welcome email does not disclose provider response details in logs', async () => {
  const h = harness({ providerResponse: new Response(privateBody, { status: 400 }) });
  const response = await h.handler(h.request());
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'email_delivery_failed' });
  assert.equal(JSON.stringify(h.events).includes(privateBody), false);
});

test('welcome email escapes user metadata before placing it in HTML', async () => {
  const h = harness({ user: { email: 'owner@example.test', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: { full_name: '<script>alert("x")</script> &' } } });
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  const mail = JSON.parse(h.requests[0][1].body);
  assert.equal(mail.to[0], 'owner@example.test');
  assert.equal(mail.html.includes('<script>'), false);
  assert.equal(mail.html.includes('&lt;script&gt;'), true);
});

test('welcome email requires a user bearer token and POST method', async () => {
  const h = harness();
  const missing = await h.handler(h.request(null));
  assert.equal(missing.status, 401);
  const get = await h.handler(new Request('http://localhost/welcome-email', { method: 'GET', headers: { Authorization: 'Bearer test-user-jwt' } }));
  assert.equal(get.status, 405);
  assert.equal(h.requests.length, 0);
});

test('welcome email returns 502 on provider timeout or network error', async () => {
  const h = harness({ providerError: new Error('network timeout') });
  const response = await h.handler(h.request());
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'email_delivery_failed' });
});

test('welcome email enforces CORS origin allowlist without wildcard', async () => {
  const h = harness();
  const allowed = await h.handler(new Request('http://localhost/welcome-email', {
    method: 'OPTIONS',
    headers: { Origin: 'https://nepalsportleague.com' },
  }));
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://nepalsportleague.com');

  const blocked = await h.handler(h.request('Bearer test-user-jwt', { Origin: 'https://evil.example' }));
  assert.equal(blocked.status, 403);
  assert.deepEqual(await blocked.json(), { error: 'origin_not_allowed' });
  assert.equal(h.requests.length, 0);
});
