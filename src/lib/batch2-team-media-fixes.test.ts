import fs from 'fs';
import path from 'path';
import { canUploadTeamMedia } from './storage-permissions';
import { hasTeamAdminRole } from './team-roles';

const ROOT = path.resolve(__dirname, '../..');
const MIGRATIONS_DIR = path.join(ROOT, 'supabase', 'migrations');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function stripSqlComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, '');
}

describe('Phase 3 Batch 2 Fixes (P1-01 through P1-05)', () => {
  describe('P1-01: public.team_members added to supabase_realtime publication', () => {
    const sql = readRepoFile('supabase/migrations/20261226000001_team_members_realtime.sql');
    const code = stripSqlComments(sql);

    it('idempotently checks pg_publication and pg_publication_tables before ALTER PUBLICATION', () => {
      expect(code).toMatch(/pg_publication\s+WHERE\s+pubname\s*=\s*'supabase_realtime'/i);
      expect(code).toMatch(/pg_publication_tables[\s\S]*tablename\s*=\s*'team_members'/i);
      expect(code).toMatch(/ALTER\s+PUBLICATION\s+supabase_realtime\s+ADD\s+TABLE\s+public\.team_members/i);
    });

    it('matches the team_members realtime channel subscribed by teamplayerscreen.tsx', () => {
      const screen = readRepoFile('src/app/teamplayerscreen.tsx');
      expect(screen).toMatch(/table:\s*'team_members'/);
      expect(screen).toMatch(/filter:\s*teamId\s*\?\s*`team_id=eq\.\$\{teamId\}`/);
    });
  });

  describe('P1-02: coach role allowed for team-post image uploads on client and Edge Function', () => {
    const edgeFn = readRepoFile('supabase/functions/sign-cloudinary-upload/index.ts');

    it('keeps client storage-permissions aligned with hasTeamAdminRole for team-post', () => {
      for (const role of ['admin', 'captain', 'vice_captain', 'coach']) {
        expect(hasTeamAdminRole(role)).toBe(true);
        expect(canUploadTeamMedia('team-post', { my_role: role })).toBe(true);
      }
      expect(canUploadTeamMedia('team-post', { my_role: 'player' })).toBe(false);
    });

    it('allows coach for team-post in sign-cloudinary-upload Edge Function while denying logo/cover', () => {
      const fnMatch = edgeFn.match(/function canUploadTeamMedia[\s\S]*?\n\}/);
      expect(fnMatch).not.toBeNull();
      const body = fnMatch![0];
      expect(body).toMatch(/kind === 'team-logo' \|\| kind === 'team-cover'\) return role === 'captain' \|\| role === 'admin'/);
      expect(body).toMatch(/role === 'coach'/);
      expect(body).toMatch(/role === 'vice_captain'/);
    });
  });

  describe('P1-03: transfer_captain clears existing captain before promotion (no 23505)', () => {
    const sql = readRepoFile('supabase/migrations/20261226000002_fix_transfer_captain_unique_index.sql');
    const code = stripSqlComments(sql);

    it('preserves the single canonical 2-arg public.transfer_captain(uuid, uuid) signature across all migrations', () => {
      const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
      const arities = new Set<number>();
      for (const file of files) {
        const content = stripSqlComments(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
        const re = /create\s+(?:or\s+replace\s+)?function\s+public\.transfer_captain\s*\(([^)]*)\)/gi;
        let m: RegExpExecArray | null;
        while ((m = re.exec(content)) !== null) {
          const argCount = m[1].trim() === '' ? 0 : m[1].split(',').length;
          arities.add(argCount);
        }
      }
      expect(Array.from(arities)).toEqual([2]);
    });

    it('locks the team row FOR UPDATE and demotes any existing captain before promoting p_new_captain without demoting admin callers', () => {
      expect(code).toMatch(/SELECT\s+\*\s+INTO\s+t[\s\S]*FROM\s+public\.teams[\s\S]*FOR\s+UPDATE/i);
      expect(code).toMatch(/SET search_path = ''/i);
      const demoteIdx = code.search(
        /UPDATE\s+public\.team_members\s+SET\s+role\s*=\s*'player'[\s\S]*?WHERE\s+team_id\s*=\s*p_team_id[\s\S]*?AND\s+role\s*=\s*'captain'[\s\S]*?AND\s+user_id\s*<>\s*p_new_captain/i,
      );
      const promoteIdx = code.search(
        /UPDATE\s+public\.team_members\s+SET\s+role\s*=\s*'captain'[\s\S]*?user_id\s*=\s*p_new_captain/i,
      );
      expect(demoteIdx).toBeGreaterThan(-1);
      expect(promoteIdx).toBeGreaterThan(demoteIdx);
    });

    it('revokes PUBLIC/anon execute and grants execute only to authenticated', () => {
      expect(code).toMatch(/REVOKE ALL ON FUNCTION public\.transfer_captain\(uuid,\s*uuid\)\s+FROM PUBLIC,\s*anon/i);
      expect(code).toMatch(/GRANT EXECUTE ON FUNCTION public\.transfer_captain\(uuid,\s*uuid\)\s+TO authenticated/i);
    });
  });

  describe('P1-04: Clear position passes explicit null instead of reading stale state', () => {
    const screen = readRepoFile('src/app/manageteamdetailsscreen.tsx');

    it('accepts an explicit overridePosition parameter in savePosition', () => {
      expect(screen).toMatch(/const savePosition = useCallback\(async \(overridePosition\?: string \| null\) =>/);
      expect(screen).toMatch(/overridePosition !== undefined \? \(overridePosition \?\? ''\) : positionDraft/);
    });

    it('passes null explicitly from the Clear position button handler', () => {
      expect(screen).toMatch(/label=\{tx\('Clear position'[\s\S]*?onPress=\{\(\) => \{\s*setPositionDraft\(''\);\s*void savePosition\(null\);\s*\}\}/);
    });
  });

  describe('P1-05: cancel_join_request wired on teamprofiledetailscreen.tsx and rpc.ts', () => {
    const rpcFile = readRepoFile('src/lib/rpc.ts');
    const screen = readRepoFile('src/app/teamprofiledetailscreen.tsx');

    it('exports cancelJoinRequestRpc calling cancel_join_request with p_request_id', () => {
      expect(rpcFile).toMatch(/export async function cancelJoinRequestRpc\(p_request_id: string\)/);
      expect(rpcFile).toMatch(/supabase\.rpc\('cancel_join_request',\s*\{\s*p_request_id\s*\}\)/);
    });

    it('wires cancelJoinRequest with showConfirm and cancelJoinRequestRpc on pending join requests', () => {
      expect(screen).toMatch(/import\s*\{\s*cancelJoinRequestRpc\s*\}\s*from\s*'@\/lib\/rpc'/);
      expect(screen).toMatch(/showConfirm/);
      expect(screen).toMatch(/const cancelJoinRequest = async \(\) =>/);
      expect(screen).toMatch(/await cancelJoinRequestRpc\(requestId\)/);
      expect(screen).toMatch(/team\.my_join_request === 'pending' \? cancelJoinRequest\(\) : requestJoin\(\)/);
    });
  });

  describe('Confirmed active referral reward preservation (50 points = NPR 50)', () => {
    const referralSql = readRepoFile('supabase/migrations/20261225000006_referral_anti_abuse_hardening.sql');

    it('preserves 50.00 reward amount (50 points = NPR 50) without reverting to 5.00', () => {
      expect(referralSql).toMatch(/c_inviter_reward\s+constant\s+numeric\s*:=\s*50\.00/i);
      expect(referralSql).toMatch(/c_invitee_reward\s+constant\s+numeric\s*:=\s*50\.00/i);
      expect(referralSql).toMatch(/'inviter_reward_points',\s*50/);
      expect(referralSql).toMatch(/'invitee_reward_points',\s*50/);
    });
  });
});
