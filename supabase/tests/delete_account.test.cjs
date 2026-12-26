const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/delete-account/index.ts');
const securityPath = resolve(__dirname, '../functions/_shared/security.ts');

function transpile(filePath) {
  return ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
}

async function invoke({
  userError = null,
  rpcError = null,
  deleteError = null,
  lastSignInAt = new Date().toISOString(),
  email = 'owner@example.test',
  password = undefined,
  passwordValid = true,
  origin = undefined,
  method = 'POST',
  envOverrides = {},
} = {}) {
  const events = [];
  let handler;
  const user = { id: 'test-user', email, last_sign_in_at: lastSignInAt };
  const userClient = {
    auth: {
      getUser: async () => {
        events.push('getUser');
        return { data: { user: userError ? null : user }, error: userError };
      },
      signInWithPassword: async ({ email: loginEmail, password: loginPassword }) => {
        events.push(`signInWithPassword:${loginEmail}`);
        if (passwordValid && loginEmail === email && loginPassword === password) {
          return { data: { user: { id: user.id } }, error: null };
        }
        return { data: { user: null }, error: { message: 'Invalid login credentials' } };
      },
    },
    rpc: async (name) => {
      events.push(`rpc:${name}`);
      return { data: null, error: rpcError };
    },
  };
  const adminClient = {
    rpc: async (name) => {
      events.push(`rpc:${name}`);
      return { data: null, error: rpcError };
    },
    auth: {
      admin: {
        deleteUser: async (userId) => {
          events.push(`deleteUser:${userId}`);
          return { error: deleteError };
        },
      },
    },
  };
  const clients = {
    'test-anon-key': userClient,
    'test-service-role-key': adminClient,
  };
  const supabase = {
    createClient: (_url, key) => {
      assert.ok(clients[key], 'handler requested a known test client');
      return clients[key];
    },
  };
  const env = {
    SUPABASE_URL: 'http://localhost',
    SUPABASE_ANON_KEY: 'test-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    ALLOWED_ORIGINS: 'https://nepalsportleague.com',
    ...envOverrides,
  };
  const context = vm.createContext({
    Deno: {
      env: { get: (name) => env[name] },
      serve: (registeredHandler) => { handler = registeredHandler; },
    },
    Response,
    Request,
    URL,
    console: { error() {} },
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
    if (name === 'npm:@supabase/supabase-js@2') return supabase;
    if (name === '../_shared/security.ts') return securityMod;
    throw new Error(`Unexpected import in delete-account: ${name}`);
  });

  const headers = { Authorization: 'Bearer test-jwt' };
  if (origin) headers.Origin = origin;
  if (password !== undefined) headers['Content-Type'] = 'application/json';

  const response = await handler(new Request('http://localhost/delete-account', {
    method,
    headers,
    ...(method === 'POST' && password !== undefined ? { body: JSON.stringify({ password }) } : {}),
  }));
  return { response, events };
}

test('anonymization RPC unauthenticated error stops before Auth deletion', async () => {
  const { response, events } = await invoke({ rpcError: { message: 'unauthenticated' } });
  assert.equal(response.status, 500);
  assert.deepEqual(events, ['getUser', 'rpc:delete_account_for_user']);
});

test('any anonymization RPC error stops before Auth deletion', async () => {
  const { response, events } = await invoke({ rpcError: { message: 'database unavailable' } });
  assert.equal(response.status, 500);
  assert.deepEqual(events, ['getUser', 'rpc:delete_account_for_user']);
});

test('successful anonymization is followed by Auth deletion', async () => {
  const { response, events } = await invoke();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(events, ['getUser', 'rpc:delete_account_for_user', 'deleteUser:test-user']);
});

test('invalid caller is rejected before RPC or Auth deletion', async () => {
  const { response, events } = await invoke({ userError: { message: 'invalid token' } });
  assert.equal(response.status, 401);
  assert.deepEqual(events, ['getUser']);
});

test('Auth deletion failure is surfaced after anonymization succeeds', async () => {
  const { response, events } = await invoke({ deleteError: { message: 'admin unavailable' } });
  assert.equal(response.status, 500);
  assert.deepEqual(events, ['getUser', 'rpc:delete_account_for_user', 'deleteUser:test-user']);
});

test('stale session without password is rejected with 403 reauthentication_required before RPC', async () => {
  const staleIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { response, events } = await invoke({ lastSignInAt: staleIso });
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.error, 'reauthentication_required');
  assert.deepEqual(events, ['getUser']);
});

test('stale session with valid password passes step-up verification', async () => {
  const staleIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { response, events } = await invoke({
    lastSignInAt: staleIso,
    password: 'StrongPassword123',
    passwordValid: true,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(events, ['getUser', 'signInWithPassword:owner@example.test', 'rpc:delete_account_for_user', 'deleteUser:test-user']);
});

test('synthetic @nsl.phone account rejects password step-up', async () => {
  const staleIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { response, events } = await invoke({
    email: '9779800000001@nsl.phone',
    lastSignInAt: staleIso,
    password: 'StrongPassword123',
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'invalid_reauthentication' });
  assert.deepEqual(events, ['getUser']);
});

test('invalid password returns 403 invalid_reauthentication before RPC', async () => {
  const staleIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { response, events } = await invoke({
    lastSignInAt: staleIso,
    password: 'wrong-password',
    passwordValid: false,
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'invalid_reauthentication' });
  assert.deepEqual(events, ['getUser', 'signInWithPassword:owner@example.test']);
});

test('CORS reflects allowlisted origin and rejects disallowed origins with 403', async () => {
  const allowed = await invoke({ origin: 'https://nepalsportleague.com', method: 'OPTIONS' });
  assert.equal(allowed.response.status, 204);
  assert.equal(allowed.response.headers.get('access-control-allow-origin'), 'https://nepalsportleague.com');
  assert.equal(allowed.response.headers.get('vary'), 'Origin');

  const blocked = await invoke({ origin: 'https://evil.example', method: 'POST' });
  assert.equal(blocked.response.status, 403);
  assert.deepEqual(await blocked.response.json(), { error: 'origin_not_allowed' });
  assert.equal(blocked.response.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(blocked.events, []);
});
