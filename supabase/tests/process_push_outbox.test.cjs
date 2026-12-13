const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/process-push-outbox/index.ts');
const serviceKey = 'test-service-role';
const row = {
  id: 'outbox-1',
  user_id: 'user-1',
  kind: 'chat_message',
  title: 'New message',
  body: 'Hello',
  data: { conversation_id: 'conversation-1' },
  attempts: 0,
  claim_token: 'claim-1',
};

function harness({
  rows = [row],
  tokens = [{ user_id: 'user-1', token: 'ExponentPushToken[test]' }],
  settings = [{ user_id: 'user-1', notify_push: true, notify_chat: true }],
  claimError = null,
  claimData = null,
  tokenError = null,
  settingsError = null,
  updateError = null,
  fetch: providerFetch = async () => Response.json({ data: [{ status: 'ok' }] }),
} = {}) {
  const events = [];
  const requests = [];
  let handler;

  const client = {
    async rpc(name, args) {
      events.push(`rpc:${name}:${JSON.stringify(args)}`);
      if (claimError) return { data: null, error: claimError };
      return {
        data: claimData ?? rows.map(({ id, claim_token }) => ({ id, claim_token })),
        error: null,
      };
    },
    from(table) {
      let operation = 'select';
      let payload = null;
      let filter = null;
      const builder = {
        select(columns) { events.push(`select:${table}:${columns}`); return this; },
        in(column, values) {
          events.push(`in:${table}:${column}:${values.join(',')}`);
          return this;
        },
        eq(column, value) {
          filter = { ...filter, [column]: value };
          events.push(`eq:${table}:${column}:${value}`);
          return this;
        },
        update(value) { operation = 'update'; payload = value; events.push(`update:${table}:${JSON.stringify(value)}`); return this; },
        delete() { operation = 'delete'; events.push(`delete:${table}`); return this; },
        order() { return this; },
        limit() { return this; },
        then(resolve, reject) {
          let result;
          if (table === 'notification_outbox' && operation === 'select') {
            result = { data: rows, error: null };
          } else if (table === 'device_tokens' && operation === 'select') {
            result = { data: tokens, error: tokenError };
          } else if (table === 'user_settings' && operation === 'select') {
            result = { data: settings, error: settingsError };
          } else if (operation === 'update') {
            events.push(`persist:${table}:${filter?.value}:${JSON.stringify(payload)}`);
            result = { data: updateError ? null : [{ id: filter?.id }], error: updateError };
          } else if (operation === 'delete') {
            events.push(`prune:${table}:${filter?.value}`);
            result = { data: null, error: null };
          } else {
            result = { data: null, error: new Error(`Unexpected query: ${table}:${operation}`) };
          }
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return builder;
    },
  };

  const context = vm.createContext({
    Deno: {
      env: {
        get: (key) => ({
          SUPABASE_URL: 'http://localhost',
          SUPABASE_SERVICE_ROLE_KEY: serviceKey,
          PUSH_OUTBOX_CRON_SECRET: 'test-cron-secret',
        })[key],
      },
      serve: (fn) => { handler = fn; },
    },
    console: { error: (...args) => events.push(`log:${args[0]}`), warn() {}, log() {} },
    Response,
    Request,
    AbortSignal,
    fetch: async (...args) => {
      requests.push(args);
      return providerFetch(...args);
    },
  });
  const source = ts.transpileModule(readFileSync(handlerPath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  const wrapper = vm.runInContext(`(function(exports, require, module) { ${source}\n})`, context);
  wrapper(module.exports, (name) => {
    assert.equal(name, 'npm:@supabase/supabase-js@2');
    return { createClient: () => client };
  }, module);

  const request = (authorization = `Bearer ${serviceKey}`) => new Request('http://localhost/process', {
    method: 'POST',
    headers: { Authorization: authorization },
  });
  return { handler, events, requests, request };
}

test('outbox worker rejects requests without the configured secret before database access', async () => {
  const h = harness();
  const response = await h.handler(h.request('Bearer invalid'));
  assert.equal(response.status, 401);
  assert.deepEqual(h.events, []);
  assert.equal(h.requests.length, 0);
});

test('outbox claim failures fail closed without sending', async () => {
  const h = harness({ claimError: { code: 'XX000' } });
  const response = await h.handler(h.request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'outbox_claim_failed' });
  assert.equal(h.requests.length, 0);
});

test('worker claims rows and reads registered device_tokens before successful delivery', async () => {
  const h = harness();
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { processed: 1, sent: 1, skipped: 0, failed: 0 });
  assert.ok(h.events.some((event) => event.startsWith('rpc:claim_notification_outbox:')));
  assert.ok(h.events.some((event) => event.startsWith('select:device_tokens:')));
  assert.ok(!h.events.some((event) => event.includes('push_tokens')));
  assert.ok(h.events.some((event) => event.includes('"status":"sent"')));
  assert.equal(h.requests.length, 1);
});

test('worker records provider failures for retry and clears the claim lease', async () => {
  const h = harness({ fetch: async () => new Response('unavailable', { status: 503 }) });
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { processed: 1, sent: 0, skipped: 0, failed: 1 });
  assert.ok(h.events.some((event) => event.includes('"status":"pending"')));
  assert.ok(h.events.some((event) => event.includes('"attempts":1')));
  assert.ok(h.events.some((event) => event.includes('"claimed_at":null')));
  assert.equal(h.requests.length, 1);
});

test('worker respects push and chat notification preferences', async () => {
  const h = harness({ settings: [{ user_id: 'user-1', notify_push: true, notify_chat: false }] });
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { processed: 1, sent: 0, skipped: 1, failed: 0 });
  assert.equal(h.requests.length, 0);
  assert.ok(h.events.some((event) => event.includes('"status":"skipped"')));
});

