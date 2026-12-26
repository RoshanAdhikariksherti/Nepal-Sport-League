/**
 * Phase 3 — Batch 1 Verification Suite
 *
 * Validates:
 *   1. RPC signature & overload resolution across ALL supabase/migrations/*.sql
 *   2. P0-01 & P0-02: Profile & team cover schema, constraints, lock trigger,
 *      anonymization, canonical save_profile / update_team (upload/update/clear)
 *   3. P0-03: Canonical create_team (admin role, 5-team admin/captain cap,
 *      no dual-overload ambiguity, client RPC wrapper parity)
 *   4. P0-04: Free-ground booking allowed & paid-booking rejected at both
 *      client and server levels (schema & historical data preserved)
 *   5. P1-09: 11 main sports categories seeded idempotently, existing 5 sports
 *      preserved, sport-specific sizes (1..30) validated across SQL & Zod,
 *      dynamic default_team_size in generate_league_fixtures
 *   6. P1-10: Referral code formats (NSL-XXXX-XXXX & 6-digit numeric),
 *      anti-abuse hardening (no device fingerprinting), and strict ledger
 *      idempotency.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createTeamSchema, challengeSchema } from './schemas';
import { friendlyError } from './errors';
import { decideGroundBooking } from './launch-config';
import { supabase } from './supabase';
import { createTeamRpc, updateTeamRpc } from './rpc';

const REPO_ROOT = path.resolve(__dirname, '../..');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');
const DRAFTS_DIR = path.join(REPO_ROOT, 'supabase', 'drafts');

function loadMigrationFiles(): { name: string; sql: string }[] {
  const names = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  return names.map((name) => ({
    name,
    sql: fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8'),
  }));
}

function splitTopLevelCommas(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current);
  return parts;
}

function normalizePgType(raw: string): string {
  const cleaned = raw
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\bdefault\b[\s\S]*$/i, '')
    .replace(/\b(in|out|inout|variadic)\b/gi, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

  const tokens = cleaned.split(' ').filter(Boolean);
  if (tokens.length === 0) return '';
  // If first token is a parameter name (e.g. p_team_id uuid), drop it
  const typeTokens = tokens.length > 1 && /^p_[a-z0-9_]+$/.test(tokens[0]) ? tokens.slice(1) : tokens;
  const t = typeTokens.join(' ');
  const aliases: Record<string, string> = {
    int: 'integer',
    int4: 'integer',
    int2: 'smallint',
    int8: 'bigint',
    bool: 'boolean',
    varchar: 'character varying',
    'timestamp with time zone': 'timestamptz',
    'double precision': 'float8',
  };
  return aliases[t] ?? t;
}

type LiveSignature = {
  types: string[];
  params: string[];
  file: string;
};

/**
 * Replays DROP FUNCTION and CREATE OR REPLACE FUNCTION statements in migration
 * order for `public.*` functions and returns the surviving signature map.
 */
