import { AUTH_STORAGE_KEY, signOutAllDevicesAndRedirect, signOutAndRedirect } from './sign-out';

const mockSignOut = jest.fn();
const mockRemoveItem = jest.fn();
const mockUnregisterTokens = jest.fn();
const mockClearCaches = jest.fn();
const mockRouterReplace = jest.fn();

jest.mock('./supabase', () => ({
  supabase: {
    auth: {
      signOut: (...args: unknown[]) => mockSignOut(...args),
    },
  },
}));

jest.mock('./secureStorage', () => ({
  secureStorage: {
    removeItem: (...args: unknown[]) => mockRemoveItem(...args),
  },
}));

jest.mock('./push-notifications', () => ({
  unregisterDeviceTokensAsync: () => mockUnregisterTokens(),
}));

jest.mock('./session-caches', () => ({
  clearSessionCaches: () => mockClearCaches(),
}));

jest.mock('expo-router', () => ({
  router: {
    replace: (...args: unknown[]) => mockRouterReplace(...args),
  },
}));

describe('sign-out helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUnregisterTokens.mockResolvedValue(undefined);
    mockSignOut.mockResolvedValue({ error: null });
    mockRemoveItem.mockResolvedValue(undefined);
  });

  it('signOutAndRedirect signs out locally, clears storage & caches, and redirects to login', async () => {
    await signOutAndRedirect();
    expect(mockUnregisterTokens).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mockRemoveItem).toHaveBeenCalledWith(AUTH_STORAGE_KEY);
    expect(mockClearCaches).toHaveBeenCalledTimes(1);
    expect(mockRouterReplace).toHaveBeenCalledWith('/auth/login');
  });

  it('signOutAllDevicesAndRedirect revokes global sessions and redirects to login', async () => {
    const result = await signOutAllDevicesAndRedirect();
    expect(result).toEqual({ globalRevoked: true });
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'global' });
    expect(mockRemoveItem).toHaveBeenCalledWith(AUTH_STORAGE_KEY);
    expect(mockClearCaches).toHaveBeenCalledTimes(1);
    expect(mockRouterReplace).toHaveBeenCalledWith('/auth/login');
  });

  it('signOutAllDevicesAndRedirect falls back to local sign-out if global revocation fails', async () => {
    mockSignOut
      .mockResolvedValueOnce({ error: new Error('network error') })
      .mockResolvedValueOnce({ error: null });

    const result = await signOutAllDevicesAndRedirect();
    expect(result).toEqual({ globalRevoked: false });
    expect(mockSignOut).toHaveBeenNthCalledWith(1, { scope: 'global' });
    expect(mockSignOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
    expect(mockRemoveItem).toHaveBeenCalledWith(AUTH_STORAGE_KEY);
    expect(mockClearCaches).toHaveBeenCalledTimes(1);
    expect(mockRouterReplace).toHaveBeenCalledWith('/auth/login');
  });
});
