export type TeamMediaAccess = {
  my_role?: string | null;
  is_platform_admin?: boolean;
};

/** Mirrors the database role checks that accept team logo, cover and post writes. */
export function canUploadTeamMedia(
  kind: 'team-logo' | 'team-cover' | 'team-post',
  access: TeamMediaAccess | null | undefined,
): boolean {
  if (!access) return false;
  const role = access.my_role;
  if (kind === 'team-logo' || kind === 'team-cover') {
    return access.is_platform_admin === true || role === 'admin' || role === 'captain';
  }
  return role === 'admin' || role === 'captain' || role === 'vice_captain' || role === 'coach';
}