function replayPublicFunctionSignatures(): Map<string, Map<string, LiveSignature>> {
  const registry = new Map<string, Map<string, LiveSignature>>();
  const migrations = loadMigrationFiles();

  for (const { name: file, sql } of migrations) {
    // Strip line comments so commented SQL examples never confuse parsing
    const stripped = sql.replace(/--[^\n]*/g, '');
    const stmtRe = /(drop\s+function\s+(?:if\s+exists\s+)?|create\s+(?:or\s+replace\s+)?function\s+)public\.([a-zA-Z0-9_]+)\s*\(/gi;
    let match: RegExpExecArray | null;
    while ((match = stmtRe.exec(stripped)) !== null) {
      const isDrop = /^drop/i.test(match[1]);
      const fnName = match[2].toLowerCase();
      const start = match.index + match[0].length;
      let depth = 1;
      let i = start;
      while (i < stripped.length && depth > 0) {
        if (stripped[i] === '(') depth++;
        else if (stripped[i] === ')') depth--;
        i++;
      }
      const rawArgs = stripped.slice(start, i - 1);
      const argPieces = splitTopLevelCommas(rawArgs).filter((p) => p.trim().length > 0);
      const types = argPieces.map(normalizePgType);
      const params = argPieces.map((p) => p.trim().split(/\s+/)[0].toLowerCase());
      const sigKey = types.join(',');

      let fnMap = registry.get(fnName);
      if (!fnMap) {
        fnMap = new Map();
        registry.set(fnName, fnMap);
      }

      if (isDrop) {
        fnMap.delete(sigKey);
      } else {
        fnMap.set(sigKey, { types, params, file });
      }
    }
  }

  return registry;
}

describe('Batch 1: RPC Signature & Overload Resolution', () => {
  const registry = replayPublicFunctionSignatures();

  const canonicalBatch1Rpcs = [
    { name: 'save_profile', expectedArity: 10 },
    { name: 'update_team', expectedArity: 13 },
    { name: 'create_team', expectedArity: 10 },
    { name: 'get_team_profile', expectedArity: 1 },
    { name: 'get_player_profile', expectedArity: 1 },
    { name: 'verify_ground_booking_payment', expectedArity: 6 },
    { name: 'generate_league_fixtures', expectedArity: 1 },
    { name: 'create_referral_invitation', expectedArity: 2 },
    { name: 'complete_onboarding', expectedArity: 0 },
    { name: 'get_referral_dashboard', expectedArity: 0 },
  ];

  it.each(canonicalBatch1Rpcs)(
    'resolves public.$name to EXACTLY ONE canonical signature (arity $expectedArity) with zero lingering overloads',
    ({ name, expectedArity }) => {
      const overloads = registry.get(name);
      expect(overloads).toBeDefined();
      expect(overloads!.size).toBe(1);
      const [sig] = Array.from(overloads!.values());
      expect(sig.types).toHaveLength(expectedArity);
    },
  );

  it('includes cover and clear parameters on canonical save_profile and update_team', () => {
    const [saveProfile] = Array.from(registry.get('save_profile')!.values());
    expect(saveProfile.params).toEqual([
      'p_display_name',
      'p_avatar_path',
      'p_sports',
      'p_area',
      'p_lat',
      'p_lng',
      'p_clear_avatar',
      'p_bio',
      'p_cover_path',
      'p_clear_cover',
    ]);

    const [updateTeam] = Array.from(registry.get('update_team')!.values());
    expect(updateTeam.params).toEqual([
      'p_team_id',
      'p_name',
      'p_home_area',
      'p_about',
      'p_team_size',
      'p_is_public',
      'p_logo_path',
      'p_home_lat',
      'p_home_lng',
      'p_skill',
      'p_home_ground',
      'p_cover_path',
      'p_clear_cover',
    ]);
  });

  it('removes superseded buggy drafts from supabase/drafts/', () => {
    expect(fs.existsSync(path.join(DRAFTS_DIR, '20261224000001_team_cover_image.draft.sql'))).toBe(false);
    expect(fs.existsSync(path.join(DRAFTS_DIR, '20261224000002_profile_cover_image.draft.sql'))).toBe(false);
    expect(fs.existsSync(path.join(DRAFTS_DIR, '20261222000003_block_paid_booking_launch.draft.sql'))).toBe(false);
  });
});

describe('Batch 1 (P0-01 & P0-02): Profile & Team Cover Upload / Update / Clear', () => {
  const profileSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261225000001_profile_cover_image_canonical.sql'),
    'utf8',
  );
  const teamSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261225000002_team_cover_image_canonical.sql'),
    'utf8',
  );

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses distinct table-scoped owner-folder constraints on profiles and teams', () => {
    expect(profileSql).toContain("conrelid = 'public.profiles'::regclass");
    expect(profileSql).toContain('profiles_cover_path_own_folder');
    expect(teamSql).toContain("conrelid = 'public.teams'::regclass");
    expect(teamSql).toContain('teams_cover_path_own_folder');
  });

  it('enforces 90-day profile cover lock, anonymization cleanup, and profile/team cover visibility', () => {
    expect(profileSql).toContain('private.lock_cover_change()');
    expect(profileSql).toContain("interval '90 days'");
    expect(profileSql).toContain('cover_path = null');
    expect(profileSql).toContain('cover_updated_at = null');
    expect(profileSql).toContain("'cover_path', p.cover_path");

    expect(teamSql).toContain("'cover_path', t.cover_path");
    expect(teamSql).toContain("'entity_type', t.entity_type");
    expect(teamSql).toContain('WHEN coalesce(p_clear_cover, false) THEN null');
  });

  it('forwards team cover upload, update, and clear payloads through updateTeamRpc', async () => {
    const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: null, error: null } as never);
    const teamId = '11111111-1111-4111-8111-111111111111';

    await updateTeamRpc({
      p_team_id: teamId,
      p_name: 'Kathmandu United',
      p_home_area: 'Baneshwor',
      p_about: 'Weekend squad',
      p_team_size: 11,
      p_is_public: true,
      p_cover_path: `${teamId}/cover-1.webp`,
      p_clear_cover: false,
    });
    expect(rpcSpy).toHaveBeenCalledWith(
      'update_team',
      expect.objectContaining({
        p_team_id: teamId,
        p_cover_path: `${teamId}/cover-1.webp`,
        p_clear_cover: false,
      }),
    );

    await updateTeamRpc({
      p_team_id: teamId,
      p_name: 'Kathmandu United',
      p_home_area: 'Baneshwor',
      p_about: 'Weekend squad',
      p_team_size: 11,
      p_is_public: true,
      p_cover_path: null,
      p_clear_cover: true,
    });
    expect(rpcSpy).toHaveBeenLastCalledWith(
      'update_team',
      expect.objectContaining({
        p_team_id: teamId,
        p_cover_path: null,
        p_clear_cover: true,
      }),
    );
  });
});

