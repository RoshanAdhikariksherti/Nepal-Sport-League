/** Human-readable team role names; 'captain' is the legacy name for admin. */
export function teamRoleLabel(role: string): string {
  switch (role) {
    case 'admin':
    case 'captain':
      return 'Admin';
    case 'vice_captain':
      return 'Vice captain';
    default:
      return role.replace('_', ' ');
  }
}

/** Whether the role can run the team (edit, manage members, delete). */
export function canManageTeam(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'captain';
}
