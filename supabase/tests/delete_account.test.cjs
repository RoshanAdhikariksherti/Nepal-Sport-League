const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/delete-account/index.ts');

async function invoke({ userError = null, rpcError = null, deleteError = null } = {}) {
  const events = [];
  let handler;
  const user = { id: 'test-user' };
  const userClient = {
    auth: {
      getUser: async () => {
        events.push('getUser');
        return { data: { user: userError ? null : user }, error: userError };
      },
    },
    rpc: async (name) => {
      events.push(`rpc:${name}`);
      return { data: null, error: rpcError };
    },
  };
  const adminClient = {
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
  };
  const context = vm.createContext({
    Deno: {
      env: { get: (name) => env[name] },
      serve: (registeredHandler) => { handler = registeredHandler; },
    },
    Response,
    console: { error() {} },
  });
  const source = readFileSync(handlerPath, 'utf8');
  const javascript = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  const wrapper = vm.runInContext(`(function(exports, require, module) { ${javascript}\n})`, context);
  wrapper(module.exports, (name) => {
    assert.equal(name, 'npm:@supabase/supabase-js@2');
    return supabase;
  }, module);

  const response = await handler(new Request('http://localhost/delete-account', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-jwt' },
  }));
  return { response, events };
}

test('anonymization RPC unauthenticated error stops before Auth deletion', async () => {
  const { response, events } = await invoke({ rpcError: { message: 'unauthenticated' } });
  assert.equal(response.status, 500);
  assert.deepEqual(events, ['getUser', 'rpc:delete_my_account']);
});

test('any anonymization RPC error stops before Auth deletion', async () => {
  const { response, events } = await invoke({ rpcError: { message: 'database unavailable' } });
  assert.equal(response.status, 500);
  assert.deepEqual(events, ['getUser', 'rpc:delete_my_account']);
});

test('successful anonymization is followed by Auth deletion', async () => {
  const { response, events } = await invoke();
  assert.equal(response.status, 200);
  assert.deepEqual(events, ['getUser', 'rpc:delete_my_account', 'deleteUser:test-user']);
});

test('invalid caller is rejected before RPC or Auth deletion', async () => {
  const { response, events } = await invoke({ userError: { message: 'invalid token' } });
  assert.equal(response.status, 401);
  assert.deepEqual(events, ['getUser']);
});

test('Auth deletion failure is surfaced after anonymization succeeds', async () => {
  const { response, events } = await invoke({ deleteError: { message: 'admin unavailable' } });
  assert.equal(response.status, 500);
  assert.deepEqual(events, ['getUser', 'rpc:delete_my_account', 'deleteUser:test-user']);
});
