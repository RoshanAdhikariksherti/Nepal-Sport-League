# Broken Features & Bugs — root cause, fix, verification

Two groups below:

* **§1 Fixed in this session** — client defects found by this audit and repaired.
* **§2 Still broken** — defects whose only remedy is a server-side change this environment cannot deploy (see `BLOCKED_AND_MANUAL_TASKS.md`).

The recurring root cause is **schema drift in the client**: screens written against a schema that does not exist (`leaderboard`, `standings`, `lineup`, `recruitments`, `team_players`, `chat_messages`, `profiles.role`, `profiles.preferred_sport_id`, `profiles.district`, `profiles.rating_avg`, `challenges.title`, `challenges.expires_at`). Each of these failed silently (error object discarded) and rendered a permanent empty state, which is why they survived review.

---

## 1. Fixed in this session

| ID | Screen / module | Symptom | Root cause | Fix | Verified by |
|---|---|---|---|---|---|
| BUG-01 | `openchallengesscreen` | Cards showed a blank title and "Expires: Invalid Date" | Selected `title`, `expires_at`, `sport`, `created_by` from `challenges`; only `ground_name/starts_at/skill/players_per_side/status` exist | Rebuilt on `search_challenges` (team, sport, ground, time, distance, rating, my request status) | tsc + lint + schema-contract + LIVE (`search_challenges` 200) |
| BUG-02 | `leaderboardviewscreen` | Explore → Leaderboard always "No data" | Queried a `leaderboard` table that no migration creates | Route now re-exports the real, RPC-backed leaderboard | schema-contract (table no longer referenced) |
| BUG-03 | `leaguetablescreen` | Tournament → League table always empty | Queried a `standings` table that no migration creates | Route now re-exports `leaguestandingsscreen`; callers pass `leagueId` | schema-contract |
| BUG-04 | `findplayerscreen` | Home/Discover → Find players always empty | Filtered `profiles.role`, `.order('rating_avg')`, `district` — none exist (42703), error discarded | Reuses the working `playersdirectoryscreen` (`search_players`) | schema-contract + LIVE (`search_players` 200) |
| BUG-05 | `teamplayerscreen` | Team → Roster always "No players" | Queried a `team_players` table that no migration creates | Rewritten on `get_team_squad(team_id)`; receives `teamId` from the team card | schema-contract + LIVE |
| BUG-06 | `lineupscreen` | Team → Lineup always blank | Queried a `lineup` table that no migration creates; no match context | Rebuilt as a real match-lineup editor over `match_players` + `set_match_lineup`; entry moved to Match Details | tsc + lint (fixed purity violation) |
| BUG-07 | `teamchatscreen` | Team chat never loaded or sent a message | Read/wrote a `chat_messages` table that no migration creates | Resolves the team conversation and reuses the real chat screen | schema-contract |
| BUG-08 | `recruitmentscreen` | Recruitment board always "No applications"; accept/reject only mutated local state | Queried a `recruitments` table that no migration creates | Consolidated onto the join/spot request screen it duplicated | schema-contract |
| BUG-09 | `teamstatsscreen` | Team statistics always all zeros | `.select('*').single()` with no filter (errors on >1 row) and wrong field names (`matches`/`wins`) | Filtered by `team_id`, real columns (`played/won/draw/lost/reliability_pct`), win-rate maths | tsc + lint |
| BUG-10 | `myteamsscreen` | Infinite skeleton for signed-out users; "Nepal" for everyone | Early `return` before `setLoading(false)`; `district` column does not exist | Rewritten on `list_my_teams` with loading/error/empty states | tsc + lint + LIVE |
| BUG-11 | `leaderboardscreen` | Team tab showed blank names and "undefined wins" | Rendered `name`/`wins`; `team_leaderboard` returns `team_name`/`won`/`points` | Types and cells corrected | LIVE (signature) |
| BUG-12 | `leaguestandingsscreen` | W/D/L columns blank | Rendered `wins/draws/losses`; RPC returns `won/drawn/lost` | Types and cells corrected | LIVE (signature) |
| BUG-13 | `leaguescreen` | "Open" and "Completed" filters always empty | `open`/`completed` are not league statuses (`upcoming/active/finished/cancelled`) | Chips and colour map corrected | LIVE (`list_leagues` 200) |
| BUG-14 | `matchdetailsscreen` | "Submit result" and "Rate players" opened empty screens | Navigated with `id` or no params; both screens read `matchId` | Params corrected; "Set lineup" added for scheduled matches | tsc |
| BUG-15 | `teammanagementscreen` | Chat icon opened the challenge form; Roster/Stats opened empty screens; "Lineup" opened a blank screen | Wrong route key; no `teamId`; lineup has no team context | Icon → messages; Roster/Stats pass `teamId`; dead Lineup button removed | tsc + lint |
| BUG-16 | `teamprofiledetailscreen` | "Team ratings" always showed the no-team fallback; recruitment/players-needed/share had no team context | Tool links navigated without `teamId` | All tool links pass `{ teamId: team.id }` | tsc |
| BUG-17 | `chatslistscreen` | Team filter never opened a team chat | Compared `my_membership !== 'member'`; roles are `admin/captain/vice_captain/player` | Any membership role now opens the chat | tsc |
| BUG-18 | `sportsselectscreen` | New users' chosen sport was never saved | Wrote `profiles.preferred_sport_id` (no such column); error ignored | Persists via `save_profile` → `player_sports`, only when the player has none; errors surfaced | tsc + lint + LIVE (`save_profile` exists) |
| BUG-19 | `rolesselectscreen` | Role choice silently discarded | Wrote `profiles.role` (no such column); error ignored | Step forwards to location; global roles are not a schema concept | tsc |
| BUG-20 | `settingsdashboardscreen` | Six of eight rows opened the profile editor; dark-mode switch did nothing | Copy-pasted routes; local-only state | Route forwards to the real settings screen | tsc |
| BUG-21 | `manageplayerscreen` | "Delete" always failed; "Edit" opened the admin's own profile; email always "No email" | Direct `profiles.status` UPDATE is denied by grants; edit screen ignores `id`; no `email` column | Suspend/reactivate via `admin_set_user_status`; edit shortcut removed; status shown instead of email | tsc + lint + LIVE |
| BUG-22 | `manageteamscreen` | "Delete" always failed; deleted teams leaked into the list; area always "Nepal" | Wrote invalid status `archived`; `.neq('status','archived')`; no `district` column | `delete_team` RPC; `.eq('status','active')`; `home_area` + sport shown | tsc + lint + LIVE |
| BUG-23 | `admindashboardscreen` | Anyone could open the admin console; failures rendered as 0 with no message | No role gate; errors ignored; duplicated fetch logic | `am_i_platform_admin` probe with "admins only" state; single fetch; error + retry; counts labelled as visible rows | tsc + lint |
| BUG-24 | `userprofilescreen` | Admin console offered to every user; "My team" card ignored the team | Menu was unconditional; navigated to the Teams tab without params | Menu entry hidden only when the server says "not admin"; card opens that team's profile | tsc |
| BUG-25 | `bookgroundscreen` | Calendar entry stored a shifted time; success alert claimed a calendar event that may not exist | `new Date(… + 'Z')` treated a local slot as UTC; calendar insert result ignored | Local time constructed correctly; calendar failure reported separately | tsc |
| BUG-26 | `findvenuescreen` | Map icon opened a list, not the map | Wrong route key (`GroundLocations`) | Now opens `MapView` | tsc |
| BUG-27 | `shareteamsheetscreen` | Shared link was malformed (`nsl://teamprofiledetailscreen`) | `Linking.createURL` called without a leading `/` | Path corrected | tsc |
| BUG-28 | `tournamentdetailsscreen` | Registered team never appeared; league table opened with no league | Teams not refreshed after `join_league`; League table pushed without params | Team appended optimistically; `leagueId` passed | tsc |
| BUG-29 | `lineupscreen` (new code) | Lint error: impure `Date.now()` during render | Computed editability inline | Captured `nowMs` when data loads | `npx eslint src` (0 problems) |
| BUG-30 | Repo hygiene | Stray `%SystemDrive%/` directory and 9 temporary analysis scripts | Tooling artefacts | Removed; kept `scripts/check-schema.mjs` | `git status` |

