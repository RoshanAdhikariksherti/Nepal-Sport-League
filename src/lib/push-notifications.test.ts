import { Platform } from 'react-native';
import Constants from 'expo-constants';
import {
  registerForPushNotificationsAsync,
  sendPushNotificationAsync,
  subscribeToNotificationResponses,
  subscribeToPushTokenRefresh,
  unregisterDeviceTokensAsync,
} from './push-notifications';
import { supabase } from './supabase';

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

const mockGetPermissionsAsync = jest.fn();
const mockRequestPermissionsAsync = jest.fn();
const mockSetNotificationChannelAsync = jest.fn();
const mockGetExpoPushTokenAsync = jest.fn();
const mockGetLastNotificationResponseAsync = jest.fn();
const mockAddNotificationResponseReceivedListener = jest.fn();
const mockAddPushTokenListener = jest.fn();

jest.mock('expo', () => ({
  isRunningInExpoGo: () => false,
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      extra: { eas: { projectId: 'eas-proj-1' } },
      android: { googleServicesFile: './google-services.json' },
    },
  },
}));

jest.mock('expo-notifications', () => ({
  AndroidNotificationPriority: { HIGH: 'high' },
  AndroidImportance: { MAX: 5 },
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: (...args: unknown[]) => mockGetPermissionsAsync(...args),
  requestPermissionsAsync: (...args: unknown[]) => mockRequestPermissionsAsync(...args),
  setNotificationChannelAsync: (...args: unknown[]) => mockSetNotificationChannelAsync(...args),
  getExpoPushTokenAsync: (...args: unknown[]) => mockGetExpoPushTokenAsync(...args),
  getLastNotificationResponseAsync: (...args: unknown[]) => mockGetLastNotificationResponseAsync(...args),
  addNotificationResponseReceivedListener: (...args: unknown[]) =>
    mockAddNotificationResponseReceivedListener(...args),
  addPushTokenListener: (...args: unknown[]) => mockAddPushTokenListener(...args),
}));

jest.mock('./supabase', () => ({
  supabase: {
    rpc: jest.fn(),
    auth: {
      getSession: jest.fn(),
    },
  },
}));

describe('push-notifications', () => {
  const originalPlatform = Platform.OS;
  const originalSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    (Platform as { OS: string }).OS = 'ios';
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    mockGetLastNotificationResponseAsync.mockResolvedValue(null);
    mockAddNotificationResponseReceivedListener.mockReturnValue({ remove: jest.fn() });
    mockAddPushTokenListener.mockReturnValue({ remove: jest.fn() });
  });

  afterAll(() => {
    (Platform as { OS: string }).OS = originalPlatform;
    process.env.EXPO_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
    global.fetch = originalFetch;
  });

  it('returns null without registering when notification permission is denied', async () => {
    mockGetPermissionsAsync.mockResolvedValueOnce({ status: 'undetermined' });
    mockRequestPermissionsAsync.mockResolvedValueOnce({ status: 'denied' });

    const token = await registerForPushNotificationsAsync();
    expect(token).toBeNull();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('skips Android push registration when googleServicesFile is not configured', async () => {
    (Platform as { OS: string }).OS = 'android';
    const prevAndroid = Constants.expoConfig?.android;
    if (Constants.expoConfig) {
      Constants.expoConfig.android = {};
    }

    const token = await registerForPushNotificationsAsync();
    expect(token).toBeNull();
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();

    if (Constants.expoConfig) {
      Constants.expoConfig.android = prevAndroid;
    }
  });

  it('registers Expo push token via register_device_token RPC when granted', async () => {
    mockGetPermissionsAsync.mockResolvedValueOnce({ status: 'granted' });
    mockGetExpoPushTokenAsync.mockResolvedValueOnce({ data: 'ExponentPushToken[abc123]' });
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ error: null });

    const token = await registerForPushNotificationsAsync();
    expect(token).toBe('ExponentPushToken[abc123]');
    expect(supabase.rpc).toHaveBeenCalledWith('register_device_token', {
      p_token: 'ExponentPushToken[abc123]',
      p_platform: 'ios',
    });
  });

  it('removes device tokens on sign-out via delete_my_device_tokens RPC', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ error: null });
    await unregisterDeviceTokensAsync();
    expect(supabase.rpc).toHaveBeenCalledWith('delete_my_device_tokens');
  });

  it('handles sendPushNotificationAsync success, expired session, and network errors', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: null },
      error: null,
    });
    const noSession = await sendPushNotificationAsync({ userId: 'u1', title: 'Hi', body: 'Test' });
    expect(noSession).toEqual({ ok: false, error: 'Sign in to send push notifications' });

    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: { access_token: 'jwt-1' } },
      error: null,
    });
    global.fetch = jest.fn(async () => Response.json({ sent: true, sentCount: 2 }));
    const okRes = await sendPushNotificationAsync({ userId: 'u1', title: 'Hi', body: 'Test' });
    expect(okRes).toEqual({ ok: true, sentCount: 2 });

    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: { access_token: 'jwt-1' } },
      error: null,
    });
    global.fetch = jest.fn(async () => {
      throw new Error('network down');
    });
    const netErr = await sendPushNotificationAsync({ userId: 'u1', title: 'Hi', body: 'Test' });
    expect(netErr.ok).toBe(false);
  });

  it('routes notification taps and deduplicates repeated notification IDs', async () => {
    const remove = jest.fn();
    let listenerCb: ((r: unknown) => void) | undefined;
    mockAddNotificationResponseReceivedListener.mockImplementation((cb) => {
      listenerCb = cb as (r: unknown) => void;
      return { remove };
    });
    mockGetLastNotificationResponseAsync.mockResolvedValueOnce({
      notification: {
        request: {
          identifier: 'notif-1',
          content: { data: { kind: 'team_invite', team_id: 'team-1' } },
        },
      },
    });

    const onRoute = jest.fn();
    const unsubscribe = subscribeToNotificationResponses(onRoute);
    await Promise.resolve();

    expect(onRoute).toHaveBeenCalledTimes(1);
    expect(onRoute).toHaveBeenCalledWith({ screen: 'TeamInvite' });

    // Duplicate ID should be ignored
    listenerCb?.({
      notification: {
        request: {
          identifier: 'notif-1',
          content: { data: { kind: 'team_invite', team_id: 'team-1' } },
        },
      },
    });
    expect(onRoute).toHaveBeenCalledTimes(1);

    // New ID should route
    listenerCb?.({
      notification: {
        request: {
          identifier: 'notif-2',
          content: { data: { kind: 'match_confirmed', match_id: 'm-9' } },
        },
      },
    });
    expect(onRoute).toHaveBeenCalledTimes(2);
    expect(onRoute).toHaveBeenLastCalledWith({ screen: 'MatchDetails', params: { id: 'm-9' } });

    unsubscribe();
    expect(remove).toHaveBeenCalled();
  });

  it('subscribes to OS push token refresh and cleans up listener', () => {
    const remove = jest.fn();
    mockAddPushTokenListener.mockReturnValueOnce({ remove });
    const unsub = subscribeToPushTokenRefresh();
    expect(mockAddPushTokenListener).toHaveBeenCalledTimes(1);
    unsub();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
