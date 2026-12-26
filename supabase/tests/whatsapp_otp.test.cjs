const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const { execFileSync, execFile, spawnSync } = require('node:child_process');
const { promisify } = require('node:util');
const net = require('node:net');
const vm = require('node:vm');
const ts = require('typescript');

const functionsDir = resolve(__dirname, '../functions');
const phone = '+9779800000001';
const code = '123456';
const secret = 'test-only-secret-not-a-real-secret-0000';

function runtime(options = {}) {
  const env = {
    ENVIRONMENT: 'production',
    SUPABASE_URL: 'http://localhost:54321',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
    OTP_HASH_SECRET: secret,
    OTP_TRUSTED_PROXY_SECRET: secret,
    WHATSAPP_ACCESS_TOKEN: 'test-provider-token',
    WHATSAPP_PHONE_NUMBER_ID: '123',
    ...options.env,
  };
  const logs = [];
  const calls = [];
  let handler;
  const context = vm.createContext({
    Deno: { env: { get: (key) => env[key] }, serve: (fn) => { handler = fn; } },
    console: Object.fromEntries(['error', 'warn', 'log'].map((name) => [name, (...args) => logs.push(args)])),
    crypto: options.crypto || globalThis.crypto,
    TextEncoder, URL, Response, Request, AbortSignal: options.AbortSignal || AbortSignal,
    fetch: async (...args) => {
      calls.push(args);
      return options.fetch ? options.fetch(...args) : Response.json({ messages: [{ id: 'wamid.test' }] });
    },
  });
  function load(file, imports = {}) {
    const module = { exports: {} };
    const source = ts.transpileModule(readFileSync(resolve(functionsDir, file), 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const wrapper = vm.runInContext(`(function(exports, require, module) { ${source}\n})`, context);
    wrapper(module.exports, (name) => {
      assert.ok(name in imports, `Unexpected import: ${name}`);
      return imports[name];
    }, module);
    return module.exports;
  }
  const phoneModule = load(resolve(__dirname, '../../src/lib/phone.ts'));
  const shared = load('_shared/whatsapp.ts', { '../../../src/lib/phone.ts': phoneModule });
  const rpcCalls = [];
  function endpoint(file = 'send-whatsapp-otp/index.ts', admin = {}) {
    load(file, {
      '../_shared/whatsapp.ts': shared,
      'npm:@supabase/supabase-js@2': { createClient: () => ({
        rpc: async (name, args) => {
          rpcCalls.push([name, args]);
          if (options.rpc) return options.rpc(name, args);
          return { data: name === 'finish_phone_otp_delivery' ? true : [
            { reserved: true, reservation_id: '00000000-0000-0000-0000-000000000001' },
          ], error: null };
        },
        ...admin,
      }) },
    });
    return handler;
  }
  return { shared, calls, logs, rpcCalls, endpoint };
}

function request(body = { phone }, headers = { 'cf-connecting-ip': '203.0.113.7' }) {
  return new Request('http://localhost/otp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-otp-proxy-secret': secret, ...headers }, body: JSON.stringify(body),
  });
}

function shortDeadline() {
  let deadline;
  return {
    get deadline() { return deadline; },
    timeout(ms) {
      deadline = ms;
      return AbortSignal.timeout(10);
    },
  };
}

function abortingFetch(_url, init) {
  return new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    setTimeout(() => reject(new Error('test deadline did not abort')), 100);
  });
}

test('focused Edge Functions satisfy strict TypeScript contracts', () => {
  const declaration = join(functionsDir, '__test_deno_runtime__.d.ts');
  const options = {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true, noEmit: true,
    allowImportingTsExtensions: true, skipLibCheck: true,
    paths: { 'npm:@supabase/supabase-js@2': [resolve(__dirname, '../../node_modules/@supabase/supabase-js')] },
  };
  const host = ts.createCompilerHost(options);
  const originalRead = host.readFile.bind(host);
  const originalExists = host.fileExists.bind(host);
  const originalSource = host.getSourceFile.bind(host);
  const isDeclaration = (file) => resolve(file) === declaration;
  const denoTypes = 'declare const Deno: { env: { get(key: string): string | undefined }; serve(handler: (request: Request) => Response | Promise<Response>): void };';
  host.readFile = (file) => isDeclaration(file) ? denoTypes : originalRead(file);
  host.fileExists = (file) => isDeclaration(file) || originalExists(file);
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) => isDeclaration(file)
    ? ts.createSourceFile(file, denoTypes, languageVersion)
    : originalSource(file, languageVersion, onError, shouldCreateNewSourceFile);
  const program = ts.createProgram([
    declaration, ...['send-whatsapp-otp', 'verify-whatsapp-otp', 'send-invitation-code', 'send-referral-invitation', 'export-account-data', 'send-push-notification', 'process-push-outbox', 'welcome-email', 'delete-account'].map((name) => join(functionsDir, name, 'index.ts')),
  ], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCurrentDirectory: () => process.cwd(), getCanonicalFileName: (file) => file, getNewLine: () => '\n',
  }));
});

test('provider acceptance requires a nonempty message ID and never returns the OTP', async () => {
  const r = runtime();
  assert.deepEqual(JSON.parse(JSON.stringify(await r.shared.sendWhatsAppText(phone, 'message', code))), {
    outcome: 'sent', mock: false,
  });
  assert.equal(r.calls.length, 1);
  assert.equal(JSON.stringify(r.logs).includes(code), false);
});

for (const status of [400, 401, 403, 404]) {
  test(`provider HTTP ${status} invalidates delivery without exposing its payload`, async () => {
    const r = runtime({ fetch: async () => new Response(`secret OTP ${code}`, { status }) });
    const response = await r.endpoint()(request());
    assert.equal(response.status, 502);
    assert.equal(r.rpcCalls[1][1].p_outcome, 'failed');
    assert.equal((await response.text()).includes(code), false);
    assert.equal(JSON.stringify(r.logs).includes(code), false);
    assert.equal(r.calls.length, 1);
  });
}

for (const status of [408, 429, 500, 503]) {
  test(`provider HTTP ${status} preserves uncertain delivery without retrying`, async () => {
    const r = runtime({ fetch: async () => new Response('sensitive payload', { status }) });
    const response = await r.endpoint()(request());
    assert.equal(response.status, 502);
    assert.equal(r.rpcCalls[1][1].p_outcome, 'unknown');
    assert.equal(r.calls.length, 1);
    assert.deepEqual(r.logs, []);
  });
}