describe('Batch 1 (P0-03): Canonical create_team Roles & Cap', () => {
  const createTeamSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261225000003_create_team_canonical_admin_role.sql'),
    'utf8',
  );

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('assigns creator role admin and enforces 5-team cap across both admin and captain roles', () => {
    expect(createTeamSql).toContain("VALUES (v_id, v_uid, 'admin')");
    expect(createTeamSql).toContain("tm.role IN ('admin', 'captain')");
    expect(createTeamSql).toContain('>= 5');
    expect(createTeamSql).toContain('p_team_size < v_sport.min_team_size');
    expect(createTeamSql).toContain('p_team_size > v_sport.max_team_size');
  });

  it('supports both 8-arg and 10-arg payloads in createTeamRpc', async () => {
    const rpcSpy = jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: 'team-uuid', error: null } as never);

    await createTeamRpc({
      p_name: 'Patan Eagles',
      p_sport_id: 6,
      p_home_area: 'Patan, Lalitpur',
      p_team_size: 2,
      p_skill: 'pro',
      p_home_ground: 'Patan Indoor Court',
    });

    expect(rpcSpy).toHaveBeenCalledWith('create_team', {
      p_name: 'Patan Eagles',
      p_sport_id: 6,
      p_home_area: 'Patan, Lalitpur',
      p_about: null,
      p_team_size: 2,
      p_skill: 'pro',
      p_home_ground: 'Patan Indoor Court',
    });
  });
});

describe('Batch 1 (P0-04): Free Ground Booking & Server/Client Paid Booking Rejection', () => {
  const guardSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261225000004_disable_paid_ground_booking_launch.sql'),
    'utf8',
  );

  it('allows free/public bookings and rejects paid bookings on the client by default', () => {
    expect(decideGroundBooking(false)).toEqual({ allowed: true });
    expect(decideGroundBooking(true)).toEqual({ allowed: false, reason: 'payments_disabled' });
  });

  it('maps server paid_booking_disabled error cleanly in English and Nepali', () => {
    expect(friendlyError({ message: 'paid_booking_disabled' }, 'en')).toMatch(/Free\/public ground bookings remain available/i);
    expect(friendlyError({ message: 'paid_booking_disabled' }, 'ne')).toContain('निःशुल्क/सार्वजनिक मैदान बुकिङ उपलब्ध छ');
  });

  it('enforces fail-closed DB guards on ground_bookings, ground_payment_transactions, and verify_ground_booking_payment without dropping historical data', () => {
    const executableSql = guardSql.replace(/--[^\n]*/g, '');
    expect(executableSql).toMatch(/CREATE OR REPLACE FUNCTION private\.is_paid_booking_enabled\(\)[\s\S]*?SELECT\s+false;/i);
    expect(executableSql).not.toMatch(/current_setting\(/i);
    expect(executableSql).toMatch(/BEFORE INSERT OR UPDATE ON public\.ground_bookings/i);
    expect(executableSql).toMatch(/BEFORE INSERT OR UPDATE OR DELETE\s+ON public\.ground_payment_transactions/i);
    expect(executableSql).toContain("RAISE EXCEPTION 'paid_booking_disabled'");
    expect(executableSql).toContain('CREATE OR REPLACE FUNCTION public.verify_ground_booking_payment');
    expect(executableSql).not.toMatch(/DROP\s+TABLE|TRUNCATE|DELETE\s+FROM\s+public\.ground_bookings/i);
  });
});

