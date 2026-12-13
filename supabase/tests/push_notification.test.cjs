const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/send-push-notification/index.ts');
const callerId = 'caller-user';
const otherId = 'other-user';
const serviceKey = 'test-service-role';

function harness({ isAdmin = false, fetch: providerFetch = async () => Response.json({ data: [{ status: 'ok' }] }), settings = [], tokens = [{ id: 'device-1', user_id: callerId, token: 'ExponentPushToken[test]', platform: 'ios' }] } = {}) {
  const events = [];
  const requests = [];
  let handler;
  const adminClient = {
    from(table) {
      return {
        select() { return this; },
        in(_column, ids) {
          events.push(`select:${table}:${ids.join(',')}`);
          return Promise.resolve({ data: table === 'user_settings' ? settings : tokens, error: null });
        },
        delete() { return this; },
      };
    },
  };
  const callerClient = {
    auth: { getUser: async () => ({ data: { user: { id: callerId } }, error: null }) },
    rpc: async (name) => { events.push(`rpc:${name}`); return { data: isAdmin, error: null }; },
  };
  const context = vm.createContext({
    Deno: { env: { get: (key) => ({ SUPABASE_URL: 'http://localhost', SUPABASE_SERVICE_ROLE_KEY: serviceKey, SUPABASE_ANON_KEY: 'test-anon' })[key] }, serve: (fn) => { handler = fn; } },
    console: { error: (...args) => events.push(`log:${args[0]}`), warn() {}, log() {} },
    Response, Request, AbortSignal,
    fetch: async (...args) => { requests.push(args); return providerFetch(...args); },
  });
  const source = ts.transpileModule(readFileSync(handlerPath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  const wrapper = vm.runInContext(`(function(exports, require, module) { ${source}\n})`, context);
  wrapper(module.exports, (name) => {
    assert.equal(name, 'npm:@supabase/supabase-js@2');
    return { createClient: (_url, key) => key === serviceKey ? adminClient : callerClient };
  }, module);
  const request = (ids = [callerId], authorization = 'Bearer user-jwt') => new Request('http://localhost/push', {
    method: 'POST', headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_ids: ids, title: 'Test notification', body: 'Test body' }),
  });
  return { handler, events, requests, request };
}

test('push rejects a service-role bearer before creating clients', async () => {
  const h = harness();
  const response = await h.handler(h.request([callerId], `Bearer ${serviceKey}`));
  assert.equal(response.status, 401);
  assert.deepEqual(h.events, []);
  assert.equal(h.requests.length, 0);
});

test('push rejects non-admin delivery to another user before service-role reads', async () => {
  const h = harness();
  const response = await h.handler(h.request([otherId]));
  assert.equal(response.status, 403);
  assert.deepEqual(h.events, ['rpc:am_i_platform_admin']);
  assert.equal(h.requests.length, 0);
});

test('push reports provider HTTP errors as delivery failures', async () => {
  const h = harness({ fetch: async () => new Response('provider down', { status: 503 }) });
  const response = await h.handler(h.request());
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'push_delivery_failed' });
});

test('push reports transport and payload errors as delivery failures', async () => {
  for (const providerFetch of [async () => { throw new Error('offline'); }, async () => Response.json({ data: [] })]) {
    const h = harness({ fetch: providerFetch });
    const response = await h.handler(h.request());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'push_delivery_failed' });
  }
});

test('push reports success only after Expo accepts a ticket', async () => {
  const h = harness();
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sent: true, sentCount: 1, totalAttempted: 1, prunedInvalidTokens: 0 });
});