for (const payload of [null, {}, { messages: [] }, { messages: [{ id: ' ' }] }, { messages: [{ id: 1 }] }]) {
  test(`invalid provider success payload is ambiguous: ${JSON.stringify(payload)}`, async () => {
    const r = runtime({ fetch: async () => Response.json(payload) });
    assert.equal((await r.shared.sendWhatsAppText(phone, 'message', code)).outcome, 'unknown');
    assert.equal(r.calls.length, 1);
    assert.deepEqual(r.logs, []);
  });
}

test('malformed provider JSON is ambiguous', async () => {
  const r = runtime({ fetch: async () => new Response('not json') });
  assert.equal((await r.shared.sendWhatsAppText(phone, 'message', code)).outcome, 'unknown');
});

test('provider timeout uses a 10-second deadline, records unknown, and never retries', async () => {
  const signal = shortDeadline();
  const r = runtime({ AbortSignal: signal, fetch: abortingFetch });
  const response = await r.endpoint()(request());
  assert.equal(response.status, 502);
  assert.equal(signal.deadline, 10000);
  assert.equal(r.rpcCalls[1][1].p_outcome, 'unknown');
  assert.equal(r.calls.length, 1);
});

test('deadline covers response-body reading, not just response headers', async () => {
  const signal = shortDeadline();
  const r = runtime({ AbortSignal: signal, fetch: async (_url, init) => ({
    ok: true,
    json: () => abortingFetch(_url, init),
  }) });
  assert.equal((await r.shared.sendWhatsAppText(phone, 'message', code)).outcome, 'unknown');
  assert.equal(signal.deadline, 10000);
});

test('transport exception is unknown and neither logs nor exposes the exception', async () => {
  const r = runtime({ fetch: async () => { throw new Error(`private ${code} test-provider-token`); } });
  const response = await r.endpoint()(request());
  assert.equal(response.status, 502);
  assert.equal(r.rpcCalls[1][1].p_outcome, 'unknown');
  assert.equal((await response.text()).includes(code), false);
  assert.deepEqual(r.logs, []);
});

for (const env of [
  { MOCK_WHATSAPP: 'true' },
  { MOCK_WHATSAPP: 'true', ENVIRONMENT: 'development', NODE_ENV: 'production' },
  { MOCK_WHATSAPP: 'true', ENVIRONMENT: 'development', DENO_DEPLOYMENT_ID: 'hosted' },
  { MOCK_WHATSAPP: 'true', ENVIRONMENT: 'development', SB_REGION: 'test-region' },
  { MOCK_WHATSAPP: 'true', ENVIRONMENT: 'development', SB_EXECUTION_ID: 'hosted-execution' },
  { MOCK_WHATSAPP: 'true', ENVIRONMENT: 'development', SUPABASE_URL: 'https://example.com' },
  { MOCK_WHATSAPP: 'true', ENVIRONMENT: undefined, NODE_ENV: undefined },
]) {
  test(`mock is rejected outside local development: ${JSON.stringify(env)}`, async () => {
    const r = runtime({ env });
    assert.equal(r.shared.isLocalDevelopment(), false);
    assert.equal((await r.shared.sendWhatsAppText(phone, 'message', code)).outcome, 'failed');
    const response = await r.endpoint()(request());
    assert.equal(response.status, 503);
    assert.equal((await response.text()).includes('devOtp'), false);
    assert.equal(r.calls.length, 0);
    assert.equal(r.rpcCalls.length, 0);
    assert.equal(JSON.stringify(r.logs).includes(code), false);
  });
}

test('explicit local development can return devOtp without logging it', async () => {
  const r = runtime({ env: { ENVIRONMENT: 'development', MOCK_WHATSAPP: 'true' } });
  const response = await r.endpoint()(request());
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.mock, true);
  assert.match(result.devOtp, /^\d{6}$/);
  assert.equal(r.calls.length, 0);
  assert.deepEqual(r.logs, []);
});

test('normal send reserves hashes with a five-minute TTL and exposes no credentials', async () => {
  const r = runtime();
  const response = await r.endpoint()(request());
  assert.deepEqual(await response.json(), { sent: true, expiresInSeconds: 300 });
  const args = r.rpcCalls[0][1];
  assert.equal(args.p_ttl_seconds, 300);
  assert.match(args.p_code_hash, /^[a-f0-9]{64}$/);
  assert.match(args.p_ip_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(args.p_ip_hash, await r.shared.hashOtp('203.0.113.7'));
});

for (const reason of ['cooldown', 'rate_limit', 'ip_rate_limit']) {
  test(`${reason} reservation rejection does not dispatch a message`, async () => {
    const r = runtime({ rpc: async () => ({ data: [{ reserved: false, reason, retry_after: 60 }], error: null }) });
    const response = await r.endpoint()(request());
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('Retry-After'), '60');
    assert.equal(r.calls.length, 0);
    assert.equal(r.rpcCalls.length, 1);
  });
}

for (const data of [false, null]) {
  test(`unsuccessful finalization ${data} cannot report success`, async () => {
    const r = runtime({ rpc: async (name) => ({
      data: name === 'finish_phone_otp_delivery' ? data : [{ reserved: true, reservation_id: 'test-id' }], error: null,
    }) });
    const response = await r.endpoint()(request());
    assert.equal(response.status, 503);
    assert.equal(r.calls.length, 1);
  });
}

test('database errors are not logged as sensitive payloads', async () => {
  const r = runtime({ rpc: async () => ({ data: null, error: { message: code, details: secret } }) });
  const response = await r.endpoint()(request());
  assert.equal(response.status, 503);
  assert.equal(JSON.stringify(r.logs).includes(code), false);
  assert.equal(JSON.stringify(r.logs).includes(secret), false);
  assert.equal(r.calls.length, 0);
});

test('missing WhatsApp configuration does not burn rate-limit reservations', async () => {
  for (const key of ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID']) {
    const r = runtime({ env: { [key]: undefined } });
    assert.equal((await r.endpoint()(request())).status, 503);
    assert.equal(r.rpcCalls.length, 0);
    assert.equal(r.calls.length, 0);
  }
});

test('pending verifier response cannot provision an account', async () => {
  const r = runtime({ rpc: async () => ({ data: [{ status: 'pending', attempts: 0 }], error: null }) });
  const response = await r.endpoint('verify-whatsapp-otp/index.ts')(request({ phone, otp: code }));
  assert.equal(response.status, 409);
  assert.equal(r.rpcCalls.length, 1);
});

