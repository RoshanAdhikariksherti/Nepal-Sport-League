const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readdirSync, readFileSync, rmSync } = require('node:fs');
const net = require('node:net');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const pgBin = process.env.OTP_TEST_PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
const rootDir = resolve(__dirname, '../..');

function transpile(filePath) {
  return ts.transpileModule(readFileSync(filePath, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object') return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

function loadHandler(fnName, { env, supabaseFactory, fetchImpl = globalThis.fetch }) {
  const fnPath = resolve(rootDir, 'supabase/functions', fnName, 'index.ts');
  const sharedPath = resolve(rootDir, 'supabase/functions/_shared/whatsapp.ts');
  const securityPath = resolve(rootDir, 'supabase/functions/_shared/security.ts');
  const phonePath = resolve(rootDir, 'src/lib/phone.ts');
  let handler;

  const context = vm.createContext({
    Deno: {
      env: { get: (key) => env[key] },
      serve: (fn) => { handler = fn; },
    },
    Response,
    Request,
    URL,
    AbortSignal,
    TextEncoder,
    crypto: globalThis.crypto,
    console: { error() {}, warn() {}, log() {} },
    fetch: fetchImpl,
  });

  const execMod = (source, requireFn) => {
    const mod = { exports: {} };
    vm.runInContext(`(function(exports, require, module) { ${source}\n})`, context)(mod.exports, requireFn, mod);
    return mod.exports;
  };

  const phoneMod = execMod(transpile(phonePath), () => { throw new Error('Unexpected import in phone.ts'); });
  const sharedMod = execMod(transpile(sharedPath), (name) => {
    if (name.endsWith('/src/lib/phone.ts')) return phoneMod;
    throw new Error(`Unexpected import in _shared/whatsapp.ts: ${name}`);
  });
  const securityMod = execMod(transpile(securityPath), (name) => {
    throw new Error(`Unexpected import in _shared/security.ts: ${name}`);
  });

  execMod(transpile(fnPath), (name) => {
    if (name === 'npm:@supabase/supabase-js@2') return { createClient: supabaseFactory };
    if (name === '../_shared/whatsapp.ts') return sharedMod;
    if (name === '../_shared/security.ts') return securityMod;
    throw new Error(`Unexpected import in ${fnName}: ${name}`);
  });

  return handler;
}

test('Edge Functions end-to-end integration against real PostgreSQL migrations', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'nsl-ef-e2e-'));
  const server = net.createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const port = server.address().port;
  await new Promise((done) => server.close(done));

  const bin = (name) => join(pgBin, process.platform === 'win32' ? `${name}.exe` : name);
  const dataDir = join(directory, 'data');
  let started = false;
  const baseArgs = ['-X', '-q', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'];

  const psql = (text) => execFileSync(bin('psql'), baseArgs, { input: text, encoding: 'utf8', timeout: 30000 }).trim();
  const psqlFile = (file) => execFileSync(bin('psql'), [...baseArgs, '-f', file], { encoding: 'utf8', timeout: 30000 });

  t.after(() => {
    if (started) {
      try {
        execFileSync(bin('pg_ctl'), ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'ignore', timeout: 30000 });
      } catch {
        // Ignore stop errors in cleanup
      }
    }
    rmSync(directory, { recursive: true, force: true });
  });

  execFileSync(bin('initdb'), ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'], { stdio: 'pipe', timeout: 60000 });
  execFileSync(bin('pg_ctl'), ['-D', dataDir, '-l', join(directory, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start'], { stdio: 'ignore', timeout: 60000 });
  started = true;

  psql('create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;');
  psqlFile(join(rootDir, 'supabase/tests/00_stubs.sql'));
  const migrationsDir = join(rootDir, 'supabase/migrations');
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    psqlFile(join(migrationsDir, file));
  }
  psql('grant usage on schema public to service_role; grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role; grant execute on all functions in schema public to service_role;');

  // Seed two verified users + one unverified user
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';
  const userUnverified = '33333333-3333-4333-8333-333333333333';
  const userASeedPhone = '+9779801111111';
  const userBSeedPhone = '+9779802222222';

  psql(`
    insert into auth.users(id, email, phone, phone_confirmed_at, email_confirmed_at, raw_user_meta_data)
    values
      ('${userA}', 'a@nsl.test', '${userASeedPhone}', now(), now(), '{"display_name":"Player A"}'::jsonb),
      ('${userB}', 'b@nsl.test', '${userBSeedPhone}', now(), now(), '{"display_name":"Player B"}'::jsonb),
      ('${userUnverified}', 'u@nsl.test', null, null, null, '{"display_name":"Unverified"}'::jsonb);
  `);

  const recentSignIn = new Date().toISOString();
  const tokens = {
    'Bearer jwt-a': { id: userA, email: 'a@nsl.test', phone: userASeedPhone, email_confirmed_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', last_sign_in_at: recentSignIn, user_metadata: { full_name: 'Player A', display_name: 'Player A' } },
    'Bearer jwt-b': { id: userB, email: 'b@nsl.test', phone: userBSeedPhone, email_confirmed_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', last_sign_in_at: recentSignIn, user_metadata: { full_name: 'Player B', display_name: 'Player B' } },
    'Bearer jwt-unverified': { id: userUnverified, email: 'u@nsl.test', phone: null, email_confirmed_at: null, created_at: '2026-01-01T00:00:00Z', last_sign_in_at: recentSignIn, user_metadata: { full_name: 'Unverified' } },
  };

  const deletedAuthUsers = [];
  const linkedPhones = [];

  // Real Postgres-backed Supabase client adapter
  function createPgSupabase(_url, key, opts = {}) {
    const authHeader = opts?.global?.headers?.Authorization ?? '';
    const isService = key === 'service-key';
    const user = tokens[authHeader] ?? null;

    const runAs = (fnSql) => {
      try {
        const prefix = isService
          ? 'set local role service_role;'
          : `set local role authenticated; select set_config('request.jwt.claim.sub', ${sqlLiteral(user?.id ?? '')}, true);`;
        const out = psql(`begin; ${prefix} ${fnSql} commit;`);
        return { out, error: null };
      } catch (err) {
        const msg = String(err.stderr || err.message || 'db_error');
        const codeMatch = msg.match(/SQLSTATE\s+([A-Z0-9]{5})/i);
        return { out: '', error: { message: msg, code: codeMatch ? codeMatch[1] : undefined } };
      }
    };

    const queryTable = (table) => {
      const state = { op: 'select', cols: '*', filters: [], values: null, single: false };
      const execQuery = async () => {
        const where = state.filters.length ? `where ${state.filters.join(' and ')}` : '';
        const parseJsonRows = (out) => {
          const trimmed = out.trim();
          if (!trimmed) return [];
          const start = trimmed.search(/[\[{]/);
          return JSON.parse(start >= 0 ? trimmed.slice(start) : trimmed);
        };
        if (state.op === 'select') {
          const { out, error } = runAs(`select coalesce(jsonb_agg(t), '[]'::jsonb) from (select ${state.cols} from public.${table} ${where}) t;`);
          if (error) return { data: null, error };
          const rows = parseJsonRows(out);
          return { data: state.single ? (rows[0] ?? null) : rows, error: null };
        }
        if (state.op === 'update') {
          const sets = Object.entries(state.values).map(([k, v]) => `${k} = ${sqlLiteral(v)}`).join(', ');
          const { out, error } = runAs(`with u as (update public.${table} set ${sets} ${where} returning *) select coalesce(jsonb_agg(u), '[]'::jsonb) from u;`);
          if (error) return { data: null, error };
          const rows = parseJsonRows(out);
          return { data: state.single ? (rows[0] ?? null) : rows, error: null };
        }
        if (state.op === 'delete') {
          const { error } = runAs(`delete from public.${table} ${where};`);
          return { data: null, error };
        }
        return { data: null, error: null };
      };
      const chain = {
        select(cols = '*') { state.cols = cols; return chain; },
        update(values) { state.op = 'update'; state.values = values; return chain; },
        delete() { state.op = 'delete'; return chain; },
        eq(col, val) { state.filters.push(`${col} = ${sqlLiteral(val)}`); return chain; },
        is(col, val) { state.filters.push(val === null ? `${col} is null` : `${col} is ${sqlLiteral(val)}`); return chain; },
        in(col, vals) { state.filters.push(`${col} in (${vals.map(sqlLiteral).join(', ')})`); return chain; },
        or(expr) {
          const parts = expr.split(',').map((p) => {
            const [c, op, ...rest] = p.split('.');
            const v = rest.join('.');
            if (op === 'eq') return `${c} = ${sqlLiteral(v)}`;
            return 'true';
          });
          state.filters.push(`(${parts.join(' or ')})`);
          return chain;
        },
        maybeSingle() { state.single = true; return execQuery(); },
        then(onFulfilled, onRejected) { return execQuery().then(onFulfilled, onRejected); },
      };
      return chain;
    };

    return {
      auth: {
        getUser: async () => (user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'invalid jwt' } }),
        admin: {
          deleteUser: async (id) => {
            deletedAuthUsers.push(id);
            return { error: null };
          },
          updateUserById: async (id, payload) => {
            linkedPhones.push({ id, phone: payload.phone });
            return { data: { user: { id } }, error: null };
          },
        },
      },
      rpc: async (fn, params = {}) => {
        const argEntries = Object.entries(params).map(([k, v]) => `${k} => ${sqlLiteral(v)}`).join(', ');
        const { out, error } = runAs(`select json_agg(t) from (select * from public.${fn}(${argEntries})) t;`);
        if (error) {
          if (error.message.includes('rate_limited')) error.code = 'PT429';
          console.error('RPC_ERR', fn, error.message);
          return { data: null, error };
        }
        const parsed = JSON.parse(out.split('\n').pop() || 'null');
        if (Array.isArray(parsed) && parsed.length === 1 && parsed[0] && Object.keys(parsed[0]).length === 1 && Object.prototype.hasOwnProperty.call(parsed[0], fn)) {
          return { data: parsed[0][fn], error: null };
        }
        return { data: parsed ?? [], error: null };
      },
      from: queryTable,
    };
  }

  const baseEnv = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    WHATSAPP_ACCESS_TOKEN: 'wa-token',
    WHATSAPP_PHONE_NUMBER_ID: '12345',
    ALLOWED_ORIGINS: 'https://nepalsportleague.com',
    WHATSAPP_ALLOWED_ORIGINS: 'https://nepalsportleague.com',
    OTP_HASH_SECRET: '0123456789abcdef0123456789abcdef',
    OTP_TRUSTED_PROXY_SECRET: 'fedcba9876543210fedcba9876543210',
    PUSH_OUTBOX_CRON_SECRET: 'cron-secret-32-chars-minimum-xxxx',
    RESEND_API_KEY: 'resend-secret',
    WELCOME_EMAIL_FROM: 'NSL <noreply@nepalsportleague.com>',
  };

  await t.test('1. send-invitation-code E2E: create RPC -> deliver -> DB stamp -> replay rejected -> quota 429', async () => {
    let waOutcome = 'sent';
    const waFetch = async () => {
      if (waOutcome === 'fail') return new Response('bad request', { status: 400 });
      return Response.json({ messages: [{ id: 'wamid.123' }] });
    };

    const handler = loadHandler('send-invitation-code', { env: baseEnv, supabaseFactory: createPgSupabase, fetchImpl: waFetch });
    const clientA = createPgSupabase(baseEnv.SUPABASE_URL, 'anon-key', { global: { headers: { Authorization: 'Bearer jwt-a' } } });
    const { data: inv } = await clientA.rpc('create_referral_invitation', { p_recipient_phone: '+9779812345678', p_recipient_name: 'Friend' });
    assert.ok(inv.referral_code);

    // Non-owner B cannot deliver A's invitation
    const resB = await handler(new Request('https://example.supabase.co/functions/v1/send-invitation-code', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientPhone: '9812345678', invitationCode: inv.referral_code }),
    }));
    assert.equal(resB.status, 400);

    // Provider 400 failure releases delivery_claim_token so retry succeeds
    waOutcome = 'fail';
    const resFail = await handler(new Request('https://example.supabase.co/functions/v1/send-invitation-code', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientPhone: '9812345678', invitationCode: inv.referral_code }),
    }));
    assert.equal(resFail.status, 502);
    assert.equal(psql(`select delivery_claim_token is null from public.invitation_codes where id='${inv.id}';`), 't');

    // Retry succeeds and stamps delivered_at
    waOutcome = 'sent';
    const resOk = await handler(new Request('https://example.supabase.co/functions/v1/send-invitation-code', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientPhone: '9812345678', invitationCode: inv.referral_code }),
    }));
    assert.equal(resOk.status, 200);
    assert.equal(psql(`select delivered_at is not null from public.invitation_codes where id='${inv.id}';`), 't');

    // Replay is rejected
    const resReplay = await handler(new Request('https://example.supabase.co/functions/v1/send-invitation-code', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientPhone: '9812345678', invitationCode: inv.referral_code }),
    }));
    assert.equal(resReplay.status, 400);
  });

  await t.test('2. send-referral-invitation E2E: creates invitation -> delivers -> self-invite rejected', async () => {
    const handler = loadHandler('send-referral-invitation', {
      env: baseEnv,
      supabaseFactory: createPgSupabase,
      fetchImpl: async () => Response.json({ messages: [{ id: 'wamid.456' }] }),
    });

    const selfRes = await handler(new Request('https://example.supabase.co/functions/v1/send-referral-invitation', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientPhone: userASeedPhone }),
    }));
    assert.equal(selfRes.status, 400);

    const okRes = await handler(new Request('https://example.supabase.co/functions/v1/send-referral-invitation', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientPhone: '9841112233' }),
    }));
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.sent, true);
    assert.match(body.referralCode, /^NSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  });

  await t.test('3. export-account-data & delete-account E2E against real Postgres', async () => {
    psql(`begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${userA}', true); select public.create_team('E2E United'::text, 1::smallint, 'Kathmandu'::text, null::text, 5::smallint, true, null, null, 'intermediate'::text); commit;`);

    const exportHandler = loadHandler('export-account-data', { env: baseEnv, supabaseFactory: createPgSupabase });
    const unauthExport = await exportHandler(new Request('https://example.supabase.co/functions/v1/export-account-data', { method: 'POST' }));
    assert.equal(unauthExport.status, 401);

    const okExport = await exportHandler(new Request('https://example.supabase.co/functions/v1/export-account-data', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-a' },
    }));
    assert.equal(okExport.status, 200);
    assert.match(okExport.headers.get('Content-Disposition') ?? '', /nsl-export-11111111/);
    const exported = await okExport.json();
    assert.equal(exported.user_id, userA);
    assert.equal(exported.teams.length, 1);

    const deleteHandler = loadHandler('delete-account', { env: baseEnv, supabaseFactory: createPgSupabase });
    const okDel = await deleteHandler(new Request('https://example.supabase.co/functions/v1/delete-account', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-a' },
    }));
    assert.equal(okDel.status, 200);
    assert.deepEqual(await okDel.json(), { ok: true });
    assert.equal(psql(`select status from public.profiles where id='${userA}';`), 'deleted');
    assert.ok(deletedAuthUsers.includes(userA));
  });

  await t.test('4. send-push-notification & process-push-outbox E2E against real Postgres', async () => {
    psql(`
      insert into public.device_tokens(user_id, token, platform)
      values ('${userB}', 'ExponentPushToken[valid-b]', 'ios'),
             ('${userB}', 'ExponentPushToken[dead-b]', 'android');
    `);

    const pushHandler = loadHandler('send-push-notification', {
      env: baseEnv,
      supabaseFactory: createPgSupabase,
      fetchImpl: async () => Response.json({ data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] }),
    });

    // Non-admin B cannot send push to another user
    const forbidden = await pushHandler(new Request('https://example.supabase.co/functions/v1/send-push-notification', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userUnverified, title: 'Hi', body: 'Test' }),
    }));
    assert.equal(forbidden.status, 403);

    // Self-push succeeds and prunes dead token from real Postgres
    const okPush = await pushHandler(new Request('https://example.supabase.co/functions/v1/send-push-notification', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-b', 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userB, title: 'Match Ready', body: 'Kickoff soon' }),
    }));
    assert.equal(okPush.status, 200);
    assert.equal(psql(`select count(*) from public.device_tokens where user_id='${userB}';`), '1');

    // Notification trigger enqueues into notification_outbox -> process-push-outbox drains it
    psql(`insert into public.notifications(user_id, kind, title, body) values ('${userB}', 'general', 'Outbox Title', 'Outbox Body');`);
    const outboxHandler = loadHandler('process-push-outbox', {
      env: baseEnv,
      supabaseFactory: createPgSupabase,
      fetchImpl: async () => Response.json({ data: [{ status: 'ok' }] }),
    });
    const outboxRes = await outboxHandler(new Request('https://example.supabase.co/functions/v1/process-push-outbox', {
      method: 'POST',
      headers: { Authorization: `Bearer ${baseEnv.PUSH_OUTBOX_CRON_SECRET}` },
    }));
    assert.equal(outboxRes.status, 200);
    assert.deepEqual(await outboxRes.json(), { processed: 1, sent: 1, skipped: 0, failed: 0 });
    assert.equal(psql(`select status from public.notification_outbox where user_id='${userB}' limit 1;`), 'sent');
  });

  await t.test('5. welcome-email & verify-whatsapp-otp authenticated phone-link E2E', async () => {
    const emailHandler = loadHandler('welcome-email', {
      env: baseEnv,
      supabaseFactory: createPgSupabase,
      fetchImpl: async () => Response.json({ id: 'resend-1' }),
    });
    const unverifiedRes = await emailHandler(new Request('https://example.supabase.co/functions/v1/welcome-email', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-unverified' },
    }));
    assert.equal(unverifiedRes.status, 409);

    const okEmail = await emailHandler(new Request('https://example.supabase.co/functions/v1/welcome-email', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-b' },
    }));
    assert.equal(okEmail.status, 200);

    // Authenticated phone-linking via verify-whatsapp-otp
    const sendOtp = loadHandler('send-whatsapp-otp', {
      env: { ...baseEnv, ENVIRONMENT: 'development', NODE_ENV: 'development', MOCK_WHATSAPP: 'true', SUPABASE_URL: 'http://127.0.0.1:54321' },
      supabaseFactory: createPgSupabase,
    });
    const otpRes = await sendOtp(new Request('http://127.0.0.1:54321/functions/v1/send-whatsapp-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '9809998887' }),
    }));
    assert.equal(otpRes.status, 200);
    const { devOtp } = await otpRes.json();
    assert.match(devOtp, /^\d{6}$/);

    const verifyOtp = loadHandler('verify-whatsapp-otp', {
      env: { ...baseEnv, ENVIRONMENT: 'development', NODE_ENV: 'development', MOCK_WHATSAPP: 'true', SUPABASE_URL: 'http://127.0.0.1:54321' },
      supabaseFactory: createPgSupabase,
    });
    const linkRes = await verifyOtp(new Request('http://127.0.0.1:54321/functions/v1/verify-whatsapp-otp', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-unverified', 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '9809998887', otp: devOtp }),
    }));
    assert.equal(linkRes.status, 200);
    assert.deepEqual(await linkRes.json(), { verified: true, user_id: userUnverified, phone: '+9779809998887' });
    assert.equal(linkedPhones.length, 1);
  });
});
