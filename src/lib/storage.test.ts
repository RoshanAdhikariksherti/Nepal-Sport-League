type Bucket = 'avatars' | 'team-logos' | 'post-images';
type Access = { my_role?: string | null; is_platform_admin?: boolean } | null;

const userId = '10000000-0000-4000-8000-000000000001';
const teamId = '20000000-0000-4000-8000-000000000002';

async function loadStorage(access: Access) {
  const oldCloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const oldPreset = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
  process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME = 'qa-cloud';
  process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET = 'qa-unsigned-preset';

  const getUser = jest.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null });
  const rpc = jest.fn().mockResolvedValue({ data: access, error: null });
  jest.doMock('./supabase', () => ({
    supabase: { auth: { getUser }, rpc },
    isSupabaseConfigured: true,
  }));
  jest.doMock('react-native', () => ({
    Image: { getSize: jest.fn() },
    Platform: { OS: 'ios' },
  }));

  let uploadImage!: typeof import('./storage').uploadImage;
  jest.isolateModules(() => {
    ({ uploadImage } = jest.requireActual<typeof import('./storage')>('./storage'));
  });

  return {
    uploadImage,
    rpc,
    restore: () => {
      if (oldCloudName === undefined) delete process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
      else process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME = oldCloudName;
      if (oldPreset === undefined) delete process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
      else process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET = oldPreset;
      jest.dontMock('./supabase');
      jest.dontMock('react-native');
      jest.resetModules();
    },
  };
}

describe('Cloudinary upload authorization call path', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.resetModules();
    fetchSpy = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Network disabled in test'));
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    jest.dontMock('./supabase');
    jest.dontMock('react-native');
    jest.resetModules();
  });

  it('rejects another user avatar before reading or uploading its file', async () => {
    const storage = await loadStorage({ my_role: null });
    try {
      await expect(storage.uploadImage('avatars', teamId, 'file:///avatar.png', 'image/png'))
        .rejects.toThrow('You can only upload your own avatar.');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(storage.rpc).not.toHaveBeenCalled();
    } finally {
      storage.restore();
    }
  });

  it.each([
    ['team-logos', { my_role: 'player' }],
    ['post-images', { my_role: 'member' }],
  ] as const)('%s rejects unauthorized team access before file or Cloudinary requests', async (bucket, access) => {
    const storage = await loadStorage(access);
    try {
      await expect(storage.uploadImage(bucket as Bucket, teamId, 'file:///team.png', 'image/png'))
        .rejects.toThrow('You do not have permission to upload images for this team.');
      expect(storage.rpc).toHaveBeenCalledWith('get_team_profile', { p_team_id: teamId });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      storage.restore();
    }
  });

  it('checks team role before reading an authorized team image', async () => {
    const storage = await loadStorage({ my_role: 'captain' });
    try {
      await expect(storage.uploadImage('team-logos', teamId, 'file:///team.png', 'image/png'))
        .rejects.toThrow('Network disabled in test');
      expect(storage.rpc).toHaveBeenCalledWith('get_team_profile', { p_team_id: teamId });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][0]).toBe('file:///team.png');
    } finally {
      storage.restore();
    }
  });
});