test('worker prunes DeviceNotRegistered rows from device_tokens', async () => {
  const h = harness({
    fetch: async () => Response.json({ data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] }),
  });
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { processed: 1, sent: 0, skipped: 0, failed: 1 });
  assert.ok(h.events.some((event) => event.startsWith('prune:device_tokens:')));
  assert.ok(h.events.some((event) => event.includes('expo_ticket_rejected')));
});

test('stale worker does not send a row after another worker reclaims its lease', async () => {
  const h = harness({
    rows: [{ ...row, claim_token: 'new-claim' }],
    claimData: [{ id: row.id, claim_token: 'expired-claim' }],
  });
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { processed: 0, sent: 0, skipped: 0, failed: 0 });
  assert.equal(h.requests.length, 0);
  assert.ok(!h.events.some((event) => event.startsWith('persist:notification_outbox:')));
});

test('worker does not mark outbox rows complete when preference reads fail', async () => {
  const h = harness({ tokenError: { code: 'XX000' } });
  const response = await h.handler(h.request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'notification_configuration_read_failed' });
  assert.equal(h.requests.length, 0);
  assert.ok(!h.events.some((event) => event.startsWith('persist:notification_outbox:')));
});

test('worker schedules exponential backoff on retry and marks failed on third attempt', async () => {
  const firstFail = harness({
    rows: [{ ...row, attempts: 0 }],
    fetch: async () => new Response('unavailable', { status: 503 }),
  });
  await firstFail.handler(firstFail.request());
  const firstPersist = firstFail.events.find((e) => e.startsWith('persist:notification_outbox:'));
  assert.ok(firstPersist && firstPersist.includes('"status":"pending"') && firstPersist.includes('"next_attempt_at":"'));

  const thirdFail = harness({
    rows: [{ ...row, attempts: 2 }],
    fetch: async () => new Response('unavailable', { status: 503 }),
  });
  await thirdFail.handler(thirdFail.request());
  const thirdPersist = thirdFail.events.find((e) => e.startsWith('persist:notification_outbox:'));
  assert.ok(thirdPersist && thirdPersist.includes('"status":"failed"') && thirdPersist.includes('"next_attempt_at":null'));
});

test('worker sends Android high priority and default channelId on Expo messages', async () => {
  const h = harness();
  const res = await h.handler(h.request());
  assert.equal(res.status, 200);
  const sentMessages = JSON.parse(h.requests[0][1].body);
  assert.equal(sentMessages[0].priority, 'high');
  assert.equal(sentMessages[0].channelId, 'default');
});
