const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/export-account-data/index.ts');
const securityPath = resolve(__dirname, '../functions/_shared/security.ts');

function transpile(filePath) {
  return ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
}

const baseUser = {
  id: 'owner-uuid',
  email: 'owner@example.test',
  phone: '+9779800000001',
  created_at: '2026-01-01T00:00:00.000Z',
};

function harness({
  user = { ...baseUser, last_sign_in_at: new Date().toISOString() },
  userResult = null,
  rpcResult = { data: { profile: { id: baseUser.id }, matches: [] }, error: null },
  passwordValid = true,
  expectedPassword = 'StrongPassword123',
  envOverrides = {},
} = {}) {
  const events = [];
  let handler;
  const resolvedUserResult = userResult ?? { data: { user }, error: null };
  const userClient = {
    auth: {
      getUser: async () => {
        events.push('getUser');
        return resolvedUserResult;
      },
      signInWithPassword: async ({ email, password }) => {
        events.push(`signInWithPassword:${email}`);
        if (passwordValid && user && email === user.email && password === expectedPassword) {
          return { data: { user: { id: user.id } }, error: null };
        }
        return { data: { user: null }, error: { message: 'Invalid login credentials' } };
      },
    },
    rpc: async (name) => {
      events.push(`rpc:${name}`);
      return rpcResult;
    },
    from: (table) => {
      events.push(`from:${table}`);
      const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) };
      return query;
    },
  };
  const env = {
    SUPABASE_URL: 'http://localhost',
    SUPABASE_ANON_KEY: 'test-anon',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
    ALLOWED_ORIGINS: 'https://nepalsportleague.com',
    ...envOverrides,
  };
  const context = vm.createContext({
    Deno: {
      env: { get: (key) => env[key] },
      serve: (fn) => { handler = fn; },
    },
    console: { error() {}, warn() {}, log() {} },
    Response,
    Request,
    URL,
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
    if (name === 'npm:@supabase/supabase-js@2') return { createClient: () => userClient };
    if (name === '../_shared/security.ts') return securityMod;
    throw new Error(`Unexpected import in export-account-data: ${name}`);
  });

  return {
    handler,
    events,
    request: (method = 'GET', headers = { Authorization: 'Bearer test-user-jwt' }, body = undefined) =>
      new Request('http://localhost/export', {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
  };
}

test('export rejects unsupported methods', async () => {
  const h = harness();
  const response = await h.handler(h.request('DELETE'));
  assert.equal(response.status, 405);
  assert.deepEqual(h.events, []);
});

test('export RPC failure cannot be returned as a successful partial export', async () => {
  const h = harness({ rpcResult: { data: null, error: { message: 'internal details' } } });
  const response = await h.handler(h.request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'export_unavailable' });
  assert.deepEqual(h.events, ['getUser', 'rpc:export_account_data_for_user']);
});

test('export returns the authenticated user data from the complete RPC result', async () => {
  const exportData = {
    exported_at: '2026-12-11T00:00:00.000Z',
    user_id: baseUser.id,
    profile: { id: baseUser.id },
    sports: [],
    teams: [],
    matches: [],
    bookings: [],
    ratings_received: [],
    ratings_given: [],
    reports_submitted: [],
    calendar_events: [],
    messages_sent: [],
    blocked_users: [],
  };
  const h = harness({ rpcResult: { data: exportData, error: null } });
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-disposition'), `attachment; filename="nsl-export-${baseUser.id}.json"`);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(await response.json(), { ...exportData, account: baseUser });
  assert.deepEqual(h.events, ['getUser', 'rpc:export_account_data_for_user']);
});

test('export rejects a malformed or incomplete RPC payload', async () => {
  const h = harness({ rpcResult: { data: { profile: { id: baseUser.id }, sports: [] }, error: null } });
  const response = await h.handler(h.request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'export_unavailable' });
});

test('export verifies the caller before querying account data', async () => {
  const h = harness({ userResult: { data: { user: null }, error: { message: 'invalid token' } } });
  const response = await h.handler(h.request());
  assert.equal(response.status, 401);
  assert.deepEqual(h.events, ['getUser']);
});

test('export enforces server-side step-up re-auth for stale sessions', async () => {
  const staleUser = { ...baseUser, last_sign_in_at: new Date(Date.now() - 3600_000).toISOString() };
  const h = harness({ user: staleUser });
  const response = await h.handler(h.request('POST'));
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.error, 'reauthentication_required');
  assert.deepEqual(h.events, ['getUser']);
});

test('export accepts valid password confirmation for stale sessions and rejects wrong password', async () => {
  const exportData = {
    exported_at: '2026-12-11T00:00:00.000Z',
    user_id: baseUser.id,
    profile: { id: baseUser.id },
    sports: [],
    teams: [],
    matches: [],
    bookings: [],
    ratings_received: [],
    ratings_given: [],
    reports_submitted: [],
    calendar_events: [],
    messages_sent: [],
    blocked_users: [],
  };
  const staleUser = { ...baseUser, last_sign_in_at: new Date(Date.now() - 3600_000).toISOString() };

  const bad = harness({ user: staleUser, rpcResult: { data: exportData, error: null }, passwordValid: false });
  const badRes = await bad.handler(bad.request('POST', { Authorization: 'Bearer test-user-jwt', 'Content-Type': 'application/json' }, { password: 'wrong' }));
  assert.equal(badRes.status, 403);
  assert.deepEqual(await badRes.json(), { error: 'invalid_reauthentication' });
  assert.deepEqual(bad.events, ['getUser', 'signInWithPassword:owner@example.test']);

  const ok = harness({ user: staleUser, rpcResult: { data: exportData, error: null }, passwordValid: true });
  const okRes = await ok.handler(ok.request('POST', { Authorization: 'Bearer test-user-jwt', 'Content-Type': 'application/json' }, { password: 'StrongPassword123' }));
  assert.equal(okRes.status, 200);
  assert.deepEqual(ok.events, ['getUser', 'signInWithPassword:owner@example.test', 'rpc:export_account_data_for_user']);
});

test('export enforces CORS origin allowlist without wildcard', async () => {
  const h = harness();
  const allowed = await h.handler(h.request('OPTIONS', { Origin: 'https://nepalsportleague.com' }));
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://nepalsportleague.com');
  assert.equal(allowed.headers.get('vary'), 'Origin');

  const blocked = await h.handler(h.request('POST', { Authorization: 'Bearer test-user-jwt', Origin: 'https://evil.example' }));
  assert.equal(blocked.status, 403);
  assert.deepEqual(await blocked.json(), { error: 'origin_not_allowed' });
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
});