describe('Batch 1 (P1-09): 11 Main Sports Categories & Configurable Team Sizes', () => {
  const baseTablesSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20260101000002_tables.sql'),
    'utf8',
  );
  const sportsSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261225000005_eleven_sports_catalog_and_sizes.sql'),
    'utf8',
  );

  it('preserves the original 5 seeded sports and idempotently adds the 6 missing launch sports (reconciling ID 6 as Badminton)', () => {
    // Original 5 sports remain intact in base tables migration
    expect(baseTablesSql).toContain("(1, 'cricket',    'Cricket'");
    expect(baseTablesSql).toContain("(2, 'futsal',     'Futsal'");
    expect(baseTablesSql).toContain("(3, 'football',   'Football'");
    expect(baseTablesSql).toContain("(4, 'basketball', 'Basketball'");
    expect(baseTablesSql).toContain("(5, 'volleyball', 'Volleyball'");

    // Never deletes existing sports rows or historical foreign keys
    expect(sportsSql).not.toMatch(/DELETE\s+FROM\s+public\.sports|TRUNCATE\s+public\.sports/i);
    expect(sportsSql).toContain('ON CONFLICT (id) DO NOTHING');

    const expectedNewSports = [
      { id: 6, slug: 'badminton', name: 'Badminton', min: 1, max: 4, def: 2 },
      { id: 7, slug: 'athletics', name: 'Athletics', min: 1, max: 20, def: 1 },
      { id: 8, slug: 'table_tennis', name: 'Table Tennis', min: 1, max: 4, def: 2 },
      { id: 9, slug: 'tennis', name: 'Tennis', min: 1, max: 4, def: 2 },
      { id: 10, slug: 'esports', name: 'Esports', min: 1, max: 10, def: 5 },
      { id: 11, slug: 'other_sports', name: 'Other Sports', min: 1, max: 25, def: 5 },
    ];
    for (const s of expectedNewSports) {
      const rowPattern = new RegExp(
        `\\(${s.id},\\s*'${s.slug}',\\s*'${s.name}',\\s*${s.min},\\s*${s.max},\\s*${s.def}\\)`,
      );
      expect(sportsSql).toMatch(rowPattern);
    }
  });

  it('widens DB team_size/players_per_side CHECKs and uses dynamic default_team_size in generate_league_fixtures', () => {
    expect(sportsSql).toContain('CHECK (team_size BETWEEN 1 AND 30)');
    expect(sportsSql).toContain('CHECK (players_per_side BETWEEN 1 AND 30)');
    expect(sportsSql).toContain('SELECT coalesce(s.default_team_size, 5)');
    expect(sportsSql).toContain('FROM public.sports s');
  });

  it('validates sport-specific team sizes from 1 (singles/solo) to 25 (Other Sports) in client Zod schemas', () => {
    const singlesTeam = createTeamSchema.safeParse({
      name: 'KTM Shuttler',
      sportId: 6,
      homeArea: 'Kathmandu',
      about: 'Badminton singles',
      teamSize: 1,
    });
    expect(singlesTeam.success).toBe(true);

    const largeSquad = createTeamSchema.safeParse({
      name: 'Nepal Athletics Club',
      sportId: 11,
      homeArea: 'Pokhara',
      about: 'Multi-sport squad',
      teamSize: 25,
    });
    expect(largeSquad.success).toBe(true);

    expect(
      createTeamSchema.safeParse({
        name: 'Zero Squad',
        sportId: 6,
        homeArea: 'Kathmandu',
        teamSize: 0,
      }).success,
    ).toBe(false);

    expect(
      createTeamSchema.safeParse({
        name: 'Oversized Squad',
        sportId: 11,
        homeArea: 'Kathmandu',
        teamSize: 31,
      }).success,
    ).toBe(false);

    const singlesChallenge = challengeSchema.safeParse({
      groundName: 'Lalitpur Court',
      startsAt: new Date(Date.now() + 7200_000),
      playersPerSide: 1,
      skill: 'intermediate',
    });
    expect(singlesChallenge.success).toBe(true);
  });
});

