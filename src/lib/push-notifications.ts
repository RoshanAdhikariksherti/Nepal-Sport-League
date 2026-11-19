import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import { supabase } from './supabase';

type NotificationsModule = typeof import('expo-notifications');

let Notifications: NotificationsModule | null = null;

// Remote push notifications are unavailable in Expo Go on Android since SDK 53,
// and native modules like ExpoTopicSubscriptionModule are not present in Expo Go.
// We dynamically require expo-notifications only outside Expo Go on Android to avoid crashes.
const isUnsupportedInExpoGo = Platform.OS === 'android' && isRunningInExpoGo();

if (Platform.OS !== 'web' && !isUnsupportedInExpoGo) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- dynamic require is intentional: importing expo-notifications statically crashes Expo Go on Android (SDK 53+)
    const loaded = require('expo-notifications') as NotificationsModule;
    Notifications = loaded;
    // Configure default notification handler for in-app display
    loaded.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
        priority: loaded.AndroidNotificationPriority.HIGH,
      }),
    });
  } catch (error) {
    console.warn('[push-notifications] expo-notifications native module not available:', error);
    Notifications = null;
  }
}

/**
 * Registers the device push token with the backend.
 * Automatically handles permissions and Android notification channels.
 */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  try {
    if (Platform.OS === 'web' || !Notifications) {
      return null;
    }

    // Configure Android notification channel
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#22C55E',
      });
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return null;
    }

    // Get the Expo push token
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    const tokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = tokenData.data;

    if (!token) return null;

    // Register with Supabase backend
    const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
    const { error } = await supabase.rpc('register_device_token', {
      p_token: token,
      p_platform: platform,
    });

    if (error) {
      console.warn('Failed to register device token with Supabase:', error.message);
    }

    return token;
  } catch (error) {
    console.warn('Error configuring push notifications:', error);
    return null;
  }
}

/**
 * Removes device tokens on sign-out so notifications are not delivered to logged out accounts.
 */
export async function unregisterDeviceTokensAsync(): Promise<void> {
  try {
    await supabase.rpc('delete_my_device_tokens');
  } catch (error) {
    console.warn('Failed to unregister device tokens:', error);
  }
}

export interface PushNotificationPayload {
  userId?: string;
  userIds?: string[];
  title: string;
  body: string;
  data?: Record<string, unknown>;
  kind?: string;
}

/**
 * Triggers server-side push notification dispatch via the send-push-notification edge function.
 */
export async function sendPushNotificationAsync(
  payload: PushNotificationPayload,
): Promise<{ ok: boolean; sentCount?: number; error?: string }> {
  try {
    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) {
      return { ok: false, error: 'Supabase is not configured' };
    }

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError) return { ok: false, error: 'Could not confirm the signed-in session' };
    const token = session?.access_token;
    if (!token) return { ok: false, error: 'Sign in to send push notifications' };

    const response = await fetch(`${supabaseUrl}/functions/v1/send-push-notification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        user_id: payload.userId,
        user_ids: payload.userIds,
        title: payload.title,
        body: payload.body,
        data: payload.data,
        kind: payload.kind,
      }),
    });

    const result = await response.json();
    if (!response.ok) {
      return { ok: false, error: result.error ?? 'Push delivery failed' };
    }

    return { ok: true, sentCount: result.sentCount };
  } catch (err) {
    console.warn('sendPushNotificationAsync error:', err);
    return { ok: false, error: String(err) };
  }
}
