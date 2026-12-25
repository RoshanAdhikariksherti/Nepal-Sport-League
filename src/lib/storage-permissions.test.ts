import { canUploadTeamMedia } from './storage-permissions';

describe('Cloudinary team media preflight permissions', () => {
  it.each(['admin', 'captain'])(
    'allows %s to upload a team logo',
    (my_role) => expect(canUploadTeamMedia('team-logo', { my_role })).toBe(true),
  );

  it('allows a platform admin to upload a team logo', () => {
    expect(canUploadTeamMedia('team-logo', { my_role: null, is_platform_admin: true })).toBe(true);
  });

  it.each(['vice_captain', 'coach'])(
    'denies a %s a team logo change',
    (my_role) => expect(canUploadTeamMedia('team-logo', { my_role })).toBe(false),
  );

  it.each(['admin', 'captain'])(
    'allows %s to upload a team cover',
    (my_role) => expect(canUploadTeamMedia('team-cover', { my_role })).toBe(true),
  );

  it('allows a platform admin to upload a team cover', () => {
    expect(canUploadTeamMedia('team-cover', { my_role: null, is_platform_admin: true })).toBe(true);
  });

  it.each(['vice_captain', 'coach'])(
    'denies a %s a team cover change',
    (my_role) => expect(canUploadTeamMedia('team-cover', { my_role })).toBe(false),
  );

  it.each(['admin', 'captain', 'vice_captain', 'coach'])(
    'allows %s to upload a team post image',
    (my_role) => expect(canUploadTeamMedia('team-post', { my_role })).toBe(true),
  );

  it.each([null, undefined, { my_role: null }, { my_role: 'player' }, { my_role: 'player', is_platform_admin: false }])(
    'denies non-admin access: %s',
    (access) => expect(canUploadTeamMedia('team-post', access)).toBe(false),
  );
});
