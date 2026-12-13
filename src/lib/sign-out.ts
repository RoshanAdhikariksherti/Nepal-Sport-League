import { router } from 'expo-router';
import { supabase } from './supabase';
import { secureStorage } from './secureStorage';
import { writeDiagnosticLog } from './diagnostics';
import { unregisterDeviceTokensAsync } from './push-notifications';
import { clearSessionCaches } from './session-caches';

export const AUTH_STORAGE_KEY = 'auth-token';

/**
 * Signs the user out and moves them to the login screen.
 *
 * `scope: 'local'` skips the server logout call on purpose: in global scope a
 * failed network request aborts signOut before the session is removed, which
 * leaves the user stuck logged in. The refresh token is dropped from storage
 * either way, so nothing can reuse it.
 *
 * The replace may land before AuthSessionProvider publishes the signed-out
 * state, so `/auth/login` is not registered yet and React Navigation drops
 * the navigation. The root layout retries the redirect once the session
 * state updates, so a dropped replace here is harmless.
 */
export async function signOutAndRedirect(): Promise<void> {
  await unregisterDeviceTokensAsync().catch(() => {});
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch (error) {
    void writeDiagnosticLog('auth.sign-out', error);
  }
  // Belt and braces: signOut removes this key itself, but a storage adapter
  // error must not leave a live session behind on the device.
  try {
    await secureStorage.removeItem(AUTH_STORAGE_KEY);
  } catch (error) {
    void writeDiagnosticLog('auth.sign-out.storage', error);
  }
  // Drop user-scoped memory caches so the next account cannot see this user's
  // profile, teams, signed image URLs or saved location.
  clearSessionCaches();
  router.replace('/auth/login');
}

/**
 * Revokes all active sessions/refresh tokens for the user across all devices
 * (`scope: 'global'`), then clears local storage and redirects to login.
 */
export async function signOutAllDevicesAndRedirect(): Promise<{ globalRevoked: boolean }> {
  let globalRevoked = false;
  await unregisterDeviceTokensAsync().catch(() => {});
  try {
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (!error) {
      globalRevoked = true;
    } else {
      void writeDiagnosticLog('auth.sign-out-global', error);
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    }
  } catch (error) {
    void writeDiagnosticLog('auth.sign-out-global', error);
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  }
  try {
    await secureStorage.removeItem(AUTH_STORAGE_KEY);
  } catch (error) {
    void writeDiagnosticLog('auth.sign-out.storage', error);
  }
  clearSessionCaches();
  router.replace('/auth/login');
  return { globalRevoked };
}
