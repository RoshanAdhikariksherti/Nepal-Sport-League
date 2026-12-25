/**
 * Static regression guards for list_my_followers() — the followers list
 * RPC backing the "Followers" tab of MyFollowingScreen.
 *
 * The frontend contract (src/app/myfollowingscreen.tsx) expects:
 *   { "followers": [ { id, display_name, avatar_path, area, rating_avg,
 *                      matches_played, followed_at, mutually_follows } ] }
 * These tests pin the deployed SQL to that contract so a future migration
 * cannot silently drift field names, privacy rules, or grants.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..');

const readMigration = (name: string): string =>
  fs.readFileSync(path.join(root, 'supabase', 'migrations', name), 'utf8');

const readScreen = (name: string): string =>
  fs.readFileSync(path.join(root, 'src', 'app', name), 'utf8');

const migrationName = '20261224000001_create_list_my_followers.sql';

describe('list_my_followers migration (20261224000001)', () => {
  const sql = readMigration(migrationName);

  it('is the effective (last) definition of public.list_my_followers()', () => {
    // Forward-only convention: the highest-versioned migration that defines
    // the function is what runs in production and on fresh databases.
    const migrationsDir = path.join(root, 'supabase', 'migrations');
    const defining = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .filter((f) =>
        /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.list_my_followers\b/i.test(
          readMigration(f),
        ),
      )
      .sort();
    expect(defining.length).toBeGreaterThan(0);
    expect(defining[defining.length - 1]).toBe(migrationName);
  });

  it('returns the frontend-compatible payload shape { followers: [...] }', () => {
    expect(sql).toMatch(/jsonb_build_object\(\s*'followers'/);
  });

  it('exposes exactly the eight frontend-consumed fields', () => {
    for (const field of [
      'AS display_name',
      'AS area',
      'AS followed_at',
      'AS mutually_follows',
    ]) {
      expect(sql).toMatch(new RegExp(field.replace(/\s+/g, '\\s+')));
    }
    // id / avatar_path / rating_avg / matches_played come through column names.
    expect(sql).toMatch(/p\.id,/);
    expect(sql).toMatch(/p\.avatar_path,/);
    expect(sql).toMatch(/ps\.rating_avg,/);
    expect(sql).toMatch(/ps\.matches_played,/);
  });

  it('uses require_user() for authentication', () => {
    expect(sql).toMatch(/private\.require_user\(\)/);
  });

  it('filters blocked followers in both directions', () => {
    expect(sql).toMatch(/NOT private\.is_blocked_between\(v_uid,\s*p\.id\)/);
  });

  it("respects the follower's area privacy via show_area", () => {
    expect(sql).toMatch(/COALESCE\(pa\.show_area,\s*true\)\s*THEN\s*pa\.area_label/);
  });

  it('never references the nonexistent profiles.area column', () => {
    // Same incident class as list_my_following (p.area regression).
    const withoutComments = sql.replace(/--.*$/gm, '');
    expect(withoutComments).not.toMatch(/\bp\.area\b/);
  });

  it('uses SECURITY DEFINER, STABLE, and empty search_path', () => {
    expect(sql).toMatch(/LANGUAGE plpgsql\s+STABLE\s+SECURITY DEFINER\s+SET search_path = ''/);
  });

  it('revokes from PUBLIC/anon and grants only authenticated', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.list_my_followers\(\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.list_my_followers\(\) TO authenticated/);
  });

  it('joins are 1:1 on primary keys (no duplicate follower rows)', () => {
    // profiles.id, profile_areas.user_id, player_stats.user_id are all PKs.
    expect(sql).toMatch(/JOIN public\.profiles p ON p\.id = uf\.follower_id/);
    expect(sql).toMatch(/LEFT JOIN public\.profile_areas pa ON pa\.user_id = p\.id/);
    expect(sql).toMatch(/LEFT JOIN public\.player_stats ps ON ps\.user_id = p\.id/);
  });

  it('does not modify deployed historical migrations (forward-only)', () => {
    // The migration creates/replaces only its own function and touches no
    // other object: assert the file contains no DROP/ALTER of other entities.
    const withoutComments = sql.replace(/--.*$/gm, '');
    expect(withoutComments).not.toMatch(/\bDROP\s+(TABLE|FUNCTION|POLICY|INDEX)\b/i);
    expect(withoutComments).not.toMatch(/\bALTER\s+TABLE\b/i);
  });
});

describe('list_my_followers frontend wiring (MyFollowingScreen)', () => {
  const screen = readScreen('myfollowingscreen.tsx');

  it('calls the RPC via cachedRpc with the followers payload type', () => {
    expect(screen).toMatch(/cachedRpc<FollowersPayload>\('list_my_followers'/);
  });

  it('reads the follower rows from the "followers" key', () => {
    expect(screen).toMatch(/\)\.followers \?\? \[\]/);
  });

  it('consumes mutually_follows for the follow-back toggle', () => {
    expect(screen).toMatch(/mutually_follows/);
  });
});
