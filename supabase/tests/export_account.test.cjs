const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/export-account-data/index.ts');
const user = {
  id: 'owner-uuid', email: 'owner@example.test', phone: '+9779800000001',
  created_at: '2026-01-01T00:00:00.000Z',
};

function harness({ userResult = { data: { user }, error: null }, rpcResult = { data: { profile: { id: user.id }, matches: [] }, error: null } } = {}) {
  const events = [];
  let handler;
  const userClient = {
    auth: { getUser: async () => { events.push('getUser'); return userResult; } },
    rpc: async (name) => { events.push(`rpc:${name}`); return rpcResult; },
    from: (table) => {
      events.push(`from:${table}`);
      const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) };
      return query;
    },
  };
  const context = vm.createContext({
    Deno: { env: { get: (key) => ({ SUPABASE_URL: 'http://localhost', SUPABASE_ANON_KEY: 'test-anon' })[key] }, serve: (fn) => { handler = fn; } },
    console: { error() {}, warn() {}, log() {} }, Response, Request,
  });
  const source = ts.transpileModule(readFileSync(handlerPath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  const wrapper = vm.runInContext(`(function(exports, require, module) { ${source}\n})`, context);
  wrapper(module.exports, (name) => {
    assert.equal(name, 'npm:@supabase/supabase-js@2');
    return { createClient: () => userClient };
  }, module);
  return { handler, events, request: (method = 'GET', headers = { Authorization: 'Bearer test-user-jwt' }) => new Request('http://localhost/export', { method, headers }) };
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
  assert.deepEqual(h.events, ['getUser', 'rpc:export_my_account_data']);
});

test('export returns the authenticated user data from the complete RPC result', async () => {
  const exportData = { exported_at: '2026-12-11T00:00:00.000Z', user_id: user.id, profile: { id: user.id }, sports: [], teams: [], matches: [], bookings: [], ratings_received: [], ratings_given: [], reports_submitted: [], calendar_events: [] };
  const h = harness({ rpcResult: { data: exportData, error: null } });
  const response = await h.handler(h.request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-disposition'), `attachment; filename="nsl-export-${user.id}.json"`);
  assert.deepEqual(await response.json(), { ...exportData, account: user });
  assert.deepEqual(h.events, ['getUser', 'rpc:export_my_account_data']);
});

test('export rejects a malformed or incomplete RPC payload', async () => {
  const h = harness({ rpcResult: { data: { profile: { id: user.id }, sports: [] }, error: null } });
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