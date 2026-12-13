/** Human-readable team role names; 'captain' is the legacy name for admin. */
export function teamRoleLabel(role: string): string {
  switch (role) {
    case 'admin':
    case 'captain':
      return 'Admin';
    case 'coach':
      return 'Coach';
    case 'vice_captain':
      return 'Vice captain';
    default:
      return role.replace('_', ' ');
  }
}

/** Mirrors private.is_team_captain: rename, delete, members and roles. */
export function canManageTeam(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'captain';
}

/**
 * Mirrors private.is_team_admin: join requests, invites, posts, recruitment and challenges.
 * A vice captain or coach can run these but must not be offered the canManageTeam actions,
 * which the server rejects for them with 403.
 */
export function hasTeamAdminRole(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'captain' || role === 'vice_captain' || role === 'coach';
}
