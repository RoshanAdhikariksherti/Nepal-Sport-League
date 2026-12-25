const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createHmac, webcrypto } = require('node:crypto');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/verify-ground-payment/index.ts');
const SECRET = 'test-webhook-secret-123';
const VALID_BOOKING_ID = '11111111-1111-4111-8111-111111111111';

function sign(payload, secret = SECRET) {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

function harness({
  env = {
    PAYMENTS_ENABLED: 'true',
    PAYMENT_WEBHOOK_SECRET: SECRET,
    SUPABASE_URL: 'http://localhost',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
  },
  rpcResult = { data: 'confirmed', error: null },
} = {}) {
  const calls = [];
  let handler;
  const adminClient = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return rpcResult;
    },
  };
  const context = vm.createContext({
    Deno: { env: { get: (key) => env[key] }, serve: (fn) => { handler = fn; } },
    crypto: webcrypto,
    TextEncoder,
    Uint8Array,
    Response,
    Request,
    console: { error() {}, warn() {}, log() {} },
  });
  const source = ts.transpileModule(readFileSync(handlerPath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  const wrapper = vm.runInContext(`(function(exports, require, module) { ${source}\n})`, context);
  wrapper(mod.exports, (name) => {
    assert.equal(name, 'npm:@supabase/supabase-js@2');
    return { createClient: () => adminClient };
  }, mod);
  return { handler, calls };
}

test('verify-ground-payment rejects non-POST methods', async () => {
  const h = harness();
  const res = await h.handler(new Request('http://localhost/verify', { method: 'GET' }));
  assert.equal(res.status, 405);
  assert.equal(h.calls.length, 0);
});

test('verify-ground-payment fails closed with 503 payments_disabled when PAYMENTS_ENABLED is unset or false (P0-04)', async () => {
  const body = JSON.stringify({ booking_id: VALID_BOOKING_ID, provider: 'esewa', external_ref: 'ref-disabled', amount_npr: 1500 });
  for (const flag of [undefined, 'false', '0', '1']) {
    const env = {
      PAYMENT_WEBHOOK_SECRET: SECRET,
      SUPABASE_URL: 'http://localhost',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
      ...(flag !== undefined ? { PAYMENTS_ENABLED: flag } : {}),
    };
    const h = harness({ env });
    const res = await h.handler(new Request('http://localhost/verify', {
      method: 'POST',
      body,
      headers: { 'x-payment-signature': sign(body) },
    }));
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'payments_disabled' });
    assert.equal(h.calls.length, 0);
  }
});

test('verify-ground-payment fails closed when secrets are missing even if PAYMENTS_ENABLED=true', async () => {
  const h = harness({ env: { PAYMENTS_ENABLED: 'true' } });
  const res = await h.handler(new Request('http://localhost/verify', { method: 'POST', body: '{}' }));
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'service_not_configured' });
  assert.equal(h.calls.length, 0);
});

test('verify-ground-payment rejects oversized request body', async () => {
  const h = harness();
  const body = JSON.stringify({ pad: 'a'.repeat(17_000) });
  const res = await h.handler(new Request('http://localhost/verify', {
    method: 'POST',
    body,
    headers: { 'x-payment-signature': sign(body) },
  }));
  assert.equal(res.status, 413);
  assert.equal(h.calls.length, 0);
});

test('verify-ground-payment rejects missing or invalid HMAC signature', async () => {
  const h = harness();
  const body = JSON.stringify({ booking_id: VALID_BOOKING_ID, provider: 'esewa', external_ref: 'ref-123', amount_npr: 1500 });
  const res1 = await h.handler(new Request('http://localhost/verify', { method: 'POST', body }));
  assert.equal(res1.status, 401);
  const res2 = await h.handler(new Request('http://localhost/verify', {
    method: 'POST',
    body,
    headers: { 'x-payment-signature': sign(body, 'wrong-secret') },
  }));
  assert.equal(res2.status, 401);
  assert.equal(h.calls.length, 0);
});

test('verify-ground-payment rejects stale/replayed timestamped webhook', async () => {
  const h = harness();
  const body = JSON.stringify({ booking_id: VALID_BOOKING_ID, provider: 'esewa', external_ref: 'ref-old', amount_npr: 1500 });
  const oldTs = String(Math.floor(Date.now() / 1000) - 600);
  const res = await h.handler(new Request('http://localhost/verify', {
    method: 'POST',
    body,
    headers: {
      'x-payment-timestamp': oldTs,
      'x-payment-signature': sign(`${oldTs}.${body}`),
    },
  }));
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: 'replay_detected' });
  assert.equal(h.calls.length, 0);
});

