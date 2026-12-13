# NSL Chat, Messaging & Privacy — End-to-End Audit & Implementation

**Project:** Nepal Sport League (NSL)  
**Audit Date:** 2026-12-13  
**Status:** LOCALLY VERIFIED

---

## 1. Screen & Feature Checklist

| Screen / Module | Feature / Control | Status | Notes |
|---|---|---|---|
| `src/app/(tabs)/chats.tsx` / `src/app/chatslistscreen.tsx` | Conversation list (`list_my_chats` paginated 30/page) | LOCALLY VERIFIED | Pull-to-refresh, `AppState` foreground re-sync, realtime `messages` invalidation |
| `src/app/chatslistscreen.tsx` | Filters (`All`, `Matches`, `Teams`, `People`) & Search | LOCALLY VERIFIED | Debounced search, direct chat start (`start_direct_chat`), team chat open |
| `src/app/chatslistscreen.tsx` | Mute badge & long-press Mute/Unmute | LOCALLY VERIFIED | Calls `toggleMute` -> `set_conversation_muted` RPC |
| `src/app/matchchatscreen.tsx` | Direct, Team & Match chat messaging | LOCALLY VERIFIED | Keyset pagination (`MESSAGE_PAGE_SIZE=50`), optimistic send + failed retry/remove |
| `src/app/matchchatscreen.tsx` | Realtime `INSERT`, `UPDATE` (edits/soft-deletes), `DELETE` | LOCALLY VERIFIED | Subscribes to `postgres_changes` `event: '*'` on `messages` |
| `src/app/matchchatscreen.tsx` | Edit message & Delete message | LOCALLY VERIFIED | Long-press menu -> inline edit banner (`edit_message` RPC) & `delete_message` RPC |
| `src/app/matchchatscreen.tsx` | Typing indicators | LOCALLY VERIFIED | Throttled `setTyping`, `clearTyping` on send, `listenForTyping` with 4.5s auto-expiry |
| `src/app/matchchatscreen.tsx` | Group sender names, `(edited)` badge & read receipts | LOCALLY VERIFIED | `get_conversation_members` RPC + `last_read_at` comparison |
| `src/app/matchchatscreen.tsx` | Search in conversation, Mute toggle, Participants & Safety modal | LOCALLY VERIFIED | `searchMessages`, `toggleMute`, `ReportContent`, `block_user` |
| `src/app/singleplayerprofilescreen.tsx` | Direct message, Report player & Block player | LOCALLY VERIFIED | Wired to `start_direct_chat`, `ReportContent`, `block_user` (`p_user_id`) |
| `src/app/blockedusersscreen.tsx` | List & unblock blocked users | LOCALLY VERIFIED | Wired to `list_my_blocks` and `unblock_user` |
| `src/app/reportcontentscreen.tsx` | Report user / message / team / content | LOCALLY VERIFIED | Wired to `report_content` RPC (5 reasons + details, rate-limited 20/day) |
| `src/lib/push-notifications.ts` & `notification-routing.ts` | Chat push notifications & tap routing | LOCALLY VERIFIED | `private.on_message_insert()` trigger -> `private.notify(..., 'chat_message'/'direct_message')` -> `MatchChat` |

---

## 2. Confirmed Bugs Fixed

| ID | Severity | Component | Finding & Fix |
|---|---|---|---|
| CHAT-01 | **Critical** | `public.messages` + `20261217000005` | `editMessage` lacked `GRANT UPDATE (body, edited_at)` on `public.messages` and `messages_update_own` did not check `private.can_post_in(conversation_id)`. Added column-level grant, hardened RLS, `private.before_message_update()` trigger, and `public.edit_message(bigint, text)` RPC. |
| CHAT-02 | **High** | `public.message_typing` + `20261217000005` | `setTyping` uses `.upsert()`, which requires an `UPDATE` RLS policy in Postgres. Added `message_typing_update` policy scoped to conversation members. |
| CHAT-03 | **High** | `src/lib/rpc.ts` | `blockUserRpc` and `unblockUserRpc` passed `{ p_target_id }` instead of `{ p_user_id }`. Fixed parameter names and added regression test in `src/lib/rpc.test.ts`. |
| CHAT-04 | **High** | `public.conversation_members` + `src/lib/messaging.ts` | `convm_read` RLS restricts `SELECT` to `user_id = auth.uid()`, so `getConversationMembers` only returned the caller. Added `public.get_conversation_members(uuid)` security-definer RPC. |
| CHAT-05 | **High** | `public.messages` + `20261217000005` | No trigger existed on `public.messages` to call `private.notify` for chat messages. Added `private.on_message_insert()` respecting `conversation_members.muted`, `private.is_blocked_between`, and `user_settings.notify_chat`. |
| CHAT-06 | **Medium** | `private.anonymize_user` & `export_my_account_data` | Updated `anonymize_user` to remove `conversation_members`, `message_typing`, and `blocks`. Extended `export_my_account_data()` with `messages_sent` and `blocked_users`. |

---

## 3. Verification Evidence
- **PostgreSQL 18.3 isolated test (`scripts/dr-backup-drill.ps1`):** Applied all 58 migrations, verified `start_direct_chat`, `edit_message`, `get_conversation_members`, `on_message_insert` notification generation, unauthorized non-member read rejection (`0` rows), and `export_my_account_data()` `messages_sent`.
- **Unit & Regression Tests (`npm test`):** `src/lib/messaging.test.ts` and `src/lib/rpc.test.ts` pass.
- **Static Checks:** `npm run typecheck`, `npm run lint`, and `npm run check:schema` pass.
- **Note on Media Attachments:** NSL chat is text-only (`messages.body` 1–2000 chars); no chat file/voice/video upload UI exists in the app.
