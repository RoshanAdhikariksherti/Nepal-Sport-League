import fs from 'node:fs';
import path from 'node:path';
import {
  getSchemaCapability,
  isEmbedRelationshipError,
  isMissingColumnError,
  isMissingRelationError,
  isMissingRpcSignatureError,
  isPermissionDeniedError,
  resetSchemaCapabilities,
  setSchemaCapability,
} from './schema-compat';

const REPO_ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

describe('schema-compat helpers', () => {
  beforeEach(() => {
    resetSchemaCapabilities();
  });

  it('detects missing column errors from PostgreSQL 42703 and PostgREST PGRST204', () => {
    const pgErr = { code: '42703', message: 'column profiles.cover_path does not exist' };
    expect(isMissingColumnError(pgErr)).toBe(true);
    expect(isMissingColumnError(pgErr, ['cover_path'])).toBe(true);
    expect(isMissingColumnError(pgErr, ['cover_updated_at'])).toBe(false);

    const pgrstErr = {
      code: 'PGRST204',
      message: "Could not find the 'cover_updated_at' column of 'profiles' in the schema cache",
    };
    expect(isMissingColumnError(pgrstErr, ['cover_path', 'cover_updated_at'])).toBe(true);

    const genericErr = { code: '23505', message: 'duplicate key value violates unique constraint' };
    expect(isMissingColumnError(genericErr, ['cover_path'])).toBe(false);
  });

  it('detects missing relation, RPC signature, embed relationship, and permission errors', () => {
    expect(isMissingRelationError({ code: '42P01', message: 'relation "public.team_recruitments" does not exist' })).toBe(true);
    expect(isMissingRelationError({ code: 'PGRST205', message: "Could not find the table 'public.team_post_comments'" })).toBe(true);
    expect(isMissingRelationError({ code: '42703', message: 'column does not exist' })).toBe(false);

    expect(isMissingRpcSignatureError({ code: 'PGRST202', message: 'Could not find the function public.save_profile' })).toBe(true);
    expect(isMissingRpcSignatureError({ code: '42883', message: 'function public.update_team(uuid) does not exist' })).toBe(true);
    expect(isMissingRpcSignatureError({ code: '22P02', message: 'invalid input syntax' })).toBe(false);

    expect(isEmbedRelationshipError({ code: 'PGRST200', message: "Could not find a relationship between 'team_posts' and 'profiles'" })).toBe(true);
    expect(isEmbedRelationshipError({ code: 'PGRST201', message: 'Could not embed because more than one relationship was found' })).toBe(true);

    expect(isPermissionDeniedError({ code: '42501', message: 'permission denied for table team_recruitments' })).toBe(true);
    expect(isPermissionDeniedError({ code: '42703', message: 'column does not exist' })).toBe(false);
  });

  it('tracks and resets session-scoped schema capability flags', () => {
    expect(getSchemaCapability('profileCoverColumns')).toBe('unknown');
    setSchemaCapability('profileCoverColumns', 'unsupported');
    expect(getSchemaCapability('profileCoverColumns')).toBe('unsupported');
    resetSchemaCapabilities();
    expect(getSchemaCapability('profileCoverColumns')).toBe('unknown');
  });
});

describe('Profile tab, Edit Profile, Team Manage, and Community tab schema resilience', () => {
  it('Profile tab retries profiles select without cover_path on missing column error', () => {
    const src = readRepoFile('src/app/userprofilescreen.tsx');
    expect(src).toContain("isMissingColumnError(fullRes.error, ['cover_path'])");
    expect(src).toContain("setSchemaCapability('profileCoverColumns', 'unsupported')");
    expect(src).toContain(".select('id, display_name, avatar_path, bio, phone_verified')");
  });

  it('Edit Profile retries select without cover columns and save_profile without cover params on unmigrated DB', () => {
    const src = readRepoFile('src/app/edituserprofilescreen.tsx');
    expect(src).toContain("isMissingColumnError(fullRes.error, ['cover_path', 'cover_updated_at'])");
    expect(src).toContain(".select('display_name, avatar_path, bio, avatar_updated_at')");
    expect(src).toContain('isMissingRpcSignatureError(saveError)');
  });

  it('Manage Team Details falls back gracefully when update_team lacks cover params', () => {
    const src = readRepoFile('src/app/manageteamdetailsscreen.tsx');
    expect(src).toContain('isMissingRpcSignatureError(error)');
    expect(src).toContain('supabase.rpc(\'update_team\', baseUpdatePayload)');
  });

  it('CommunityFeedScreen guards load() with try/catch/finally, mounted/seq checks, and schema fallbacks', () => {
    const src = readRepoFile('src/components/community/CommunityFeedScreen.tsx');
    expect(src).toContain('const isStale = () => !mountedRef.current || seq !== loadSeqRef.current;');
    expect(src).toContain('isEmbedRelationshipError(primary.error)');
    expect(src).toContain("isMissingColumnError(primary.error, ['min_skill'])");
    expect(src).toContain("setSchemaCapability('teamRecruitmentsTable', 'unsupported')");
    expect(src).toContain("setSchemaCapability('teamPostCommentsTable', 'unsupported')");
    expect(src).toContain("setSchemaCapability('followingIdsRpc', 'unsupported')");
    expect(src).toContain('finally {');
  });
});
