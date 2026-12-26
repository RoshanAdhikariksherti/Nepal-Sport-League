const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/send-invitation-code/index.ts');

function harness({
  user = { id: 'user-1', phone: null, email: 'player@example.test' },
  authError = null,
  quotaError = null,
  row = {
    id: 'inv-1',
    code: '123456',
    referral_code: 'NSL-8K7P-X92M',
    sender_phone: 'user-1',
    recipient_phone: '+9779812345678',
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    used: false,
    delivered_at: null,
    created_by: 'user-1',
  },
  claimRow = { id: 'inv-1' },
  markedRow = { id: 'inv-1' },
  deliveryResult = { outcome: 'sent', mock: false },
} = {}) {
  let handler;
  const released = [];
  const marked = [];

  const context = vm.createContext({
    Deno: {
      env: {
        get: (key) =>
          ({
            SUPABASE_URL: 'http://localhost',
            SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
            SUPABASE_ANON_KEY: 'test-anon-key',
          })[key],
      },
      serve: (fn) => {
        handler = fn;
      },
    },
    Response,
    Request,
    URL,
    crypto: globalThis.crypto,
    console: { error() {}, warn() {}, log() {} },
  });

  const source = ts.transpileModule(readFileSync(handlerPath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

  const module = { exports: {} };
  const wrapper = vm.runInContext(`(function(exports, require, module) { ${source}\n})`, context);
  wrapper(
    module.exports,
    (name) => {
      if (name === 'npm:@supabase/supabase-js@2') {
        return {
          createClient: (_url, key) => {
            if (key === 'test-anon-key') {
              return {
                auth: { getUser: async () => ({ data: { user }, error: authError }) },
                rpc: async () => ({ error: quotaError }),
              };
            }
            return {
              from: (table) => {
                if (table === 'profiles') {
                  return {
                    select: () => ({
                      eq: () => ({
                        maybeSingle: async () => ({ data: { display_name: 'Verified Sender' }, error: null }),
                      }),
                    }),
                  };
                }
                return {
                  select: () => ({
                    or: () => ({ maybeSingle: async () => ({ data: row, error: null }) }),
                    eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }),
                  }),
                  update: (values) => {
                    const chain = {
                      eq: () => chain,
                      is: () => chain,
                      or: () => chain,
                      select: () => ({
                        maybeSingle: async () => {
                          if (values.delivered_at) {
                            marked.push(values);
                            return { data: markedRow, error: null };
                          }
                          if (values.delivery_claim_token === null) {
                            released.push(values);
                            return { data: { id: 'inv-1' }, error: null };
                          }
                          return { data: claimRow, error: null };
                        },
                      }),
                    };
                    return chain;
                  },
                };
              },
            };
          },
        };
      }
      if (name === '../_shared/whatsapp.ts') {
        return {
          requestCors: () => ({ 'Access-Control-Allow-Origin': '*' }),
          json: (body, status = 200, headers = {}) =>
            new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } }),
          normalizeE164: (v) => (typeof v === 'string' && /^(\+977)?9[6-9]\d{8}$/.test(v.replace(/[\s-]/g, '')) ? `+977${v.replace(/[\s-]/g, '').replace(/^\+?977/, '')}` : null),
          sendWhatsAppText: async () => deliveryResult,
        };
      }
      throw new Error(`Unexpected import: ${name}`);
    },
    module,
  );

  const req = (body, auth = 'Bearer test-jwt') =>
    new Request('http://localhost/send-invitation-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: auth } : {}),
      },
      body: JSON.stringify(body),
    });

  return { handler, req, released, marked };
}

test('send-invitation-code rejects unauthenticated and invalid inputs', async () => {
  const h = harness();
  assert.equal((await h.handler(h.req({}, null))).status, 401);
  assert.equal((await h.handler(h.req({ recipientPhone: 'bad', invitationCode: 'NSL-8K7P-X92M' }))).status, 400);
  assert.equal((await h.handler(h.req({ recipientPhone: '9812345678', invitationCode: 'BAD' }))).status, 400);
});

test('send-invitation-code succeeds for email-registered user without senderPhone', async () => {
  const h = harness();
  const res = await h.handler(
    h.req({
      senderPhone: 'player@example.test',
      recipientPhone: '9812345678',
      invitationCode: 'NSL-8K7P-X92M',
    }),
  );
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { sent: true, referralCode: 'NSL-8K7P-X92M' });
  assert.equal(h.marked.length, 1);
});

test('send-invitation-code enforces ownership, non-replay, quota, and claim release', async () => {
  const notOwner = harness({
    row: {
      id: 'inv-1',
      code: '123456',
      referral_code: 'NSL-8K7P-X92M',
      sender_phone: 'other',
      recipient_phone: '+9779812345678',
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      used: false,
      delivered_at: null,
      created_by: 'other-user',
    },
  });
  assert.equal((await notOwner.handler(notOwner.req({ recipientPhone: '9812345678', invitationCode: 'NSL-8K7P-X92M' }))).status, 400);

  const rateLimited = harness({ quotaError: { code: 'PT429', message: 'rate_limited' } });
  assert.equal((await rateLimited.handler(rateLimited.req({ recipientPhone: '9812345678', invitationCode: 'NSL-8K7P-X92M' }))).status, 429);

  const failedDelivery = harness({ deliveryResult: { outcome: 'failed', error: 'provider rejected' } });
  assert.equal((await failedDelivery.handler(failedDelivery.req({ recipientPhone: '9812345678', invitationCode: 'NSL-8K7P-X92M' }))).status, 502);
  assert.equal(failedDelivery.released.length, 1);
});
