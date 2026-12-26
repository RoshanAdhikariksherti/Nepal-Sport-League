const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/send-referral-invitation/index.ts');

function harness({
  user = { id: 'user-1' },
  authError = null,
  quotaError = null,
  rpcData = { id: 'inv-1', referral_code: 'NSL-8K7P-X92M' },
  rpcError = null,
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
                rpc: async (fn) => {
                  if (fn === 'claim_invitation_delivery_quota') return { error: quotaError };
                  if (fn === 'create_referral_invitation') return { data: rpcData, error: rpcError };
                  throw new Error(`Unexpected RPC: ${fn}`);
                },
              };
            }
            return {
              from: (table) => {
                if (table === 'profiles') {
                  return {
                    select: () => ({
                      eq: () => ({
                        maybeSingle: async () => ({ data: { display_name: 'Roshan' }, error: null }),
                      }),
                    }),
                  };
                }
                return {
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
    new Request('http://localhost/send-referral-invitation', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: auth } : {}),
      },
      body: JSON.stringify(body),
    });

  return { handler, req, released, marked };
}

test('send-referral-invitation rejects unauthenticated and invalid phone', async () => {
  const h = harness();
  assert.equal((await h.handler(h.req({ recipientPhone: '9812345678' }, null))).status, 401);
  assert.equal((await h.handler(h.req({ recipientPhone: 'invalid' }))).status, 400);
});

test('send-referral-invitation creates referral, delivers, and stamps delivered_at', async () => {
  const h = harness();
  const res = await h.handler(h.req({ recipientPhone: '9812345678' }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { sent: true, referralCode: 'NSL-8K7P-X92M' });
  assert.equal(h.marked.length, 1);
});

test('send-referral-invitation maps RPC rate limits, self-invites, and releases claim on failure', async () => {
  const rpcLimited = harness({ rpcError: { code: 'PT429', message: 'rate_limited' } });
  assert.equal((await rpcLimited.handler(rpcLimited.req({ recipientPhone: '9812345678' }))).status, 429);

  const selfInvite = harness({ rpcError: { message: 'self_invitation_forbidden' } });
  const selfRes = await selfInvite.handler(selfInvite.req({ recipientPhone: '9812345678' }));
  assert.equal(selfRes.status, 400);
  assert.deepEqual(await selfRes.json(), { error: 'You cannot invite your own phone number.' });

  const failedDelivery = harness({ deliveryResult: { outcome: 'failed', error: 'WhatsApp rejected' } });
  assert.equal((await failedDelivery.handler(failedDelivery.req({ recipientPhone: '9812345678' }))).status, 502);
  assert.equal(failedDelivery.released.length, 1);
});
