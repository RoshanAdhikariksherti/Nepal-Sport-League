import { mapRpcStats, isMissingRpcError } from './admin-helpers';

describe('mapRpcStats', () => {
  it('maps a full admin_get_platform_stats payload', () => {
    const out = mapRpcStats({
      users: 120, teams: 30, matches: 55, tournaments: 4, grounds: 18,
      reports_open: 7, claims_pending: 2, suspended: 3,
    });
    expect(out).toEqual({
      users: 120, teams: 30, matches: 55, tournaments: 4, grounds: 18,
      reportsOpen: 7, claimsPending: 2, suspended: 3,
    });
  });

  it('defaults optional core metrics to 0 and moderation metrics to null when absent', () => {
    const out = mapRpcStats({ users: 5, teams: 1, matches: 0 });
    expect(out).toEqual({
      users: 5, teams: 1, matches: 0, tournaments: 0, grounds: 0,
      reportsOpen: null, claimsPending: null, suspended: null,
    });
  });

  it('returns null for non-object payloads', () => {
    expect(mapRpcStats(null)).toBeNull();
    expect(mapRpcStats(undefined)).toBeNull();
    expect(mapRpcStats('nope')).toBeNull();
  });

  it('returns null when a core count is missing or non-finite', () => {
    expect(mapRpcStats({ users: 5, teams: 1 })).toBeNull();
    expect(mapRpcStats({ users: NaN, teams: 1, matches: 2 })).toBeNull();
  });
});

describe('isMissingRpcError', () => {
  it('detects the PostgREST PGRST202 code', () => {
    expect(isMissingRpcError({ code: 'PGRST202', message: 'x' })).toBe(true);
  });

  it('detects a "does not exist" message', () => {
    expect(isMissingRpcError({ message: 'Could not find the function public.admin_delete_team' })).toBe(true);
    expect(isMissingRpcError({ message: 'function admin_get_platform_stats() does not exist' })).toBe(true);
  });

  it('is false for unrelated errors and empty values', () => {
    expect(isMissingRpcError({ code: '42501', message: 'permission denied' })).toBe(false);
    expect(isMissingRpcError(null)).toBe(false);
    expect(isMissingRpcError(undefined)).toBe(false);
  });
});
