import { canManageTeam, teamRoleLabel } from './team-roles';

describe('teamRoleLabel', () => {
  it('presents the legacy captain role as Admin', () => {
    expect(teamRoleLabel('captain')).toBe('Admin');
  });

  it('presents the admin role as Admin', () => {
    expect(teamRoleLabel('admin')).toBe('Admin');
  });

  it('labels vice captains', () => {
    expect(teamRoleLabel('vice_captain')).toBe('Vice captain');
  });

  it('humanises unknown roles instead of throwing', () => {
    expect(teamRoleLabel('player')).toBe('player');
    expect(teamRoleLabel('')).toBe('');
  });
});

describe('canManageTeam', () => {
  it('allows admins and legacy captains', () => {
    expect(canManageTeam('admin')).toBe(true);
    expect(canManageTeam('captain')).toBe(true);
  });

  it('denies vice captains, players, and missing roles', () => {
    expect(canManageTeam('vice_captain')).toBe(false);
    expect(canManageTeam('player')).toBe(false);
    expect(canManageTeam(null)).toBe(false);
    expect(canManageTeam(undefined)).toBe(false);
  });
});
