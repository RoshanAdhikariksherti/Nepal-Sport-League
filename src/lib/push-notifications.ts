import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { supabase } from './supabase';

// Configure default notification handler for in-app display
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
    priority: Notifications.AndroidNotificationPriority.HIGH,
  }),
});

/**
 * Registers the device push token with the backend.
 * Automatically handles permissions and Android notification channels.
 */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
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
