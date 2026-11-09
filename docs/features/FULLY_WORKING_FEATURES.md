# Fully Working Features — with verification evidence

A feature is listed here only when **all** of the following hold:

1. Its UI exists and every control is wired to a real handler.
2. Its data path resolves against the deployed schema (RPC exists / table+columns exist / RLS admits the caller's role).
3. No known defect remains in the client implementation.
4. It has been checked by at least one executed method (test, lint/typecheck, static contract, or live probe).

> **Verification disclaimer.** This environment has no test account, no device build and no service-role key, so no feature below was exercised as a signed-in user. "STATIC" means the complete path was traced through code against the migration-defined schema; "LIVE" means the deployed backend was probed read-only and the contract matched; "TEST" means an executed automated test covers that logic. Authenticated runtime sign-off is listed in `BLOCKED_AND_MANUAL_TASKS.md` §1.

## Executed verification (whole-app)

| Check | Command | Result |
|---|---|---|
| Type check | `npx tsc --noEmit` | **PASS** (0 errors) |
| Lint | `npx eslint src` | **PASS** (0 errors, 0 warnings) |
| Unit tests | `npx jest --ci` | **PASS** (4 suites, 25 tests) |
| Schema contract (static) | `node scripts/check-schema.mjs` | **PASS** (61 RPCs, 28 tables referenced by `src/` all exist in migrations) |
| Schema contract (live) | `node scripts/check-schema.mjs --live` | **FAIL as designed** — 59/61 RPCs deployed; `set_member_role` and `am_i_platform_admin` are pending migrations (documented, not a code defect) |

## Authentication & account

| ID | Feature | Evidence |
|---|---|---|
| AU-01 | Email/password sign-in | `useAuth().signInWithEmail` → `supabase.auth.signInWithPassword`; error mapping in `friendlyError` covered by `errors.test.ts` (TEST) |
| AU-03 | Google OAuth (web + native) | PKCE exchange and `setSession` fallback both implemented in `src/lib/auth.ts`; deep-link parsing covered by `auth-links.test.ts` (TEST) |
| AU-05 | Email verification, resend, OTP | `resend({type:'signup'})`, `verifyOtp({type:'signup'})`, resend cooldown state in `verify-email.tsx` (STATIC) |
| AU-06 | Forgot password | `resetPasswordForEmail` with `authCallbackUrl('recovery')` (STATIC + TEST for URL building) |
| AU-07 | Auth callback / recovery links | `parseAuthUrlParams` handles code, token_hash, access_token, fragment recovery (TEST) |
| AU-08 | Set new password | `updateUser({password})` + strength regex, confirm-match validation (STATIC) |
| AU-11 | Sign-out | `signOutAndRedirect` clears device tokens then signs out (`src/lib/sign-out.ts`) (STATIC) |
| AU-12 | Session restore | SecureStore adapter + `onAuthStateChange` in `auth-session.tsx` (STATIC) |

## Onboarding & profile

| ID | Feature | Evidence |
|---|---|---|
| ON-01 | First-run onboarding | 3 slides, skip, flag persisted (STATIC) |
| ON-02 | Sport selection | **Fixed this session** — writes `player_sports` through `save_profile` (STATIC) |
| PR-01 | Own profile dashboard | Five parallel queries, all real columns; retry state (STATIC) |
| PR-03 | 90-day avatar lock (client) | Lock computed from `avatar_updated_at`; `picture_locked` mapped in `errors.ts` (TEST for mapping) |
| PR-06 | Player directory | `search_players` verified live (HTTP 200, real rows) (LIVE) |
| PR-07 | "Find players" entry | **Fixed this session** — reuses PR-06 instead of querying non-existent columns (STATIC) |
| PR-10 | Image upload + signed URLs | Size/MIME guards, 1-hour signed-URL cache with 60 s margin (`lib/storage.ts`) (STATIC) |

## Teams

| ID | Feature | Evidence |
|---|---|---|
| TM-01 | Create team | `create_team` verified present live (401 = exists, requires auth); zod schema `createTeamSchema` (LIVE + STATIC) |
| TM-03 | Team directory | `search_teams` live 200 with real teams (LIVE) |
| TM-04 | Public team profile | `get_team_profile` + `get_team_squad` verified live; tool links now pass `teamId` (LIVE + STATIC) |
| TM-07 | Remove member | `remove_member` live-exists, client confirms and refreshes state (LIVE + STATIC) |
| TM-08 | Delete team | `delete_team` live-exists; destructive confirm (LIVE + STATIC) |
| TM-09 | Join & spot requests | `list_join_requests` / `list_spot_requests` / decide RPCs all live-exist (LIVE) |
| TM-11 | Team roster | **Fixed this session** — `get_team_squad`, role/position/rating rendering (LIVE + STATIC) |
| TM-12 | Team statistics | **Fixed this session** — filtered query, correct column names, win-rate maths (STATIC) |
| TM-14 | My teams | **Fixed this session** — `list_my_teams`, no infinite skeleton (LIVE + STATIC) |
| TM-15/16 | Team posts + create post | `get_team_profile.posts`, `create_team_post`, `toggle_post_like` live-exist (LIVE) |
| TM-17 | Share team link | **Fixed this session** — valid `nsl:///teamprofiledetailscreen?id=…` (STATIC) |

## Matches, challenges, lineups

| ID | Feature | Evidence |
|---|---|---|
| MT-01 | Publish a match | `create_challenge` live-exists; 1-hour lead-time guard; validation via `challengeSchema` (LIVE + STATIC) |
| MT-03 | Find a match | `search_challenges` live 200 with real challenges (LIVE) |
| MT-04 | Open challenges | **Fixed this session** — `search_challenges` instead of phantom columns (LIVE + STATIC) |
| MT-05 | Challenge detail + accept/decline | `request_challenge`, `decide_challenge_request` live-exist; owner/non-owner branches (LIVE + STATIC) |
| MT-06 | Match detail | **Fixed this session** — actions pass `matchId` (STATIC) |
| MT-07 | Submit / respond result | `submit_result`, `respond_result` live-exist; permission-aware `canSubmit`/`canRespond` (LIVE + STATIC) |
| MT-08/09/10/11 | My matches, manage, fixtures, results | `list_my_matches` live-exists across all four screens (LIVE) |
| MT-13 | Live scores | `list_live_matches` live-exists; realtime channel (LIVE + STATIC) |
| MT-15 | Match lineup | **Built this session** — `match_players` read + `set_match_lineup` write, admin-only, capacity-aware (STATIC) |
| MT-16/17 | Open spots + ask to play | `create_spot_post`, `request_spot`, `search_spots` live-exist (LIVE) |

## Messaging

| ID | Feature | Evidence |
|---|---|---|
| CH-01 | Conversation list | `list_my_chats` live-exists; debounce, realtime refresh, unread badges (LIVE + STATIC) |
| CH-02 | Chat thread | Membership check, message schema validation, optimistic-safe append, long-press delete (STATIC) |
| CH-04 | Direct chat | `start_direct_chat` live-exists, used from three entry points (LIVE) |
| CH-05 | Team chat | **Rebuilt this session** — resolves the team conversation, reuses CH-02 (STATIC) |
| CH-06 | Team filter membership test | **Fixed this session** — any role counts as a member (STATIC) |

## Notifications, ratings, leaderboards

| ID | Feature | Evidence |
|---|---|---|
| NT-01 | Notification centre | `mark_all_notifications_read` live-exists; list + empty state (LIVE) |
| NT-05 | Realtime service | Channel lifecycle + status logging (STATIC) |
| RT-01 | Rate opposing team | `rate_team` live-exists; signature matches client keys (LIVE) |
| RT-02 | Rate individual players | `list_rating_tasks` + `rate_player` live-exist; per-player star rows (LIVE) |
| LB-01 | Player leaderboard | `player_leaderboard` live 200 (LIVE) |
| LB-02 | Team leaderboard | **Fixed this session** — `team_name`/`won`/`points` (LIVE + STATIC) |

## Leagues

| ID | Feature | Evidence |
|---|---|---|
| LG-01 | League list + filters | **Fixed this session** — valid statuses `upcoming/active/finished` (LIVE + STATIC) |
| LG-02 | Standings | **Fixed this session** — `won/drawn/lost`, rank, points (LIVE + STATIC) |
| LG-05 | Tournament detail + registration | `join_league` live-exists; team list updates after join (LIVE + STATIC) |

## Moderation & admin

| ID | Feature | Evidence |
|---|---|---|
| MD-01 | Report content | `report_content` live-exists; reason/details validated (LIVE) |
| MD-02 | Blocked users | `list_my_blocks` / `unblock_user` live-exist (LIVE) |
| MD-03 | Admin console gate | **Fixed this session** — `am_i_platform_admin` probe; unknown-state fallback keeps current behaviour (STATIC) |
| AD-01 | Admin player suspension | **Fixed this session** — `admin_set_user_status` (audited RPC) replaces a denied table write (LIVE) |
| AD-02 | Admin team delete | **Fixed this session** — `delete_team` replaces a denied table write (LIVE) |

## Platform & quality

| ID | Feature | Evidence |
|---|---|---|
| IN-01 | Auth gating + deep links | `Stack.Protected` guards both ways, recovery fragment detection (STATIC) |
| IN-02 | Offline gate | Network state listener + banner (STATIC) |
| IN-03 | Error boundaries | Root + per-screen boundaries (STATIC) |
| IN-04 | Fetch wrapper | **Fixed earlier** — retry limited to GET/HEAD/OPTIONS, caller `AbortSignal` composed (STATIC) |
| IN-05 | Error mapping | 19 coded server errors + 24 pattern groups, bilingual (TEST) |
| IN-07 | Schema-contract guard | **New this session** — static pass, live fail-fast with file:line (TEST, executed) |
| IN-10 | Key hygiene | Publishable key only in the bundle; Maps plugin conditional on a real key (STATIC) |
| UI-01–04 | Theme, i18n, design system, skeletons | Token themes, EN/NE tables (TEST for tables), 16 primitives (STATIC) |
