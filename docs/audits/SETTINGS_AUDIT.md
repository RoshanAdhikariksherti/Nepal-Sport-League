# NSL Settings Screen — Complete Functional Audit & Implementation

**Project:** Nepal Sport League (NSL)  
**Audit Date:** 2026-12-13  
**Status:** LOCALLY VERIFIED

---

## 1. Screen & Control Checklist (`src/app/appsettingsscreen.tsx` & `src/components/ThemeSelector.tsx`)

| Section | Control / Option | Backend / Device API | Status |
|---|---|---|---|
| **Appearance** | `ThemeSelector` (`White`, `Black`, `System`) | `ThemeContext` + `AsyncStorage` (`nepal-sport-league:theme`) | LOCALLY VERIFIED |
| **Account** | Email (`Update email`) | `supabase.auth.updateUser({ email })` | LOCALLY VERIFIED |
| **Account** | Mobile number (`Update mobile number` + OTP) | `supabase.auth.updateUser({ phone })` + `verifyOtp({ type: 'phone_change' })` + `resend` | LOCALLY VERIFIED |
| **Account** | Verified numbers list | `public.user_verified_phones` | LOCALLY VERIFIED |
| **Account** | Edit profile | Navigates to `EditUserProfile` | LOCALLY VERIFIED |
| **Account** | Change password (with reauth nonce flow) | `supabase.auth.updateUser({ password, nonce })` + `reauthenticate()` | LOCALLY VERIFIED |
| **Notifications** | Push notifications, Match reminders, Team requests, Chat messages | `public.set_user_settings(...)` RPC + `AsyncStorage` | LOCALLY VERIFIED |
| **Language** | English (`en`) / नेपाली (`ne`) | `LanguageContext` -> `set_user_settings` RPC + `AsyncStorage` | LOCALLY VERIFIED |
| **Privacy** | Public profile (`is_public`) | `public.profiles` update + `AsyncStorage` | LOCALLY VERIFIED |
| **Privacy** | Show my area (`show_area`) | `public.profile_areas` update + `AsyncStorage` | LOCALLY VERIFIED |
| **Privacy** | Appear in players list (`discoverable`) | `public.profiles` update + `AsyncStorage` | LOCALLY VERIFIED |
| **Privacy** | Blocked users | Navigates to `BlockedUsers` (`list_my_blocks`, `unblock_user`) | LOCALLY VERIFIED |
| **Privacy** | Export personal data | `export-account-data` Edge Function (fallback `export_my_account_data` RPC) -> JSON download/clipboard | LOCALLY VERIFIED |
| **Privacy** | Privacy Policy & Data Rights / Terms of Service | Bilingual legal modals | LOCALLY VERIFIED |
| **Device & Support** | Notification permissions | `registerForPushNotificationsAsync()` / `Linking.openSettings()` | LOCALLY VERIFIED |
| **Device & Support** | Clear local cache | `clearQueryCache()` | LOCALLY VERIFIED |
| **Device & Support** | Help & Support | `Linking.openURL('mailto:support@nepalsportleague.com')` with clipboard fallback | LOCALLY VERIFIED |
| **Session & Account** | Log out | `signOutAndRedirect()` (`scope: 'local'` + SecureStore + cache clear) | LOCALLY VERIFIED |
| **Session & Account** | Log out from all devices | `signOutAllDevicesAndRedirect()` (`scope: 'global'` + SecureStore + cache clear) | LOCALLY VERIFIED |
| **Session & Account** | Delete account | Email OTP (`delete-otp`) or typed `DELETE` (`delete-confirm` for email-less phone accounts) -> `delete-account` Edge Function | LOCALLY VERIFIED |

---

## 2. Confirmed Bugs Fixed

1. **SET-01 (High):** `BlockedUsersScreen` was unreachable from `AppSettingsScreen`. Added **Blocked users** row under Privacy.
2. **SET-02 (High):** Notification switches previously called `.update()` directly on `public.user_settings`, which silently affected 0 rows if a user's settings row was missing. Switched to `public.set_user_settings` RPC (upsert).
3. **SET-03 (High):** `ThemeSelector` omitted `'system'` even though `ThemeContext` supports `'white' | 'black' | 'system'`. Added `System` option and bound selection state to `preference`.
4. **SET-04 (High):** `deleteAccount()` blocked phone/WhatsApp-only users with no `currentEmail`. Added `delete-confirm` modal requiring typed `DELETE` when `currentEmail` is empty.
5. **SET-05 (Medium):** Synced `setActiveLanguage(merged.language)` on load and disabled switches while `loading` is true to prevent race conditions before remote settings hydrate.
6. **SET-06 (Medium):** Added `Edit profile`, `Notification permissions`, `Clear local cache`, `Help & Support`, and `Log out from all devices`.
