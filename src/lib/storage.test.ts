import fs from 'node:fs';
import path from 'node:path';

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

describe('Cloudinary namespace prefix (shared-account isolation)', () => {
  function loadGetImageUrl(folderPrefix?: string) {
    const oldCloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const oldPreset = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
    const oldPrefix = process.env.EXPO_PUBLIC_CLOUDINARY_FOLDER_PREFIX;
    process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME = 'qa-cloud';
    process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET = 'qa-unsigned-preset';
    if (folderPrefix === undefined) delete process.env.EXPO_PUBLIC_CLOUDINARY_FOLDER_PREFIX;
    else process.env.EXPO_PUBLIC_CLOUDINARY_FOLDER_PREFIX = folderPrefix;
    jest.doMock('./supabase', () => ({
      supabase: { auth: { getUser: jest.fn() }, rpc: jest.fn() },
      isSupabaseConfigured: true,
    }));
    let getImageUrl!: typeof import('./storage').getImageUrl;
    jest.isolateModules(() => {
      ({ getImageUrl } = jest.requireActual<typeof import('./storage')>('./storage'));
    });
    return {
      getImageUrl,
      restore: () => {
        if (oldCloudName === undefined) delete process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
        else process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME = oldCloudName;
        if (oldPreset === undefined) delete process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
        else process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET = oldPreset;
        if (oldPrefix === undefined) delete process.env.EXPO_PUBLIC_CLOUDINARY_FOLDER_PREFIX;
        else process.env.EXPO_PUBLIC_CLOUDINARY_FOLDER_PREFIX = oldPrefix;
        jest.dontMock('./supabase');
        jest.resetModules();
      },
    };
  }

  it('defaults the delivery URL to the nsl/ namespace while keeping the stored <uuid>/<file> path', async () => {
    const t = loadGetImageUrl();
    try {
      const url = await t.getImageUrl('avatars', `${userId}/1700000000-abc.jpg`);
      expect(url).toBe(
        `https://res.cloudinary.com/qa-cloud/image/upload/f_auto,q_auto/nsl/${userId}/1700000000-abc.jpg`,
      );
    } finally {
      t.restore();
    }
  });

  it('honors a custom folder prefix', async () => {
    const t = loadGetImageUrl('league-prod');
    try {
      const url = await t.getImageUrl('team-logos', `${teamId}/1700000000-xyz.png`);
      expect(url).toContain('/image/upload/f_auto,q_auto/league-prod/');
    } finally {
      t.restore();
    }
  });
});

describe('Cloudinary signed-by-default (G-05 secure default)', () => {
  function loadConfig(env: Record<string, string | undefined>) {
    const keys = [
      'EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME',
      'EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET',
      'EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD',
    ] as const;
    const saved: Record<string, string | undefined> = {};
    for (const k of keys) saved[k] = process.env[k];
    for (const k of keys) delete process.env[k];
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    jest.doMock('./supabase', () => ({
      supabase: { auth: { getUser: jest.fn() }, rpc: jest.fn(), functions: { invoke: jest.fn() } },
      isSupabaseConfigured: true,
    }));
    jest.doMock('react-native', () => ({ Image: { getSize: jest.fn() }, Platform: { OS: 'ios' } }));
    let isCloudinaryConfigured!: boolean;
    jest.isolateModules(() => {
      ({ isCloudinaryConfigured } = jest.requireActual<typeof import('./storage')>('./storage'));
    });
    return {
      isCloudinaryConfigured,
      restore: () => {
        for (const k of keys) {
          if (saved[k] === undefined) delete process.env[k];
          else process.env[k] = saved[k];
        }
        jest.dontMock('./supabase');
        jest.dontMock('react-native');
        jest.resetModules();
      },
    };
  }

  it('is configured with only CLOUD_NAME when the flag is unset (signed default)', () => {
    const t = loadConfig({ EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME: 'qa-cloud' });
    try {
      // Signed path needs no upload preset, so config is valid on CLOUD_NAME alone.
      expect(t.isCloudinaryConfigured).toBe(true);
    } finally {
      t.restore();
    }
  });

  it('requires an upload preset only when signed is explicitly disabled', () => {
    const disabledNoPreset = loadConfig({
      EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME: 'qa-cloud',
      EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD: 'false',
    });
    try {
      expect(disabledNoPreset.isCloudinaryConfigured).toBe(false);
    } finally {
      disabledNoPreset.restore();
    }
    const disabledWithPreset = loadConfig({
      EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME: 'qa-cloud',
      EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD: 'false',
      EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET: 'qa-unsigned-preset',
    });
    try {
      expect(disabledWithPreset.isCloudinaryConfigured).toBe(true);
    } finally {
      disabledWithPreset.restore();
    }
  });

  it('keeps signed Cloudinary upload FormData aligned with overwrite=false signature (REV-2)', () => {
    const storageSrc = fs.readFileSync(path.resolve(__dirname, 'storage.ts'), 'utf8');
    const fnSrc = fs.readFileSync(
      path.resolve(__dirname, '..', '..', 'supabase', 'functions', 'sign-cloudinary-upload', 'index.ts'),
      'utf8',
    );
    expect(fnSrc).toContain('overwrite=false');
    expect(storageSrc).toContain("form.append('overwrite', String(signed.overwrite ?? false));");
  });
});