test('verify-ground-payment accepts valid fresh timestamped webhook', async () => {
  const h = harness({ rpcResult: { data: 'confirmed', error: null } });
  const body = JSON.stringify({ booking_id: VALID_BOOKING_ID, provider: 'esewa', external_ref: 'ref-fresh', amount_npr: 1500 });
  const freshTs = String(Math.floor(Date.now() / 1000));
  const res = await h.handler(new Request('http://localhost/verify', {
    method: 'POST',
    body,
    headers: {
      'x-payment-timestamp': freshTs,
      'x-payment-signature': sign(`${freshTs}.${body}`),
    },
  }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, result: 'confirmed' });
  assert.equal(h.calls.length, 1);
});

test('verify-ground-payment rejects invalid JSON and non-object JSON', async () => {
  const h = harness();
  const badJson = '{broken';
  const res1 = await h.handler(new Request('http://localhost/verify', {
    method: 'POST',
    body: badJson,
    headers: { 'x-payment-signature': sign(badJson) },
  }));
  assert.equal(res1.status, 400);
  assert.deepEqual(await res1.json(), { error: 'invalid_json' });

  const arrayJson = '[]';
  const res2 = await h.handler(new Request('http://localhost/verify', {
    method: 'POST',
    body: arrayJson,
    headers: { 'x-payment-signature': sign(arrayJson) },
  }));
  assert.equal(res2.status, 400);
  assert.equal(h.calls.length, 0);
});

test('verify-ground-payment rejects zero, negative, and non-NPR currency payloads', async () => {
  const h = harness();
  for (const patch of [
    { booking_id: 'not-a-uuid' },
    { amount_npr: 0 },
    { amount_npr: -50 },
    { amount_npr: 'abc' },
    { currency: 'USD' },
  ]) {
    const body = JSON.stringify({
      booking_id: VALID_BOOKING_ID,
      provider: 'esewa',
      external_ref: 'ref-123',
      amount_npr: 1500,
      ...patch,
    });
    const res = await h.handler(new Request('http://localhost/verify', {
      method: 'POST',
      body,
      headers: { 'x-payment-signature': sign(body) },
    }));
    assert.equal(res.status, 400);
  }
  assert.equal(h.calls.length, 0);
});

test('verify-ground-payment sanitizes sensitive keys from raw_meta and normalizes provider', async () => {
  const h = harness({ rpcResult: { data: 'confirmed', error: null } });
  const body = JSON.stringify({
    booking_id: VALID_BOOKING_ID,
    provider: 'Khalti',
    external_ref: 'tx-998877',
    amount_npr: 2000,
    raw_meta: { ref: 'ok', token: 'secret-token', card_number: '4111', nested: { cvv: '123', mode: 'wallet' } },
  });
  const res = await h.handler(new Request('http://localhost/verify', {
    method: 'POST',
    body,
    headers: { 'x-payment-signature': sign(body) },
  }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, result: 'confirmed' });
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].name, 'verify_ground_booking_payment');
  assert.equal(h.calls[0].args.p_provider, 'khalti');
  assert.equal(h.calls[0].args.p_currency, 'NPR');
  assert.deepEqual(
    JSON.parse(JSON.stringify(h.calls[0].args.p_raw_meta)),
    { ref: 'ok', nested: { mode: 'wallet' } },
  );
});

test('verify-ground-payment maps already_processed, needs_reconciliation, amount_mismatch, and reference_conflict', async () => {
  const cases = [
    { rpc: 'already_processed', status: 200, body: { ok: true, result: 'already_processed' } },
    { rpc: 'needs_reconciliation', status: 202, body: { ok: true, result: 'needs_reconciliation' } },
    { rpc: 'amount_mismatch', status: 422, body: { ok: false, error: 'amount_mismatch', result: 'amount_mismatch' } },
    { rpc: 'reference_conflict', status: 409, body: { ok: false, error: 'reference_conflict', result: 'reference_conflict' } },
  ];
  for (const c of cases) {
    const h = harness({ rpcResult: { data: c.rpc, error: null } });
    const body = JSON.stringify({
      booking_id: VALID_BOOKING_ID,
      provider: 'esewa',
      external_ref: `tx-${c.rpc}`,
      amount_npr: 1000,
    });
    const res = await h.handler(new Request('http://localhost/verify', {
      method: 'POST',
      body,
      headers: { 'x-payment-signature': sign(body) },
    }));
    assert.equal(res.status, c.status);
    assert.deepEqual(await res.json(), c.body);
  }
});

test('verify-ground-payment hides RPC error details on failure', async () => {
  const h = harness({ rpcResult: { data: null, error: { message: 'secret db detail' } } });
  const body = JSON.stringify({
    booking_id: VALID_BOOKING_ID,
    provider: 'esewa',
    external_ref: 'tx-112233',
    amount_npr: 1000,
  });
  const res = await h.handler(new Request('http://localhost/verify', {
    method: 'POST',
    body,
    headers: { 'x-payment-signature': sign(body) },
  }));
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'verification_failed' });
});
