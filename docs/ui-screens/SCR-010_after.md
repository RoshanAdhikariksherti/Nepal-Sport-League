# SCR-010 — App Settings — AFTER snapshot

**Files this task changed (UI-only):**
- `src/components/ui/ConfirmDialog.tsx` (NEW, additive design-system component)
- `src/components/ui/index.ts` (+12: re-export ConfirmProvider/useConfirm/showConfirm)
- `src/app/_layout.tsx` (+9: mount `<ConfirmProvider>` inside existing `<ToastProvider>`)
- `src/app/appsettingsscreen.tsx` (31 `Alert.alert`→`showToast`, 4 `Alert.alert`→`showConfirm`, removed unused `Alert` import)

## Contract comparison (backend must be identical)
| Item | Before | After | Result |
|------|--------|-------|--------|
| `supabase.auth.getUser` / 4 `from().select` / AsyncStorage (loadSettings) | :178-219 | unchanged lines | **PASS** |
| `supabase.rpc('set_user_settings', {p_language})` | :257 | :257 | **PASS** |
| `supabase.rpc('set_user_settings', {[rpcParam]})` | :273 | :273 | **PASS** |
| `from('profiles').update` / `from('profile_areas').update` | :277,280 | same | **PASS** |
| `auth.updateUser({email/phone/password,nonce})` | :316,326,359 | same | **PASS** |
| `auth.verifyOtp` / `auth.reauthenticate` | :336,364,381 | same | **PASS** |
| `functions.invoke('delete-account'/'export-account-data')`, `rpc('export_my_account_data')` | :393,403,454,461 | same | **PASS** |
| `auth.resend({type:'phone_change'})` | :419 | same | **PASS** |
| `auth.signInWithOtp({email})` (delete + resend) | :524,823 | same | **PASS** |
| `signOutAndRedirect` / `signOutAllDevicesAndRedirect` | :397,407,432,444 | same | **PASS** |
| `Linking.openSettings` / `canOpenURL` / `openURL` | :570,582,584 | same | **PASS** |
| `clearQueryCache()` / `registerForPushNotificationsAsync()` / `Clipboard` | :553,559,481,590 | same | **PASS** |
| Validation rules (email/phone/OTP regex, passwordSchema, DELETE text) | :312,322,332,346,399 | unchanged | **PASS** |
| Navigation `goBack` / `navigate('EditUserProfile'/'BlockedUsers')` | :607,652,698 | unchanged | **PASS** |
| Destructive confirm gating (logout/delete require confirm) | yes | yes (showConfirm destructive) | **PASS** |
| Alert text meaning | same strings | same strings (passed to toast/dialog) | **PASS** |
| Removed: `Alert` import | present | removed (now unused) | UI-only |

## Gates
- `npx tsc --noEmit` → **EXIT 0**
- `npx eslint` (screen + ConfirmDialog + _layout + index) → **0 errors, 0 warnings**
- `git diff --name-only` for this task = only the 4 files above. No `supabase/`, service, data-hook, type, config, or `package.json` edited.

## Verdict: ALL PASS — backend contract intact; only alert presentation changed.