test('null input is rejected without making a reservation', async () => {
  const r = runtime();
  assert.equal((await r.endpoint()(request(null))).status, 400);
  assert.equal(r.rpcCalls.length, 0);
});

test('untrusted forwarded headers never provide a client IP', () => {
  const r = runtime();
  assert.equal(r.shared.trustedClientIp(request({}, { 'x-forwarded-for': '203.0.113.7' })), null);
  assert.equal(r.shared.trustedClientIp(request({}, { 'cf-connecting-ip': '999.0.0.1' })), null);
  assert.equal(r.shared.trustedClientIp(request({}, { 'cf-connecting-ip': '203.0.113.7, 10.0.0.1' })), null);
});

test('forged proxy metadata is rejected before reservation or provider dispatch', async () => {
  for (const key of ['', 'attacker-supplied-proxy-key-00000000000', secret.slice(1)]) {
    const r = runtime();
    const response = await r.endpoint()(request({ phone }, {
      'cf-connecting-ip': '203.0.113.7', 'x-otp-proxy-secret': key,
    }));
    assert.equal(response.status, 503);
    assert.equal(r.rpcCalls.length, 0);
    assert.equal(r.calls.length, 0);
  }
  const r = runtime({ env: { OTP_TRUSTED_PROXY_SECRET: undefined } });
  assert.equal((await r.endpoint()(request())).status, 503);
});

test('equivalent IP spellings have one rate-limit identity', () => {
  const r = runtime();
  const first = r.shared.trustedClientIp(request({}, { 'cf-connecting-ip': '2001:0db8:0000:0:0:0:0:1' }));
  const second = r.shared.trustedClientIp(request({}, { 'cf-connecting-ip': '2001:db8::1' }));
  assert.equal(first, second);
});

function invitationHarness(kind, options = {}) {
  const row = {
    id: 'invitation-id', recipient_phone: phone, created_by: 'test-user',
    expires_at: new Date(Date.now() + 300000).toISOString(), used: false,
    delivered_at: null, delivery_claim_token: null, referral_code: 'NSL-TEST-CODE',
    ...(options.row || {}),
  };
  const profile = { display_name: 'Test Sender', username: 'test-sender' };
  const quotaState = options.quotaState || { count: 0 };
  const r = runtime({ env: { SUPABASE_ANON_KEY: 'test-anon-key' }, ...options.runtime });
  const admin = {
    auth: { getUser: async () => ({ data: { user: options.userError ? null : { id: 'test-user' } }, error: options.userError || null }) },
    rpc: async (name) => {
      if (name === 'claim_invitation_delivery_quota') {
        if (options.quotaError) return { data: null, error: options.quotaError };
        if (quotaState.count >= 10) return { data: null, error: { code: 'PT429', message: 'rate_limited' } };
        quotaState.count++;
        return { data: null, error: null };
      }
      if (options.referralRpcError) return { data: null, error: options.referralRpcError };
      return { data: { id: row.id, referral_code: row.referral_code }, error: null };
    },
    from: (table) => {
      let filters = [];
      let update;
      const chain = {
        select: () => chain,
        eq: (field, value) => { filters.push([field, value]); return chain; },
        is: (field, value) => { filters.push([field, value]); return chain; },
        or: (expr) => { filters.push(['__or__', expr]); return chain; },
        update: (values) => { update = values; return chain; },
        maybeSingle: async () => {
          if (table === 'profiles') return { data: profile, error: options.profileError || null };
          if (update) {
            if (options.claimError && filters.some(([field, v]) => field === 'delivery_claim_token' || (field === '__or__' && String(v).includes('delivery_claim_token')))) {
              return { data: null, error: options.claimError };
            }
            const matches = filters.every(([field, value]) => {
              if (field === '__or__') {
                return String(value).split(',').some((clause) => {
                  const mNull = clause.match(/^([a-z_]+)\.is\.null$/);
                  if (mNull) return row[mNull[1]] === null || row[mNull[1]] === undefined;
                  const mLt = clause.match(/^([a-z_]+)\.lt\.(.+)$/);
                  if (mLt) return row[mLt[1]] != null && Date.parse(row[mLt[1]]) < Date.parse(mLt[2]);
                  return false;
                });
              }
              return row[field] === value;
            });
            if (!matches) return { data: null, error: null };
            Object.assign(row, update);
            return { data: { id: row.id }, error: null };
          }
          if (options.lookupError) return { data: null, error: options.lookupError };
          return { data: row, error: null };
        },
      };
      return chain;
    },
  };
  const file = kind === 'referral' ? 'send-referral-invitation/index.ts' : 'send-invitation-code/index.ts';
  const handler = r.endpoint(file, admin);
  const defaultPayload = kind === 'referral'
    ? { recipientPhone: phone }
    : { senderPhone: phone, recipientPhone: phone, invitationCode: code };
  const makeRequest = (authorization = 'Bearer test-user-token', payload = defaultPayload, origin = null, method = 'POST') => new Request('http://localhost/invitation', {
    method,
    headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}), ...(origin ? { Origin: origin } : {}) },
    ...(method === 'GET' ? {} : { body: typeof payload === 'string' ? payload : JSON.stringify(payload) }),
  });
  return { ...r, handler, makeRequest, row, quotaState };
}

test('invitation sender accepts the shared outcome result', async () => {
  const r = invitationHarness('code');
  const response = await r.handler(r.makeRequest());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sent: true, referralCode: 'NSL-TEST-CODE' });
  assert.ok(r.row.delivered_at);
  assert.equal(r.row.delivery_claim_token, null);
});

for (const kind of ['code', 'referral']) {
  test(`${kind} invitation rejects missing bearer before side effects`, async () => {
    const r = invitationHarness(kind);
    const response = await r.handler(r.makeRequest(''));
    assert.equal(response.status, 401);
    assert.equal(r.calls.length, 0);
    assert.equal(r.row.delivery_claim_token, null);
    assert.equal(r.row.delivered_at, null);
  });

  test(`${kind} invitation rejects an invalid JWT before side effects`, async () => {
    const r = invitationHarness(kind, { userError: { message: 'invalid JWT' } });
    const response = await r.handler(r.makeRequest());
    assert.equal(response.status, 401);
    assert.equal(r.calls.length, 0);
    assert.equal(r.row.delivery_claim_token, null);
    assert.equal(r.row.delivered_at, null);
  });
}

