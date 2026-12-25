/**
 * PostgREST / PostgreSQL schema-compatibility helpers.
 *
 * Keeps client screens resilient when a newer app build connects to a Supabase
 * database whose latest forward-only migrations have not been pushed yet
 * (for example, `profiles.cover_path` or newer RPC parameters).
 */

type ErrorShape = {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  hint?: unknown;
};

export type SchemaCapabilityKey =
  | 'profileCoverColumns'
  | 'teamRecruitmentsTable'
  | 'teamPostCommentsTable'
  | 'followingIdsRpc';

export type CapabilityState = 'unknown' | 'supported' | 'unsupported';

const capabilities: Record<SchemaCapabilityKey, CapabilityState> = {
  profileCoverColumns: 'unknown',
  teamRecruitmentsTable: 'unknown',
  teamPostCommentsTable: 'unknown',
  followingIdsRpc: 'unknown',
};

export function getSchemaCapability(key: SchemaCapabilityKey): CapabilityState {
  return capabilities[key];
}

export function setSchemaCapability(key: SchemaCapabilityKey, state: CapabilityState): void {
  capabilities[key] = state;
}

export function resetSchemaCapabilities(): void {
  capabilities.profileCoverColumns = 'unknown';
  capabilities.teamRecruitmentsTable = 'unknown';
  capabilities.teamPostCommentsTable = 'unknown';
  capabilities.followingIdsRpc = 'unknown';
}

function readErrorParts(error: unknown): { code: string; text: string } {
  if (!error) return { code: '', text: '' };
  if (typeof error === 'string') return { code: '', text: error };
  if (typeof error === 'object') {
    const e = error as ErrorShape;
    const code = typeof e.code === 'string' || typeof e.code === 'number' ? String(e.code) : '';
    const text = [e.message, e.details, e.hint]
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
      .join(' ');
    return { code, text };
  }
  return { code: '', text: String(error) };
}

/**
 * True when Postgres/PostgREST reports a missing column (`42703`, `PGRST204`,
 * or `column ... does not exist`). If `columns` is provided, checks that the
 * error references at least one of those column names (or has no column name
 * in the message while carrying code `42703`/`PGRST204`).
 */
export function isMissingColumnError(error: unknown, columns?: string[]): boolean {
  const { code, text } = readErrorParts(error);
  const lower = text.toLowerCase();
  const isMissingCol =
    code === '42703' ||
    code === 'PGRST204' ||
    /column\s+[\w."]+\s+does not exist/i.test(text) ||
    /could not find the '[^']+' column/i.test(text);

  if (!isMissingCol) return false;
  if (!columns || columns.length === 0) return true;
  if (!lower) return true;
  return columns.some((col) => lower.includes(col.toLowerCase()));
}

/**
 * True when Postgres/PostgREST reports a missing table/view (`42P01`,
 * `PGRST205`, or `relation ... does not exist`).
 */
export function isMissingRelationError(error: unknown): boolean {
  const { code, text } = readErrorParts(error);
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /relation\s+[\w."]+\s+does not exist/i.test(text) ||
    /could not find the table/i.test(text)
  );
}

/**
 * True when PostgREST/Postgres cannot find an RPC function matching the
 * supplied parameter signature (`PGRST202` or `42883`).
 */
export function isMissingRpcSignatureError(error: unknown): boolean {
  const { code, text } = readErrorParts(error);
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    /could not find the function/i.test(text) ||
    /function\s+[\w."]+\(.*\)\s+does not exist/i.test(text)
  );
}

/**
 * True when PostgREST fails to resolve an embedded foreign-key relationship
 * (`PGRST200` or `PGRST201`).
 */
export function isEmbedRelationshipError(error: unknown): boolean {
  const { code, text } = readErrorParts(error);
  return (
    code === 'PGRST200' ||
    code === 'PGRST201' ||
    /could not find a relationship/i.test(text) ||
    /more than one relationship was found/i.test(text)
  );
}

/**
 * True when Postgres/PostgREST denies SELECT permission (`42501`).
 */
export function isPermissionDeniedError(error: unknown): boolean {
  const { code, text } = readErrorParts(error);
  return code === '42501' || /permission denied/i.test(text);
}
