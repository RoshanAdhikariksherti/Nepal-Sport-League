# NSL Push Notification System — End-to-End Audit & Hardening

**Project:** Nepal Sport League (NSL)  
**Audit Date:** 2026-12-13  
**Status:** In Progress

---

## 1. Architecture & Component Inventory

| Layer | Component | Purpose |
|---|---|---|
| **App Config** | `app.json` | Expo Notifications plugin (`#22C55E`), Android `POST_NOTIFICATIONS` / `RECEIVE_BOOT_COMPLETED` / `VIBRATE`, iOS bundle ID `com.merokitab.nepalsportleague`, EAS projectId `dfeb2d76-3328-44d0-bd0c-a35fa42298d5`. |
| **Client Lifecycle** | `src/lib/push-notifications.ts` | Dynamic `expo-notifications` loader (Expo Go Android crash guard), Android `'default'` channel, permission request, `register_device_token` RPC, `delete_my_device_tokens` on sign-out, `sendPushNotificationAsync`, `subscribeToNotificationResponses` (cold + warm start tap deduplication). |
| **Session Integration** | `src/lib/auth-session.tsx`, `src/lib/sign-out.ts`, `src/app/_layout.tsx` | Registers token on sign-in / initial session, removes tokens on sign-out, subscribes to notification taps when authenticated. |
| **Routing** | `src/lib/notification-routing.ts` | Maps `kind` + `data` payloads (`challenge_id`, `conversation_id`, `match_id`, `team_id`, `team_invite`, `league_invite`, `referral*`, `follow`) to app screens. |
| **Preferences UI** | `src/app/appsettingsscreen.tsx` | Toggles `notify_push`, `notify_reminders`, `notify_team_requests`, `notify_chat` in `public.user_settings` + `AsyncStorage`. |
| **Database** | `public.device_tokens`, `public.user_settings`, `public.notifications`, `public.notification_outbox` | `register_device_token` (rate-limited 30/day, max 10 devices/user), `unregister_device_token`, `delete_my_device_tokens`, `private.notify` (honours `user_settings`), `trg_enqueue_push_on_notification` trigger, `claim_notification_outbox` (`SKIP LOCKED` + 5-min lease). |
| **Edge Functions** | `send-push-notification/index.ts`, `process-push-outbox/index.ts` | Direct push (self or platform admin) and cron outbox worker with Expo Push API batching & `DeviceNotRegistered` token pruning. |

---

## 2. Notification Events Matrix

| Event Kind(s) | Source RPC / Trigger | Preference Gate | Routing Target |
|---|---|---|---|
| `team_invite`, `league_invite` | `invite_player`, `invite_by_phone`, `invite_team_to_league` | `notify_push` | `TeamInvite` |
| `join_request`, `member_joined`, `spot_request`, `invite_accepted`, `invite_declined` | `request_to_join`, `accept_team_invite`, `request_spot`, `respond_team_member_invite` | `notify_push` + `notify_team_requests` | `TeamProfileDetail` (`team_id`) |
| `team_deleted`, `captain_assigned`, `vice_assigned`, `removed_from_team`, `role_changed`, `spot_accepted`, `spot_declined`, `post_comment` | Team & spot RPCs | `notify_push` | `TeamProfileDetail` (`team_id`) / `AppNotifications` |
| `challenge_request`, `challenge_cancelled`, `request_declined` | Challenge RPCs | `notify_push` | `ChallengeDetail` (`challenge_id`) |
| `match_confirmed`, `match_cancelled`, `player_left`, `time_proposal`, `time_response`, `rated` | Match RPCs | `notify_push` | `MatchDetails` (`match_id`) |
| `result_submitted`, `result_response` | Result RPCs | `notify_push` | `MatchResultSubmit` (`match_id`) |
| `chat_message`, `direct_message`, `message`, `match_chat` | Messaging RPCs | `notify_push` + `notify_chat` | `MatchChat` (`conversation_id` / `match_id`) |
| `match_reminder`, `reminder` | Reminder events | `notify_push` + `notify_reminders` | `MyMatches` / `MatchDetails` |
| `referral_reward`, `referral_welcome_reward` | `try_credit_referral` | `notify_push` (checked by outbox worker) | `SendInvitation` |
| `new_follower` | `follow_user` | `notify_push` | `SinglePlayerProfile` (`follower_id`) |

---

## 3. Confirmed Findings & Fixes

| ID | Severity | Component | Finding | Status |
|---|---|---|---|---|
| PUSH-01 | **High** | `process-push-outbox` + `claim_notification_outbox` | Failed deliveries reset `claimed_at = NULL` with `status = 'pending'` without `next_attempt_at` backoff, burning all 3 retry attempts immediately on consecutive cron runs. | Fixing |
| PUSH-02 | **High** | `src/lib/auth-session.tsx` | Calls `registerForPushNotificationsAsync()` on `TOKEN_REFRESHED` (contrary to its own comment) and double-fires on launch (`INITIAL_SESSION` + `getSession`), wasting the 30/day `register_device_token` quota. | Fixing |
| PUSH-03 | **High** | `src/lib/push-notifications.ts` | Missing `Notifications.addPushTokenListener` subscription to persist OS-rotated push tokens while signed in. | Fixing |
| PUSH-04 | **Medium** | `process-push-outbox/index.ts` | Outbox Expo messages omit `priority: 'high'` and `channelId: 'default'` (unlike `send-push-notification`), which degrades Android heads-up delivery. | Fixing |
| PUSH-05 | **Config (External)** | `app.json` (Android FCM) & EAS / Apple APNs | `app.json` has no `android.googleServicesFile` (`google-services.json`), so `registerForPushNotificationsAsync` safely returns `null` on Android until Firebase FCM is configured for EAS builds; iOS requires APNs key in EAS. | Documented (cannot invent credentials) |

---

## 4. External Platform Configuration Required for Production Devices
1. **Android (FCM):** Create a Firebase project for `com.merokitab.nepalsportleague`, download `google-services.json`, configure `expo.android.googleServicesFile` in `app.json`, and upload the FCM V1 service-account key to Expo EAS (`eas credentials`).
2. **iOS (APNs):** Ensure an Apple Push Notification key (`.p8`) is configured in Expo EAS for `com.merokitab.nepalsportleague`.
3. **Outbox Worker Cron:** Schedule `process-push-outbox` via Supabase Cron / `pg_cron` + `pg_net` (or external scheduler) with `Authorization: Bearer <PUSH_OUTBOX_CRON_SECRET>`.

---

## 5. Verification Log
*(To be updated after implementation and test runs)*