for (const kind of ['code', 'referral']) {
  test(`${kind} invitation rejects an unapproved CORS origin before side effects`, async () => {
    const r = invitationHarness(kind);
    const response = await r.handler(r.makeRequest('Bearer test-user-token', undefined, 'https://attacker.invalid'));
    assert.equal(response.status, 403);
    assert.equal(r.calls.length, 0);
    assert.equal(r.row.delivery_claim_token, null);
  });

  test(`${kind} invitation rejects unsupported methods`, async () => {
    const r = invitationHarness(kind);
    const response = await r.handler(r.makeRequest('Bearer test-user-token', undefined, null, 'GET'));
    assert.equal(response.status, 405);
    assert.equal(r.calls.length, 0);
  });

  test(`${kind} invitation rejects malformed recipient before delivery`, async () => {
    const r = invitationHarness(kind);
    const payload = kind === 'referral'
      ? { recipientPhone: 'not-a-phone' }
      : { senderPhone: phone, recipientPhone: 'not-a-phone', invitationCode: code };
    const response = await r.handler(r.makeRequest('Bearer test-user-token', payload));
    assert.equal(response.status, 400);
    assert.equal(r.calls.length, 0);
    assert.equal(r.row.delivery_claim_token, null);
  });
}

for (const kind of ['code', 'referral']) {
  test(`${kind} invitation rejects malformed JSON`, async () => {
    const r = invitationHarness(kind);
    const response = await r.handler(r.makeRequest('Bearer test-user-token', '{'));
    assert.equal(response.status, 400);
    assert.equal(r.calls.length, 0);
    assert.equal(r.row.delivery_claim_token, null);
  });
}

for (const kind of ['code', 'referral']) {
  test(`${kind} invitation quota backend failure fails closed`, async () => {
    const r = invitationHarness(kind, { quotaError: { code: 'XX000', message: 'sensitive database detail' } });
    const response = await r.handler(r.makeRequest());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'service_unavailable' });
    assert.equal(r.calls.length, 0);
    assert.equal(r.row.delivery_claim_token, null);
  });
}

for (const kind of ['code', 'referral']) {
  test(`${kind} invitation rate cap rejects the eleventh valid attempt`, async () => {
    const quotaState = { count: 0 };
    const options = { runtime: { fetch: async () => new Response('rejected', { status: 400 }) }, quotaState };
    const r = invitationHarness(kind, options);
    const responses = [];
    for (let i = 0; i < 11; i++) responses.push(await r.handler(r.makeRequest()));
    assert.deepEqual(responses.slice(0, 10).map((response) => response.status), Array(10).fill(502));
    assert.equal(responses[10].status, 429);
    assert.equal(r.calls.length, 10);
  });

  test(`${kind} invitation quota is shared across runtime isolates`, async () => {
    const quotaState = { count: 0 };
    const options = { runtime: { fetch: async () => new Response('rejected', { status: 400 }) }, quotaState };
    const first = invitationHarness(kind, options);
    const second = invitationHarness(kind, options);
    for (let i = 0; i < 10; i++) {
      const current = i % 2 === 0 ? first : second;
      assert.equal((await current.handler(current.makeRequest())).status, 502);
    }
    assert.equal((await first.handler(first.makeRequest())).status, 429);
    assert.equal((await second.handler(second.makeRequest())).status, 429);
    assert.equal(quotaState.count, 10);
    assert.equal(first.calls.length + second.calls.length, 10);
  });
}

test('code invitation rejects malformed code format before database lookup or delivery', async () => {
  const r = invitationHarness('code');
  const response = await r.handler(r.makeRequest('Bearer test-user-token', {
    senderPhone: phone, recipientPhone: phone, invitationCode: 'BAD-CODE',
  }));
  assert.equal(response.status, 400);
  assert.equal(r.calls.length, 0);
  assert.equal(r.row.delivery_claim_token, null);
});

for (const [label, row] of [
  ['expired', { expires_at: new Date(Date.now() - 1000).toISOString() }],
  ['used', { used: true }],
  ['already delivered', { delivered_at: new Date().toISOString() }],
  ['claimed for another delivery', { delivery_claim_token: 'existing-claim' }],
  ['owned by another user', { created_by: 'other-user' }],
]) {
  test(`code invitation rejects ${label} rows without delivery`, async () => {
    const r = invitationHarness('code', { row });
    const response = await r.handler(r.makeRequest());
    assert.equal(response.status, 400);
    assert.equal(r.calls.length, 0);
    assert.equal(r.row.delivery_claim_token, row.delivery_claim_token || null);
    assert.equal(r.row.delivered_at, row.delivered_at || null);
  });
}

for (const kind of ['code', 'referral']) {
  test(`${kind} invitation sends use one atomic claim under concurrency`, async () => {
    const r = invitationHarness(kind);
    const responses = await Promise.all([r.handler(r.makeRequest()), r.handler(r.makeRequest())]);
    assert.equal(r.calls.length, 1, 'only one provider delivery may be attempted');
    assert.equal(responses.filter((response) => response.status === 200).length, 1);
    assert.equal(r.row.delivery_claim_token, null);
    assert.ok(r.row.delivered_at);
  });
}
for (const kind of ['code', 'referral']) {
  test(`${kind} invitation releases a claim after definite provider rejection`, async () => {
    const r = invitationHarness(kind, { runtime: { fetch: async () => new Response('rejected', { status: 400 }) } });
    const response = await r.handler(r.makeRequest());
    assert.equal(response.status, 502);
    assert.equal(r.row.delivery_claim_token, null);
    assert.equal(r.row.delivered_at, null);
  });

  test(`${kind} invitation keeps a claim after ambiguous provider outcome`, async () => {
    const r = invitationHarness(kind, { runtime: { fetch: async () => new Response('unknown', { status: 500 }) } });
    const response = await r.handler(r.makeRequest());
    assert.equal(response.status, 502);
    assert.ok(r.row.delivery_claim_token);
    assert.equal(r.row.delivered_at, null);
  });
}
const verifyFile = 'verify-whatsapp-otp/index.ts';
const userId = '00000000-0000-0000-0000-000000000099';
const existingAccount = { status: 'existing', user_id: userId };
const freshCodeError = { error: 'Verification could not be completed. Request a fresh code after the cooldown.' };
const privateError = { message: `${secret} ${code} test-service-key test-provider-token`, details: phone };

