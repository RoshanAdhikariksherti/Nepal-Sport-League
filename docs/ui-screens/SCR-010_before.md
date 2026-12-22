# SCR-010 — App Settings — BEFORE snapshot

- **Route:** `/appsettingsscreen` · **File:** `src/app/appsettingsscreen.tsx` (912 lines)
- **Purpose:** Account (email/phone/password/delete), notification toggles, language, privacy, device/support.
- **Roles:** Authenticated users (registered under `Stack.Protected guard={authenticated}`).

## Backend touchpoints (unchanged by this task — listed for contract check)
| Call | file:line | trigger |
|------|-----------|---------|
| `supabase.auth.getUser()` | :178 | on mount (loadSettings) |
| `supabase.from('user_settings').select(...).eq('user_id')` | :188 | on mount |
| `supabase.from('profiles').select('is_public, discoverable')` | :189 | on mount |
| `supabase.from('profile_areas').select('area_label, show_area')` | :190 | on mount |
| `supabase.from('user_verified_phones').select(...)` | :191 | on mount |
| `AsyncStorage.getItem/setItem(SETTINGS_KEY)` | :172,219,251,262,286 | mount + saveSetting |
| `supabase.rpc('set_user_settings', {p_language})` | :257 | language change |
| `supabase.rpc('set_user_settings', {[rpcParam]})` | :273 | notification toggle |
| `supabase.from('profiles').update({[column]})` | :277 | publicProfile/appearInList |
| `supabase.from('profile_areas').update({show_area})` | :280 | showArea |
| `supabase.auth.updateUser({email})` | :316 | submit email |
| `supabase.auth.updateUser({phone})` | :326 | submit phone |
| `supabase.auth.verifyOtp({phone,type:'phone_change'})` | :336 | phone OTP |
| `supabase.auth.updateUser({password,nonce?})` | :359 | password |
| `supabase.auth.reauthenticate()` | :364 | reauth_needed |
| `supabase.auth.verifyOtp({email,type:'email'})` | :381 | delete OTP |
| `supabase.functions.invoke('delete-account')` | :393,403 | delete account |
| `supabase.auth.resend({type:'phone_change'})` | :419 | resend phone code |
| `supabase.functions.invoke('export-account-data')` | :454 | export |
| `supabase.rpc('export_my_account_data')` | :461 | export fallback |
| `supabase.auth.signInWithOtp({email})` | :524,823 | delete-otp send/resend |
| `clearQueryCache()` | :553 | clear cache |
| `registerForPushNotificationsAsync()` | :559 | notification perms |
| `signOutAndRedirect()` / `signOutAllDevicesAndRedirect()` | :397,407,432,444 | logout/delete |
| `Linking.openURL/openSettings/canOpenURL` | :570,582,584 | support/perms |
| `Clipboard.setStringAsync` | :481,590 | export/support |

## Navigation
- `navigation.goBack()` :607 · `navigation.navigate('EditUserProfile')` :652 · `navigation.navigate('BlockedUsers')` :698

## Alert.alert inventory (35 total)
**Confirm-style (2 buttons, has onPress) → showConfirm:**
- `logOut` :425 (Cancel / Log out [destructive])
- `logOutAllDevices` :437 (Cancel / Log out everywhere [destructive])
- `deleteAccount` :510 (Cancel / Send OTP & Delete [destructive, async body])
- `openNotificationPermissions` :565 (Cancel / Open Settings)

**Info-style (no buttons) → showToast (31):** :241,263,287,293,313,319,323,333,344,348,352,356,367,374,378,387,400,411,421,422,484,491,502,531,539,554,561,575,591,829,831

## Existing states
- loading (`loading`/`refreshing`, skeleton at :767), pull-to-refresh (:617), working/exporting disabled states. No list empty/error state needed (settings form).

## UI problems
1. **35 raw `Alert.alert`** — native system dialogs: not theme-aware (wrong in dark mode), inconsistent with brand, and on web they already degrade to `window.confirm`/toast. → unify via design-system Toast + ConfirmDialog.
2. No design-system import (raw RN primitives + `commonStyles`).
3. `Alert` import will become unused after conversion → remove.

## Frozen
All table/rpc/auth calls, navigation targets, validation rules, permission checks, sign-out/delete actions, text meaning. Only the **display mechanism** of alerts changes.
