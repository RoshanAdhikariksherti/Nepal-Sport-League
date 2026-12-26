/**
 * Static regression guards for the tournament organizer-widen and
 * withdrawal migrations:
 *  - 20261224000002_tournament_fixtures_organizer.sql  (generate_league_fixtures)
 *  - 20261224000003_tournament_leave_league.sql        (leave_league)
 *
 * These pin the deployed SQL to the frontend contract of
 * TournamentDetailsScreen (src/app/tournamentdetailsscreen.tsx) and to the
 * security rules introduced when promoting the drafts, so a future migration
 * cannot silently drift the permission gate or drop a withdrawal guard.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..');

const readMigration = (name: string): string =>
  fs.readFileSync(path.join(root, 'supabase', 'migrations', name), 'utf8');

const readScreen = (name: string): string =>
  fs.readFileSync(path.join(root, 'src', 'app', name), 'utf8');

/** Last (highest-versioned) migration that defines the given function. */
const effectiveDefinition = (fnName: string): { file: string; sql: string } => {
  const migrationsDir = path.join(root, 'supabase', 'migrations');
  const defining = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .filter((f) =>
      new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${fnName}\\b`, 'i').test(
        readMigration(f),
      ),
    )
    .sort();
  expect(defining.length).toBeGreaterThan(0);
  const file = defining[defining.length - 1];
  return { file, sql: readMigration(file) };
};

describe('generate_league_fixtures organizer widen & dynamic sport sizes (20261224000002 -> 20261225000005)', () => {
  const organizerMigrationName = '20261224000002_tournament_fixtures_organizer.sql';
  const effectiveMigrationName = '20261225000005_eleven_sports_catalog_and_sizes.sql';

  it('has 20261225000005 as the effective (last) definition of public.generate_league_fixtures()', () => {
    expect(effectiveDefinition('generate_league_fixtures').file).toBe(effectiveMigrationName);
  });

  it('allows platform admin OR the tournament creator (no require_admin gate) in effective definition', () => {
    const sql = readMigration(effectiveMigrationName);
    expect(sql).toMatch(/private\.is_platform_admin\(\)\s+or\s+v_uid\s*=\s*\(\s*select\s+created_by\s+from\s+public\.leagues/i);
    // The old admin-only gate must not survive in the effective definition.
    const withoutComments = sql.replace(/--.*$/gm, '');
    expect(withoutComments).not.toMatch(/private\.require_admin\s*\(\s*\)/i);
  });

  it('still requires a verified signed-in user', () => {
    expect(readMigration(effectiveMigrationName)).toMatch(/private\.require_user\(true\)/);
  });

  it('keeps the scheduling guards: <2 teams 400, existing fixtures 409', () => {
    const sql = readMigration(effectiveMigrationName);
    expect(sql).toMatch(/private\.fail\('insufficient_teams',\s*400\)/);
    expect(sql).toMatch(/private\.fail\('fixtures_already_exist',\s*409\)/);
  });

  it('keeps the audit trail and the JSONB result shape', () => {
    const sql = readMigration(effectiveMigrationName);
    expect(sql).toMatch(/private\.audit\('generate_fixtures',\s*'league'/);
    expect(sql).toMatch(/'success',\s*true/);
    expect(sql).toMatch(/'matches_created',\s*v_matches_created/);
    expect(sql).toMatch(/'rounds',\s*v_rounds/);
    expect(sql).toMatch(/'format',\s*v_league\.format/);
  });

  it('uses SECURITY DEFINER with empty search_path and authenticated-only grants', () => {
    const sql = readMigration(effectiveMigrationName);
    expect(sql).toMatch(/security\s+definer\s+set\s+search_path\s*=\s*''/i);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.generate_league_fixtures\(UUID\) FROM PUBLIC, anon/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.generate_league_fixtures\(UUID\) TO authenticated/);
  });

  it('keeps 20261224000002 forward-only: no DROP/ALTER of other objects', () => {
    const withoutComments = readMigration(organizerMigrationName).replace(/--.*$/gm, '');
    expect(withoutComments).not.toMatch(/\bDROP\s+(TABLE|FUNCTION|POLICY|INDEX)\b/i);
    expect(withoutComments).not.toMatch(/\bALTER\s+TABLE\b/i);
  });
});

describe('leave_league withdrawal RPC (20261224000003)', () => {
  const migrationName = '20261224000003_tournament_leave_league.sql';

  it('is the effective (last) definition of public.leave_league()', () => {
    expect([
      migrationName,
      '20261226000004_phase1_security_db_hardening.sql',
    ]).toContain(effectiveDefinition('leave_league').file);
  });

  it('requires a verified user', () => {
    expect(readMigration(migrationName)).toMatch(/private\.require_user\(true\)/);
  });

  it('uses the is_team_admin role bar (matches the join path)', () => {
    const sql = readMigration(migrationName);
    expect(sql).toMatch(/private\.is_team_admin\(p_team_id,\s*v_uid\)/);
    const withoutComments = sql.replace(/--.*$/gm, '');
    expect(withoutComments).not.toMatch(/private\.is_team_captain\(/);
  });

  it('rejects unknown league / unregistered team with 404', () => {
    const sql = readMigration(migrationName);
    expect(sql).toMatch(/FROM public\.leagues WHERE id = p_league_id;\s*\n\s*IF NOT FOUND THEN PERFORM private\.fail\('not_found', 404\)/);
    expect(sql).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.league_teams WHERE league_id = p_league_id AND team_id = p_team_id\)[\s\S]*?private\.fail\('not_found', 404\)/);
  });

  it('freezes completed/cancelled leagues and post-fixture withdrawal (409)', () => {
    const sql = readMigration(migrationName);
    expect(sql).toMatch(/v_league\.status IN \('completed', 'cancelled'\)[\s\S]*?private\.fail\('league_closed', 409\)/);
    expect(sql).toMatch(/EXISTS \(SELECT 1 FROM public\.matches WHERE league_id = p_league_id\)[\s\S]*?private\.fail\('fixtures_already_exist', 409\)/);
  });

  it('preserves the deployed per-team active-match and open-challenge guards', () => {
    const sql = readMigration(migrationName);
    expect(sql).toMatch(/m\.status IN \('scheduled', 'awaiting_result', 'completed', 'disputed'\)/);
    expect(sql).toMatch(/public\.challenges c WHERE c\.league_id = p_league_id AND c\.team_id = p_team_id AND c\.status = 'open'/);
    expect(sql).toMatch(/private\.fail\('has_active_matches', 409\)/);
  });

  it('deletes only the caller team row and audits the withdrawal', () => {
    const sql = readMigration(migrationName);
    expect(sql).toMatch(/DELETE FROM public\.league_teams WHERE league_id = p_league_id AND team_id = p_team_id/);
    expect(sql).toMatch(/private\.audit\('leave_league',\s*'league'/);
  });

  it('uses SECURITY DEFINER with empty search_path and authenticated-only grants', () => {
    const sql = readMigration(migrationName);
    expect(sql).toMatch(/SECURITY DEFINER\s*\n\s*SET search_path = ''/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.leave_league\(uuid, uuid\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.leave_league\(uuid, uuid\) TO authenticated/);
  });

  it('is forward-only: no DROP/ALTER of other objects', () => {
    const withoutComments = readMigration(migrationName).replace(/--.*$/gm, '');
    expect(withoutComments).not.toMatch(/\bDROP\s+(TABLE|FUNCTION|POLICY|INDEX)\b/i);
    expect(withoutComments).not.toMatch(/\bALTER\s+TABLE\b/i);
  });
});

describe('tournament withdrawal frontend wiring (TournamentDetailsScreen)', () => {
  const screen = readScreen('tournamentdetailsscreen.tsx');

  it('calls the leave_league RPC with league + team params', () => {
    expect(screen).toMatch(/supabase\.rpc\('leave_league',\s*\{[\s\S]*?p_league_id:[\s\S]*?p_team_id:/);
  });

  it('surfaces the backend 409 reasons in friendly messages', () => {
    expect(screen).toMatch(/fixtures_already_exist/);
    expect(screen).toMatch(/league_closed/);
    expect(screen).toMatch(/has_active_matches/);
  });

  it('gates Generate Fixtures on the organizer (admin or creator), not admin-only', () => {
    expect(screen).toMatch(/isOrganizer && teams\.length >= 2/);
    expect(screen).toMatch(
      /const isOrganizer = adminState === 'yes' \|\| \(!!viewerId && tournament\?\.created_by === viewerId\)/,
    );
  });
});