// These exercise the real Edge handler with a mocked Admin API, not hosted Supabase Auth.
function verifier(options = {}) {
  const events = [];
  let lookup = 0;
  const r = runtime({
    ...options,
    rpc: async (name, args) => {
      events.push([name, args]);
      if (name === 'consume_phone_otp') return options.consume || { data: [{ status: 'consumed', attempts: 0 }], error: null };
      assert.equal(name, 'resolve_whatsapp_account');
      assert.equal(args.p_phone_e164, phone);
      const index = lookup++;
      if (options.lookupErrorAt === index) return { data: null, error: privateError };
      const account = options.accounts ? options.accounts[index] : existingAccount;
      assert.ok(!options.accounts || index < options.accounts.length, 'Unexpected extra account lookup');
      return { data: options.objectResult ? account : [account], error: null };
    },
  });
  const handler = r.endpoint(verifyFile, {
    auth: { admin: {
      createUser: async (args) => {
        events.push(['createUser', args]);
        return options.create ? options.create(args) : { data: { user: { id: userId } }, error: null };
      },
      updateUserById: async (id, args) => {
        events.push(['updateUserById', id, args]);
        return options.update ? options.update(id, args) : { data: { user: { id } }, error: null };
      },
      listUsers: () => { events.push(['listUsers']); assert.fail('Account resolution must not scan Auth users'); },
      deleteUser: () => { events.push(['deleteUser']); assert.fail('A consumed OTP must never delete an account'); },
    } },
  });
  return { ...r, handler, events };
}

function assertNoSecrets(r, responseBody, password) {
  const logs = JSON.stringify(r.logs);
  for (const sensitive of [code, secret, 'test-service-key', 'test-provider-token', phone, password].filter(Boolean)) {
    assert.equal(logs.includes(sensitive), false, `Logs exposed ${sensitive}`);
  }
  for (const sensitive of [code, secret, 'test-service-key', 'test-provider-token']) {
    assert.equal(JSON.stringify(responseBody).includes(sensitive), false, 'Response exposed a secret');
  }
}

function assertPasswordOnly(r) {
  const updates = r.events.filter(([name]) => name === 'updateUserById');
  assert.equal(updates.length, 1);
  const [, id, payload] = updates[0];
  assert.equal(id, userId);
  assert.deepEqual(Object.keys(payload), ['password']);
  assert.match(payload.password, /^Nsl7[a-f0-9]{48}$/);
  return payload.password;
}

for (const [name, accounts] of [
  ['new account creation', [{ status: 'available', user_id: null }, existingAccount, existingAccount]],
  ['returning account', [existingAccount, existingAccount]],
  ['digits-only Auth phone ownership resolved by RPC', [existingAccount, existingAccount]],
]) {
  test(`verifier completes ${name} with password-only update and no user listing`, async () => {
    const r = verifier({ accounts, objectResult: name === 'returning account' });
    const response = await r.handler(request({ phone, otp: ` ${code} ` }));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const password = assertPasswordOnly(r);
    assert.deepEqual(body, { verified: true, email: '9779800000001@nsl.phone', temp_password: password, user_id: userId });
    const creates = r.events.filter(([event]) => event === 'createUser');
    assert.equal(creates.length, name === 'new account creation' ? 1 : 0);
    if (creates.length) {
      const creation = JSON.parse(JSON.stringify(creates[0][1]));
      assert.deepEqual(creation, {
        email: body.email, password, phone, email_confirm: true, phone_confirm: true,
        user_metadata: { phone, auth_method: 'whatsapp' }, app_metadata: { whatsapp_phone_account: true },
      });
      assert.deepEqual(r.events.map(([event]) => event), [
        'consume_phone_otp', 'resolve_whatsapp_account', 'createUser', 'resolve_whatsapp_account', 'updateUserById', 'resolve_whatsapp_account',
      ]);
    } else {
      assert.deepEqual(r.events.map(([event]) => event), ['consume_phone_otp', 'resolve_whatsapp_account', 'updateUserById', 'resolve_whatsapp_account']);
    }
    assert.match(r.rpcCalls[0][1].p_code_hash, /^[a-f0-9]{64}$/);
    assert.equal(r.calls.length, 0);
    assertNoSecrets(r, body, password);
  });
}

for (const status of ['conflict', 'disabled']) {
  for (const afterCreate of [false, true]) {
    test(`verifier ${status}${afterCreate ? ' after creation' : ''} never updates or exposes credentials`, async () => {
      const accounts = [...(afterCreate ? [{ status: 'available', user_id: null }] : []), { status, user_id: null }];
      const r = verifier({ accounts, create: async () => ({ data: { user: null }, error: privateError }) });
      const response = await r.handler(request({ phone, otp: code }));
      const body = await response.json();
      assert.equal(response.status, 409);
      assert.deepEqual(body, { error: 'This number cannot sign in here. Use the original account sign-in method.' });
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(r.events.some(([event]) => event === 'updateUserById'), false);
      assert.equal(r.events.filter(([event]) => event === 'consume_phone_otp').length, 1);
      assertNoSecrets(r, body);
    });
  }
}

