const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const handlerPath = resolve(__dirname, '../functions/sign-cloudinary-upload/index.ts');
const securityPath = resolve(__dirname, '../functions/_shared/security.ts');

function transpile(filePath) {
  return ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
}

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const TEAM_ID = '33333333-3333-4333-8333-333333333333';

function harness({
  user = { id: USER_ID },
  authError = null,
  quotaError = null,
  teamAccess = { my_role: 'captain', is_platform_admin: false },
  teamAccessError = null,
  origin = undefined,
} = {}) {
  let handler;
  const rpcs = [];
  const env = {
    SUPABASE_URL: 'http://localhost',
    SUPABASE_ANON_KEY: 'test-anon-key',
    CLOUDINARY_CLOUD_NAME: 'test-cloud',
    CLOUDINARY_API_KEY: 'test-key',
    CLOUDINARY_API_SECRET: 'test-secret',
    CLOUDINARY_FOLDER_PREFIX: 'nsl',
    ALLOWED_ORIGINS: 'https://nepalsportleague.com',
  };
  const context = vm.createContext({
    Deno: {
      env: { get: (k) => env[k] },
      serve: (fn) => { handler = fn; },
    },
    Response,
    Request,
    URL,
    TextEncoder,
    crypto: globalThis.crypto,
    console: { error() {}, warn() {}, log() {} },
  });

  const execMod = (filePath, requireFn) => {
    const mod = { exports: {} };
    vm.runInContext(`(function(exports, require, module) { ${transpile(filePath)}\n})`, context)(mod.exports, requireFn, mod);
    return mod.exports;
  };
  const securityMod = execMod(securityPath, () => { throw new Error('unexpected import'); });
  execMod(handlerPath, (name) => {
    if (name === 'npm:@supabase/supabase-js@2') {
      return {
        createClient: () => ({
          auth: { getUser: async () => ({ data: { user }, error: authError }) },
          rpc: async (fn) => {
            rpcs.push(fn);
            if (fn === 'claim_cloudinary_upload_quota') return { error: quotaError };
            if (fn === 'get_team_profile') return { data: teamAccess, error: teamAccessError };
            throw new Error(`Unexpected RPC: ${fn}`);
          },
        }),
      };
    }
    if (name === '../_shared/security.ts') return securityMod;
    throw new Error(`Unexpected import: ${name}`);
  });

  const post = (body, auth = 'Bearer test-jwt') =>
    handler(new Request('http://localhost/sign-cloudinary-upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: auth } : {}),
        ...(origin ? { Origin: origin } : {}),
      },
      body: JSON.stringify(body),
    }));

  return { post, rpcs };
}

test('sign-cloudinary-upload rejects unauthenticated and disallowed origins', async () => {
  const unauth = harness();
  assert.equal((await unauth.post({ bucket: 'avatars', ownerId: USER_ID, publicId: '1700000000-abcd12' }, null)).status, 401);

  const badOrigin = harness({ origin: 'https://evil.example' });
  assert.equal((await badOrigin.post({ bucket: 'avatars', ownerId: USER_ID, publicId: '1700000000-abcd12' })).status, 403);
});

test('sign-cloudinary-upload enforces rate limit quota', async () => {
  const h = harness({ quotaError: { code: 'PT429', message: 'rate_limited' } });
  const res = await h.post({ bucket: 'avatars', ownerId: USER_ID, publicId: '1700000000-abcd12' });
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: 'rate_limited' });
});

test('sign-cloudinary-upload blocks uploading another user avatar and non-admin team logo', async () => {
  const h1 = harness();
  assert.equal((await h1.post({ bucket: 'avatars', ownerId: OTHER_ID, publicId: '1700000000-abcd12' })).status, 403);

  const h2 = harness({ teamAccess: { my_role: 'player', is_platform_admin: false } });
  assert.equal((await h2.post({ bucket: 'team-logos', ownerId: TEAM_ID, publicId: '1700000000-abcd12' })).status, 403);
});

test('sign-cloudinary-upload signs with overwrite=false and returns maxFileSizeBytes', async () => {
  const h = harness();
  const res = await h.post({ bucket: 'avatars', ownerId: USER_ID, publicId: '1700000000-abcd12' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.folder, `nsl/${USER_ID}`);
  assert.equal(body.overwrite, false);
  assert.equal(body.maxFileSizeBytes, 5 * 1024 * 1024);
  assert.match(body.signature, /^[0-9a-f]{40}$/);
  assert.deepEqual(h.rpcs, ['claim_cloudinary_upload_quota']);
});