### Defects confirmed already fixed before this session (re-verified, not re-fixed)

| ID | Item | Evidence it is fixed |
|---|---|---|
| PRE-01 | `private.is_conversation_member` (non-existent) broke `20261025000002` | 0 occurrences in `supabase/`; the file now calls `private.is_conv_member` |
| PRE-02 | `create_team` overload could ship two conflicting definitions | `drop function if exists` present at `20261027000003:154` |
| PRE-03 | `pgrst203` (ambiguous RPC) unmapped | Mapped at `src/lib/errors.ts:113` |
| PRE-04 | Invitation codes used `Math.random()` | Now `expo-crypto` `getRandomBytes` (`src/lib/auth.ts:396`) |
| PRE-05 | Fetch wrapper retried writes and dropped caller abort signals | Retry limited to GET/HEAD/OPTIONS; caller signal composed (`src/lib/supabase.ts:60-90`) |

---

## 2. Still broken (server-side blocker)

| ID | Feature | Symptom today | Root cause | Remedy | Priority |
|---|---|---|---|---|---|
| BROKEN-01 | Promote/demote team admin | "Could not update role — This feature is being updated on the server." | `public.set_member_role` is absent from the deployed project (PGRST202). Defined only in `20261027000003_team_admin_role.sql`, which is not applied | Apply the migration (steps in `BLOCKED_AND_MANUAL_TASKS.md` §2). Until then the client shows a friendly, honest message | P1 |
| BROKEN-02 | Typing indicator | Nothing happens when typing | `message_typing` table does not exist (405/404); the client degrades silently by design | Apply `20261023000001_advanced_messaging.sql` then the fixed `20261025000002` | P2 |
| BROKEN-03 | WhatsApp OTP sign-in | "Failed to send WhatsApp OTP" / 500 | Edge functions deployed without Meta credentials; `phone_otp_codes` table missing | Deploy functions with secrets; apply `20261025000001_phone_otp_codes.sql` | P2 |
| BROKEN-04 | Phone (SMS) verification | Code never arrives | Supabase phone provider not configured; `user_verified_phones` migration unapplied | Configure an SMS provider in the dashboard; apply the registry migration | P2 |
| BROKEN-05 | Push notifications | No push is delivered | No FCM/APNs credentials on the EAS project | Configure push credentials and rebuild | P2 |

### How the fix for BROKEN-01 was prepared

1. Verified the migration's `create_team` guard is present (no overload ambiguity).
2. Verified the function body authorises correctly (refuses self-change and `captain`), so no client workaround is desirable.
3. Confirmed the client already surfaces the failure honestly (`pgrst202` → bilingual "not available on the server yet").
4. Added `scripts/check-schema.mjs --live`, which now **fails by design** and names this exact RPC with its call site — so the drift cannot be forgotten again.
