import { Redirect } from 'expo-router';

/**
 * Legacy settings hub (deprecated).
 *
 * This screen was superseded by `appsettingsscreen`, which is the real settings
 * surface: language, privacy, notification preferences, email/phone verification and
 * account deletion, all backed by `set_user_settings` and the auth APIs. The legacy
 * hub routed six of its eight rows to `EditUserProfile` (so "Language", "Privacy",
 * "Help" and "About" all opened the profile editor) and its dark-mode switch only set
 * local state, doing nothing. The profile menu entry that pointed here now lands on
 * the real settings screen.
 */
export default function SettingsDashboardScreen() {
  return <Redirect href="/appsettingsscreen" />;
}