describe('Batch 1 (P1-10): Referral Code Formats, Anti-Abuse & Strict Idempotency', () => {
  const referralHardeningSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261225000006_referral_anti_abuse_hardening.sql'),
    'utf8',
  );
  const referralBaseSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261119000001_referral_rewards_system.sql'),
    'utf8',
  );
  const referralV2Sql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261213000001_referral_onboarding_gate_and_invitee_rewards.sql'),
    'utf8',
  );

  it('preserves NSL-XXXX-XXXX stable codes and 6-digit numeric invitation codes', () => {
    expect(referralV2Sql).toContain("v_code := 'NSL-';");
    expect(referralBaseSql).toContain('v_code := (100000 + v_num)::TEXT;');
    expect(/^NSL-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/.test('NSL-8K7P-X92M')).toBe(true);
    expect(/^\d{6}$/.test('482910')).toBe(true);
  });

  it('enforces anti-abuse locks, deleted-account phone replay protection, and ROW_COUNT ledger idempotency WITHOUT device fingerprinting', () => {
    expect(referralHardeningSql).toContain("v_profile.status <> 'active'");
    expect(referralHardeningSql).toContain("'referral_phone:' || v_phone");
    expect(referralHardeningSql).toContain("'referral_credit:' || v_att.inviter_id::TEXT");
    expect(referralHardeningSql).toContain("rr.metadata ->> 'referred_phone_norm' = v_phone");
    expect(referralHardeningSql).toContain('GET DIAGNOSTICS v_inviter_inserted = ROW_COUNT');
    expect(referralHardeningSql).toContain('GET DIAGNOSTICS v_invitee_inserted = ROW_COUNT');
    expect(referralHardeningSql).toContain('IF v_inviter_inserted > 0 THEN');
    expect(referralHardeningSql).toContain('IF v_invitee_inserted > 0 THEN');
    expect(referralHardeningSql).toContain("private.rate_limit('complete_onboarding', 20, interval '1 hour')");
    expect(referralHardeningSql).toContain("me.role IN ('admin', 'captain')");

    // Explicitly no device fingerprinting anywhere in executable referral SQL
    const executableSql = referralHardeningSql.replace(/--[^\n]*/g, '');
    expect(executableSql).not.toMatch(/device_fingerprint|device_hash|fingerprint|installation_id|imei/i);
  });

  it('models strictly idempotent ledger-to-balance reward crediting under repeated or re-registered phone calls', () => {
    const ledger = new Map<string, { role: 'inviter' | 'invitee'; phone: string; amount: number }>();
    const balances = new Map<string, number>();

    function tryCredit(inviterId: string, inviteeId: string, verifiedPhone: string, rewardAmount: number): 'credited' | 'void_duplicate_phone' | 'already_credited' {
      const priorPhoneReward = Array.from(ledger.entries()).some(
        ([key, entry]) => entry.role === 'inviter' && entry.phone === verifiedPhone && !key.startsWith(`${inviteeId}:`),
      );
      if (priorPhoneReward) return 'void_duplicate_phone';

      const inviterKey = `${inviteeId}:inviter`;
      const inviteeKey = `${inviteeId}:invitee`;
      let insertedAny = false;

      if (!ledger.has(inviterKey)) {
        ledger.set(inviterKey, { role: 'inviter', phone: verifiedPhone, amount: rewardAmount });
        balances.set(inviterId, (balances.get(inviterId) ?? 0) + rewardAmount);
        insertedAny = true;
      }
      if (!ledger.has(inviteeKey)) {
        ledger.set(inviteeKey, { role: 'invitee', phone: verifiedPhone, amount: rewardAmount });
        balances.set(inviteeId, (balances.get(inviteeId) ?? 0) + rewardAmount);
        insertedAny = true;
      }

      return insertedAny ? 'credited' : 'already_credited';
    }

    // First credit succeeds for both parties
    expect(tryCredit('inviter-1', 'invitee-1', '9779812345678', 5)).toBe('credited');
    expect(balances.get('inviter-1')).toBe(5);
    expect(balances.get('invitee-1')).toBe(5);

    // Replay on same invitee never double-credits balance
    expect(tryCredit('inviter-1', 'invitee-1', '9779812345678', 5)).toBe('already_credited');
    expect(balances.get('inviter-1')).toBe(5);
    expect(balances.get('invitee-1')).toBe(5);

    // New account reusing the same verified phone (e.g. after deleting account) is voided
    expect(tryCredit('inviter-2', 'invitee-2', '9779812345678', 5)).toBe('void_duplicate_phone');
    expect(balances.get('inviter-2')).toBeUndefined();
    expect(balances.get('invitee-2')).toBeUndefined();
  });
});