test('verifier recovers a committed create despite an Admin API error without deleting or consuming twice', async () => {
  const r = verifier({
    accounts: [{ status: 'available', user_id: null }, existingAccount, existingAccount],
    create: async () => ({ data: { user: null }, error: privateError }),
  });
  const response = await r.handler(request({ phone, otp: code }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.temp_password, assertPasswordOnly(r));
  assert.equal(r.events.filter(([event]) => event === 'consume_phone_otp').length, 1);
  assert.equal(r.events.filter(([event]) => event === 'createUser').length, 1);
  assertNoSecrets(r, body, body.temp_password);
});

for (const [name, options] of [
  ['lookup error', { lookupErrorAt: 0 }],
  ['null lookup result', { accounts: [null] }],
  ['unknown lookup status', { accounts: [{ status: 'unexpected' }] }],
  ['existing without user ID', { accounts: [{ status: 'existing', user_id: null }] }],
  ['unresolved creation', { accounts: [{ status: 'available' }, { status: 'available' }], create: async () => ({ data: { user: null }, error: privateError }) }],
  ['post-create lookup error', { accounts: [{ status: 'available' }, null], lookupErrorAt: 1 }],
  ['successful create with mismatched ID', { accounts: [{ status: 'available' }, { status: 'existing', user_id: 'other' }] }],
  ['successful create without a user', { accounts: [{ status: 'available' }, existingAccount], create: async () => ({ data: { user: null }, error: null }) }],
  ['update error', { update: async () => ({ data: { user: null }, error: privateError }) }],
  ['update returns different user', { update: async () => ({ data: { user: { id: 'other' } }, error: null }) }],
  ['update returns no user', { update: async () => ({ data: { user: null }, error: null }) }],
  ['thrown Admin error', { update: async () => { throw new Error(JSON.stringify(privateError)); } }],
  ['confirmation lookup error', { accounts: [existingAccount, null], lookupErrorAt: 1 }],
  ['ownership changes after update', { accounts: [existingAccount, { status: 'existing', user_id: 'other' }] }],
  ['disabled after update', { accounts: [existingAccount, { status: 'disabled' }] }],
]) {
  test(`verifier ${name} gives a safe fresh-code response after consumption`, async () => {
    const r = verifier(options);
    const response = await r.handler(request({ phone, otp: code }));
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.deepEqual(body, freshCodeError);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(r.events.filter(([event]) => event === 'consume_phone_otp').length, 1);
    assert.equal(r.events.some(([event]) => ['deleteUser', 'listUsers'].includes(event)), false);
    const update = r.events.find(([event]) => event === 'updateUserById');
    assertNoSecrets(r, body, update?.[2].password);
    if (update) assertPasswordOnly(r);
  });
}

for (const [status, attempts, httpStatus] of [
  ['pending', 0, 409], ['expired', 0, 400], ['invalid', 0, 400], ['locked', 5, 400], ['incorrect', 4, 400], ['unexpected', 0, 503],
]) {
  test(`verifier ${status} consumption never resolves or modifies accounts`, async () => {
    const r = verifier({ consume: { data: [{ status, attempts }], error: null } });
    const response = await r.handler(request({ phone, otp: code }));
    assert.equal(response.status, httpStatus);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(r.events.map(([event]) => event), ['consume_phone_otp']);
    assertNoSecrets(r, await response.json());
  });
}

test('verifier consumption error never resolves an account or exposes database payloads', async () => {
  const r = verifier({ consume: { data: null, error: privateError } });
  const response = await r.handler(request({ phone, otp: code }));
  assert.equal(response.status, 503);
  assert.deepEqual(r.events.map(([event]) => event), ['consume_phone_otp']);
  assertNoSecrets(r, await response.json());
});

for (const value of [
  '9800000001', '980 000 0001', '980-000-0001', '9779800000001', '+9779800000001',
  '+977 980 000 0001', '977-980-000-0001', '  +977 9800000001  ',
]) {
  test(`actual shared phone module and both handlers accept Nepal variation ${JSON.stringify(value)}`, async () => {
    const r = runtime();
    assert.equal(r.shared.normalizeE164(value), phone);
    assert.equal(r.shared.isValidE164(phone), true);
    assert.equal((await r.endpoint()(request({ phone: value }))).status, 200);
    assert.equal(r.rpcCalls[0][1].p_phone_e164, phone);
    const v = verifier();
    assert.equal((await v.handler(request({ phone: value, otp: code }))).status, 200);
    assert.equal(v.rpcCalls[0][1].p_phone_e164, phone);
  });
}

for (const value of [
  null, undefined, 9800000001, {}, [], '', ' ', '980000001', '98000000011', '8800000001',
  '+9778800000001', '+919800000001', '+14155552671', '+009779800000001', '009779800000001',
  '+977(980)0000001', '+977.9800000001', '+977/9800000001', '++9779800000001',
  '9800000001x', '९८०००००००१', '980\t0000001', '980\n0000001', '980--000-0001',
  '980  000 0001', '0'.repeat(33),
]) {
  test(`malformed or foreign phone ${JSON.stringify(value)} is rejected before side effects`, async () => {
    const r = runtime();
    assert.equal(r.shared.normalizeE164(value), null);
    assert.equal((await r.endpoint()(request({ phone: value }))).status, 400);
    const v = verifier();
    assert.equal((await v.handler(request({ phone: value, otp: code }))).status, 400);
    assert.deepEqual(r.rpcCalls, []);
    assert.deepEqual(r.calls, []);
    assert.deepEqual(v.events, []);
  });
}

test('OTP generation rejects uint32 tail samples before applying modulo', () => {
  const ceiling = Math.floor(0x100000000 / 900000) * 900000;
  const samples = [0xffffffff, ceiling, ceiling - 1, 0, 899999];
  let count = 0;
  const r = runtime({ crypto: {
    subtle: globalThis.crypto.subtle,
    getRandomValues(bytes) {
      assert.equal(Object.prototype.toString.call(bytes), '[object Uint32Array]');
      assert.equal(bytes.length, 1);
      assert.ok(count < samples.length);
      bytes[0] = samples[count++];
      return bytes;
    },
  } });
  assert.equal(r.shared.generateOtp(), '999999');
  assert.equal(count, 3, 'Both biased tail samples must be discarded');
  assert.equal(r.shared.generateOtp(), '100000');
  assert.equal(r.shared.generateOtp(), '999999');
  assert.equal(count, 5);
});

test('verifier rejects null, malformed JSON, and invalid OTP before RPC or Admin calls', async () => {
  for (const body of [null, {}, { phone }, { phone, otp: null }, { phone, otp: 123456 }, { phone, otp: '12345' }, { phone, otp: '1234567' }]) {
    const r = verifier();
    assert.equal((await r.handler(request(body))).status, 400);
    assert.deepEqual(r.events, []);
  }
  const r = verifier();
  const response = await r.handler(new Request('http://localhost/otp', { method: 'POST', body: '{', headers: { 'cf-connecting-ip': '203.0.113.7', 'x-otp-proxy-secret': secret } }));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid_json' });
  assert.deepEqual(r.events, []);
});

test('verifier production mock guard runs before OTP consumption or Auth access', async () => {
  for (const env of [
    { MOCK_WHATSAPP: 'true' },
    { MOCK_WHATSAPP: 'true', ENVIRONMENT: 'development', NODE_ENV: 'production' },
    { MOCK_WHATSAPP: 'true', ENVIRONMENT: 'development', DENO_DEPLOYMENT_ID: 'hosted' },
    { MOCK_WHATSAPP: 'true', ENVIRONMENT: 'development', SUPABASE_URL: 'https://example.com' },
  ]) {
    const r = verifier({ env });
    const response = await r.handler(request({ phone, otp: code }));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(r.events, []);
    assertNoSecrets(r, await response.json());
  }
});

for (const file of ['send-whatsapp-otp/index.ts', verifyFile]) {
  test(`${file} enforces exact production origin allowlist and CORS on success, errors and preflight`, async () => {
    const allowed = 'https://app.example.com';
    const env = { WHATSAPP_ALLOWED_ORIGINS: ` ${allowed},https://admin.example.com ` };
    const r = file === verifyFile ? verifier({ env }) : runtime({ env });
    const handler = file === verifyFile ? r.handler : r.endpoint(file);
    const response = await handler(request({ phone, otp: code }, { origin: allowed, 'cf-connecting-ip': '203.0.113.7' }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), allowed);
    assert.equal(response.headers.get('Vary'), 'Origin');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Access-Control-Expose-Headers'), 'Retry-After');
    const invalid = await handler(request(null, { origin: allowed, 'cf-connecting-ip': '203.0.113.7' }));
    assert.equal(invalid.status, 400);
    assert.equal(invalid.headers.get('Access-Control-Allow-Origin'), allowed);
    assert.equal(invalid.headers.get('Cache-Control'), 'no-store');
    const preflight = await handler(new Request('http://localhost/otp', { method: 'OPTIONS', headers: { origin: allowed } }));
    assert.equal(preflight.status, 200);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), allowed);
    assert.equal(preflight.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
    assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /content-type/);
    const method = await handler(new Request('http://localhost/otp', { headers: { origin: allowed } }));
    assert.equal(method.status, 405);
    assert.equal(method.headers.get('Cache-Control'), 'no-store');
    for (const origin of ['https://evil.example.com', 'https://app.example.com.evil.test', `${allowed}/`, 'http://app.example.com', 'null', 'http://localhost:8081']) {
      const denied = file === verifyFile ? verifier({ env }) : runtime({ env });
      const denyHandler = file === verifyFile ? denied.handler : denied.endpoint(file);
      for (const method of ['POST', 'OPTIONS']) {
        const req = method === 'POST' ? request({ phone, otp: code }, { origin }) : new Request('http://localhost/otp', { method, headers: { origin } });
        const blocked = await denyHandler(req);
        assert.equal(blocked.status, 403, origin);
        assert.equal(blocked.headers.get('Access-Control-Allow-Origin'), null);
        assert.equal(blocked.headers.get('Cache-Control'), 'no-store');
      }
      assert.deepEqual(denied.rpcCalls, []);
      assert.deepEqual(denied.calls, []);
    }
    const noOrigin = file === verifyFile ? verifier() : runtime();
    const noOriginHandler = file === verifyFile ? noOrigin.handler : noOrigin.endpoint(file);
    const nonBrowser = await noOriginHandler(request({ phone, otp: code }));
    assert.equal(nonBrowser.status, 200);
    assert.equal(nonBrowser.headers.get('Access-Control-Allow-Origin'), null);
  });
}

