/**
 * Regression tests for the "column p.area does not exist" incident.
 *
 * Root cause: list_my_following() referenced profiles.area, a column that
 * never existed (the data model uses profile_areas.area_label + show_area).
 * The SQL runtime error surfaced as PostgREST 400 on the My Following screen
 * and was globally logged by ReportingService on other screens (including
 * Verification Status, which itself performs no PostgREST queries).
 *
 * Guards:
 *  - list_my_following SQL never references p.area again
 *  - the area value comes from profile_areas with the show_area privacy flag
 *  - all joins are 1:1 on primary keys (no duplicate rows)
 *  - Verification Status (verifyaccountscreen) has no DB query path
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..');

const readMigration = (name: string): string =>
  fs.readFileSync(path.join(root, 'supabase', 'migrations', name), 'utf8');

const readScreen = (name: string): string =>
  fs.readFileSync(path.join(root, 'src', 'app', name), 'utf8');

describe('My Following / list_my_following regression', () => {
  const fixSql = readMigration('20261223000001_fix_list_my_following_area.sql');
  const baseSql = readMigration('20261221000002_my_following_list.sql');

  it('the effective list_my_following() definition never references the nonexistent "p.area" column', () => {
    // Migrations apply in version order, so the LAST migration that (re)defines
    // public.list_my_following() is what runs in production and on fresh
    // deploys. The base migration (20261221000002) is intentionally preserved
    // as the committed/deployed version — the forward fix supersedes it. This
    // guard ensures no future migration reintroduces p.area as the final
    // definition.
    const migrationsDir = path.join(root, 'supabase', 'migrations');
    const defining = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .filter((f) =>
        /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.list_my_following\b/i.test(
          readMigration(f),
        ),
      )
      .sort();
    expect(defining.length).toBeGreaterThan(0);
    const effective = readMigration(defining[defining.length - 1]);
    const withoutComments = effective.replace(/--.*$/gm, '');
    expect(withoutComments).not.toMatch(/\bp\.area\b/);
  });

  it('fix migration reads area via profile_areas.area_label', () => {
    expect(fixSql).toMatch(/profile_areas\s+pa\s+ON\s+pa\.user_id\s*=\s*p\.id/);
    expect(fixSql).toMatch(/pa\.area_label/);
  });

  it('fix migration preserves the show_area privacy flag', () => {
    expect(fixSql).toMatch(/COALESCE\(pa\.show_area,\s*true\)/);
  });

  it('base migration is preserved as the deployed version; the forward fix supersedes it', () => {
    // Restore-to-original strategy: 20261221000002 stays exactly as committed
    // (it references p.area and is already recorded in production history).
    // The later forward fix 20261223000001 redefines the function via
    // profile_areas, so the effective definition on both existing and fresh
    // databases is the fixed one.
    expect(baseSql).toMatch(/\bp\.area\b/);
    expect(fixSql).toMatch(/profile_areas/);
    expect(fixSql).toMatch(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.list_my_following/i,
    );
  });

  it('player joins are 1:1 on primary keys (no duplicate rows)', () => {
    // profiles.id, profile_areas.user_id and player_stats.user_id are all PKs.
    const joinDefs = [
      /JOIN public\.profiles p ON p\.id = uf\.following_id/,
      /LEFT JOIN public\.profile_areas pa ON pa\.user_id = p\.id/,
      /LEFT JOIN public\.player_stats ps ON ps\.user_id = p\.id/,
    ];
    for (const re of joinDefs) expect(fixSql).toMatch(re);
  });

  it('team joins are 1:1 on primary keys (no duplicate rows)', () => {
    // teams.id and team_stats.team_id are PKs.
    expect(fixSql).toMatch(/JOIN public\.teams t ON t\.id = tf\.team_id/);
    expect(fixSql).toMatch(/LEFT JOIN public\.team_stats ts ON ts\.team_id = t\.id/);
  });

  it('fix migration preserves RLS-relevant grants (authenticated only)', () => {
    expect(fixSql).toMatch(/REVOKE ALL ON FUNCTION public\.list_my_following\(\)/);
    expect(fixSql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.list_my_following\(\) TO authenticated/,
    );
  });
});

describe('Verification Status screen (verifyaccountscreen)', () => {
  it('performs no PostgREST/RPC queries (auth API only)', () => {
    const source = readScreen('verifyaccountscreen.tsx');
    expect(source).not.toMatch(/supabase\.rpc\(/);
    expect(source).not.toMatch(/supabase\.from\(/);
    expect(source).not.toMatch(/cachedRpc/);
  });

  it('uses only the Supabase Auth API for resend', () => {
    const source = readScreen('verifyaccountscreen.tsx');
    expect(source).toMatch(/supabase\.auth\.resend/);
  });
});
