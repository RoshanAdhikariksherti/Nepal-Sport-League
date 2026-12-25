/**
 * Pure helpers for the platform-admin console (features 232 / 234).
 * Kept free of React Native / expo imports so they run under the node jest env.
 */

export type AdminPlatformStats = {
  users: number;
  teams: number;
  matches: number;
  tournaments: number;
  grounds: number;
  /** Moderation queue sizes — null until the admin_get_platform_stats RPC is deployed. */
  reportsOpen: number | null;
  claimsPending: number | null;
  suspended: number | null;
};

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/**
 * Normalise the `admin_get_platform_stats` jsonb payload into AdminPlatformStats.
 * Returns null when the core shape is unusable so the caller falls back to RLS counts.
 */
export function mapRpcStats(raw: unknown): AdminPlatformStats | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const users = num(o.users);
  const teams = num(o.teams);
  const matches = num(o.matches);
  if (users === null || teams === null || matches === null) return null;
  return {
    users,
    teams,
    matches,
    tournaments: num(o.tournaments) ?? 0,
    grounds: num(o.grounds) ?? 0,
    reportsOpen: num(o.reports_open),
    claimsPending: num(o.claims_pending),
    suspended: num(o.suspended),
  };
}

/**
 * True when PostgREST reports a function that has not been created yet (PGRST202 /
 * "does not exist"). Used to fall back from an admin-only RPC to the owner-scoped one
 * until the corresponding migration is deployed.
 */
export function isMissingRpcError(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === 'PGRST202') return true;
  return typeof e.message === 'string' && /does not exist|Could not find the function/i.test(e.message);
}