test('local CORS permits loopback origins only in explicit local development', () => {
  const r = runtime({ env: { ENVIRONMENT: 'development' } });
  for (const origin of ['http://localhost:8081', 'http://127.0.0.1:8081', 'http://[::1]:8081']) {
    assert.equal(r.shared.requestCors(request({}, { origin }))['Access-Control-Allow-Origin'], origin);
  }
  assert.equal(r.shared.requestCors(request({}, { origin: 'https://evil.example.com' })), null);
  const production = runtime({ env: { WHATSAPP_ALLOWED_ORIGINS: 'http://localhost:8081' } });
  assert.equal(production.shared.requestCors(request({}, { origin: 'http://localhost:8081' })), null);
});

const pgBin = process.env.OTP_TEST_PG_BIN;
test('PostgreSQL reservation and delivery security', { skip: !pgBin }, async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'nsl-otp-security-'));
  const server = net.createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  const executable = (name) => join(pgBin, process.platform === 'win32' ? `${name}.exe` : name);
  const dataDir = join(directory, 'data');
  let started = false;
  const args = ['-X', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'];
  const sql = (text) => execFileSync(executable('psql'), args, { input: text, encoding: 'utf8', timeout: 20000 }).trim();
  const asyncSql = async (text) => (await promisify(execFile)(executable('psql'), [...args, '-c', text], {
    encoding: 'utf8', timeout: 20000,
  })).stdout.trim();
  let sequence = 10;
  const nextPhone = () => `+97798${String(sequence++).padStart(8, '0')}`;
  const hash = 'a'.repeat(64);
  const ip = 'b'.repeat(64);
  const reserveSql = (number, ipHash = ip) => `select row_to_json(r) from public.reserve_phone_otp_with_ip('${number}', '${hash}', '${ipHash}', 300) r;`;
  const reserve = (number, ipHash) => JSON.parse(sql(reserveSql(number, ipHash)));
  const finish = (id, outcome) => sql(`select public.finish_phone_otp_delivery('${id}', '${outcome}');`);
  const consume = (number, codeHash = hash) => sql(`select status from public.consume_phone_otp('${number}', '${codeHash}');`);
  const age = (id, seconds = 61) => sql(`update public.phone_otp_codes set created_at=clock_timestamp()-interval '${seconds} seconds' where id='${id}';`);
  try {
    execFileSync(executable('initdb'), ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { stdio: 'pipe', timeout: 60000 });
    execFileSync(executable('pg_ctl'), ['-D', dataDir, '-l', join(directory, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start'], { stdio: 'ignore', timeout: 60000 });
    started = true;
    sql('create role anon; create role authenticated; create role service_role bypassrls; create schema private; create table public.invitation_codes(id uuid primary key);');
    for (const file of [
      '20261025000001_phone_otp_codes.sql', '20261115000001_atomic_phone_otp_limits.sql',
      '20261116000004_consume_phone_otp_atomically.sql', '20261116000005_harden_whatsapp_otp_delivery.sql',
    ]) sql(readFileSync(resolve(__dirname, '../migrations', file), 'utf8'));

    await t.test('failed delivery is unusable, cannot resurrect, and still enforces cooldown', () => {
      const number = nextPhone();
      const r = reserve(number);
      assert.equal(r.reserved, true);
      assert.equal(finish(r.reservation_id, 'failed'), 't');
      assert.equal(consume(number), 'invalid');
      assert.equal(finish(r.reservation_id, 'sent'), 'f');
      assert.equal(reserve(number).reason, 'cooldown');
      age(r.reservation_id);
      const retry = reserve(number);
      assert.equal(retry.reserved, true);
      assert.equal(finish(retry.reservation_id, 'sent'), 't');
      assert.equal(consume(number), 'consumed');
      assert.equal(consume(number), 'invalid');
    });

    await t.test('five failed deliveries count against the hourly phone cap', () => {
      const number = nextPhone();
      for (let i = 0; i < 5; i++) {
        const r = reserve(number, 'c'.repeat(64));
        assert.equal(r.reserved, true);
        finish(r.reservation_id, 'failed');
        age(r.reservation_id, (5 - i) * 61);
      }
      const r = reserve(number, 'c'.repeat(64));
      assert.equal(r.reason, 'rate_limit');
      assert.ok(r.retry_after > 3000);
    });

    await t.test('unknown delivery can verify once within its exact five-minute expiry', () => {
      const number = nextPhone();
      const r = reserve(number, 'd'.repeat(64));
      assert.equal(sql(`select extract(epoch from (expires_at-created_at)) from public.phone_otp_codes where id='${r.reservation_id}';`), '300.000000');
      assert.equal(finish(r.reservation_id, 'unknown'), 't');
      assert.equal(consume(number), 'consumed');
      assert.equal(consume(number), 'invalid');
      assert.equal(finish(r.reservation_id, 'sent'), 'f');
    });

    await t.test('pending delivery cannot consume early but recovers a lost finalization', () => {
      const number = nextPhone();
      const r = reserve(number, 'e'.repeat(64));
      assert.equal(consume(number), 'pending');
      assert.equal(sql(`select attempts from public.phone_otp_codes where id='${r.reservation_id}';`), '0');
      age(r.reservation_id, 16);
      assert.equal(consume(number), 'consumed');
      assert.equal(consume(number), 'invalid');
      assert.equal(sql(`select delivery_status from public.phone_otp_codes where id='${r.reservation_id}';`), 'unknown');
    });

    await t.test('duplicate concurrent requests reserve exactly one code', async () => {
      const number = nextPhone();
      const results = await Promise.all([asyncSql(reserveSql(number, 'f'.repeat(64))), asyncSql(reserveSql(number, 'f'.repeat(64)))]);
      const rows = results.map(JSON.parse);
      assert.equal(rows.filter((r) => r.reserved).length, 1);
      assert.equal(rows.filter((r) => r.reason === 'cooldown').length, 1);
    });

    await t.test('concurrent IP abuse is durably capped at fifteen across different phones', async () => {
      const results = await Promise.all(Array.from({ length: 20 }, () => asyncSql(reserveSql(nextPhone(), '1'.repeat(64)))));
      const rows = results.map(JSON.parse);
      assert.equal(rows.filter((r) => r.reserved).length, 15);
      assert.equal(rows.filter((r) => r.reason === 'ip_rate_limit').length, 5);
      assert.equal(sql(`select count(*) from private.phone_otp_ip_events where ip_hash='${'1'.repeat(64)}';`), '15');
    });

    await t.test('concurrent verification consumes one time only', async () => {
      const number = nextPhone();
      const r = reserve(number, '2'.repeat(64));
      finish(r.reservation_id, 'sent');
      const command = `select status from public.consume_phone_otp('${number}', '${hash}');`;
      const outcomes = await Promise.all([asyncSql(command), asyncSql(command)]);
      assert.deepEqual(outcomes.sort(), ['consumed', 'invalid']);
    });

    await t.test('resend invalidates the older code and late delivery cannot restore it', () => {
      const number = nextPhone();
      const first = reserve(number, '3'.repeat(64));
      finish(first.reservation_id, 'unknown');
      age(first.reservation_id);
      const second = reserve(number, '3'.repeat(64));
      assert.equal(second.reserved, true);
      assert.equal(finish(first.reservation_id, 'sent'), 'f');
      assert.equal(sql(`select consumed_at is not null from public.phone_otp_codes where id='${first.reservation_id}';`), 't');
    });

    await t.test('expired unknown code is not usable or finalizable', () => {
      const number = nextPhone();
      const r = reserve(number, '4'.repeat(64));
      finish(r.reservation_id, 'unknown');
      sql(`update public.phone_otp_codes set expires_at=clock_timestamp()-interval '1 second' where id='${r.reservation_id}';`);
      assert.equal(finish(r.reservation_id, 'sent'), 'f');
      assert.equal(consume(number), 'expired');
    });

    await t.test('fifth wrong guess locks the code', () => {
      const number = nextPhone();
      const r = reserve(number, '5'.repeat(64));
      finish(r.reservation_id, 'sent');
      assert.deepEqual(Array.from({ length: 5 }, () => consume(number, '6'.repeat(64))), ['incorrect', 'incorrect', 'incorrect', 'incorrect', 'locked']);
      assert.equal(consume(number), 'invalid');
    });

    await t.test('delivery finalization is idempotent and cannot change terminal success', () => {
      const r = reserve(nextPhone(), '7'.repeat(64));
      assert.equal(finish(r.reservation_id, 'sent'), 't');
      assert.equal(finish(r.reservation_id, 'sent'), 't');
      assert.equal(finish(r.reservation_id, 'failed'), 'f');
    });

    await t.test('client roles cannot access delivery RPCs or IP events', () => {
      for (const role of ['anon', 'authenticated']) {
        assert.equal(sql(`select has_function_privilege('${role}', 'public.reserve_phone_otp_with_ip(text,text,text,integer)', 'execute');`), 'f');
        assert.equal(sql(`select has_function_privilege('${role}', 'public.finish_phone_otp_delivery(uuid,text)', 'execute');`), 'f');
        assert.equal(sql(`select has_function_privilege('${role}', 'public.consume_phone_otp(text,text)', 'execute');`), 'f');
        assert.equal(sql(`select has_table_privilege('${role}', 'private.phone_otp_ip_events', 'select');`), 'f');
      }
      assert.equal(sql(`select has_function_privilege('service_role', 'public.reserve_phone_otp_with_ip(text,text,text,integer)', 'execute');`), 't');
    });
  } catch (error) {
    if (error.stdout) console.error(String(error.stdout));
    if (error.stderr) console.error(String(error.stderr));
    throw error;
  } finally {
    if (started || spawnSync(executable('pg_ctl'), ['-D', dataDir, 'status'], { stdio: 'ignore' }).status === 0) {
      execFileSync(executable('pg_ctl'), ['-D', dataDir, '-m', 'fast', '-w', 'stop'], { stdio: 'ignore', timeout: 60000 });
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
