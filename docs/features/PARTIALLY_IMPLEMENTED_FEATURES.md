# Partially Implemented Features

Each entry states what works today, what is missing, and the exact completion work.

## Read/write surface gaps

### P-01 · Edit own profile (`edituserprofilescreen.tsx`) — P2
* **Works:** name, area, bio, avatar upload, sports/skill chips, validation, image compression.
* **Missing 1 — first-time INSERT.** The screen inserts into `public.profiles` when no row is found. `profiles` grants `UPDATE` to `authenticated` but no `INSERT` grant/policy exists, so that branch always fails `42501`. In practice `private.handle_new_user()` creates the row at signup, so the branch is dead — but it is a landmine.
  *Fix:* drop the insert branch and call `save_profile` (below).
* **Missing 2 — bypasses the supported RPC.** `public.save_profile(p_display_name, p_avatar_path, p_sports, p_area, p_lat, p_lng, p_clear_avatar, p_bio)` (20261021000013:12) atomically updates the profile, replaces `player_sports`, upserts `profile_areas` and `private.user_home`, and rate-limits. The screen writes four tables directly instead, so it re-implements (worse) the server's validation.
  *Fix:* call `save_profile` once with the whole form state.
* **Missing 3 — one skill for all sports.** The screen keeps a single `skill` state and writes it to every kept sport (line ~203). `save_profile` accepts per-sport `skill`/`position`.
* **Missing 4 — no unsaved-changes guard.**

### P-02 · Team admin settings (`manageteamdetailsscreen.tsx`) — P1
* **Works:** edit name/area/ground/about/visibility, logo upload with 90-day lock, member list, remove member, delete team, entry points to requests and open spots.
* **Blocked:** "Make admin / Remove admin" calls `set_member_role`, which does not exist on the deployed project (PGRST202). Root cause is a missing migration, not client code.
* **Missing:** team size cannot be edited (server requires it in `update_team`, client always sends the current value); no confirm on leave-team.

### P-03 · Team invitations (`teaminvitescreen.tsx`) — P2
* **Works:** create invite code, accept code, copy/share.
* **Blocked:** "Invite by phone" needs `public.invite_by_phone` plus the verified-phone registry (`20261021000001`/`000002`) applied.
* **Missing:** no list/revoke of outstanding invites (`team_invites.revoked` is never set by the client).

### P-04 · Public player profile (`singleplayerprofilescreen.tsx`) — P2
* **Works:** `get_player_profile`, team memberships, message button, reviews count.
* **Missing:** the RPC returns `can_rate`, but the screen never renders a rating CTA, so the only path to rating a player is finishing a match.

### P-05 · Reviews / achievements (`reviewsscreen.tsx`, `achievementsscreen.tsx`) — P3
* **Works:** render from `get_player_profile`, tabs/segments.
* **Missing:** no error or empty state; reviews are capped at 10 and comment-less ratings are dropped server-side; achievements are derived client-side and never persisted (no achievements table/RPC exists).

### P-06 · Challenge management (`managechallengesscreen.tsx`) — P3
* **Works:** lists open challenges from the `challenges` table.
* **Missing:** no actions (close/cancel/edit), and it duplicates `openchallengesscreen`; it is not reachable from any menu.

### P-07 · League browsing (`findtournscreen.tsx`) — P2
* **Works:** `list_leagues`, search box, create shortcut.
* **Missing:** an RPC failure renders "No tournaments found" (no error state); "Join" only navigates; refetches on every keystroke without debounce.

### P-08 · Create tournament (`createtournamentscreen.tsx`) — P2
* **Works:** form, validation, `admin_create_league`.
* **Missing:** format, team cap and venue have no columns, so they are concatenated into `description` (data loss); the RPC is admin-only while the entry point is public, so non-admins always fail; invalid registration-close date is silently sent as `null`.

### P-09 · Manage tournaments (`managetournamentsscreen.tsx`) — P2
* **Works:** list with team counts, status change RPC, create shortcut.
* **Missing:** no confirmation on cancel; failures only reach diagnostics; list never refreshes after a change; "Edit" opens read-only detail.

### P-10 · Bracket (`bracketscreen.tsx`) — P3
* **Works:** bracket layout from `league_teams`, share text, clear.
* **Missing:** fake "Seed 1..8" fallback when fewer than 8 teams; `limit(16)` truncates larger leagues; picks are ephemeral (nothing persisted); query errors discarded; no back affordance.

### P-11 · Ground booking (`bookgroundscreen.tsx`) — P2
* **Works:** date chips, slot grid, insert into `ground_bookings`, calendar entry, availability screen link.
* **Missing:** no booking RPC exists, so the client writes tables directly (RLS-only protection, no server-side double-booking guard); slot availability read twice; a failed ground load renders "Ground not found"; initial slot from params may already be booked.

### P-12 · Ground availability (`groundavailabilitiescreen.tsx`) — P2
* **Works:** hourly grid from `ground_bookings`.
* **Missing:** date pinned to today; query errors leave every slot marked free (double-booking risk); no ground name; no empty/error state.

### P-13 · Venue search (`findvenuescreen.tsx`) — P2
* **Works:** list + search; book entry; (fixed) map button opens the map.
* **Missing:** query errors ignored → permanent "No venues found"; nested touchables (card + button).

### P-14 · Grounds by region (`groundlocationsscreen.tsx`) — P3
* **Works:** region chips, list, map banner, booking entry, error/empty handling.
* **Missing:** "region" is a substring match on name/area (no region column); loading not reset on refocus; stale error not cleared.

### P-15 · Calendar (`calendarscreen.tsx`) — P3
* **Works:** month grid, navigation, event list.
* **Missing:** day cells are not tappable (no drill-down); 10 events per month cap; errors replace the calendar with no retry; no create/delete.

### P-16 · Players-needed feed (`playersneededscreen.tsx`) — P3
* **Works:** realtime `search_spots`, skill chips, ask-to-play.
* **Missing:** no loading state; the tab row mixes local state with navigation, so "Challenges"/"Teams" push a new screen instead of switching tabs.

### P-17 · Message extras (`lib/messaging.ts`) — P3
* **Works:** edit/delete/search/mute/leave services.
* **Missing:** attachments have no upload UI; message search is client-side; mute has no control.

### P-18 · Team matches / stats entry points — P3
* **Works:** list from `list_my_matches`.
* **Missing:** `teammatchesscreen` receives no `teamId`, so it shows all of the user's matches rather than the selected team's.

### P-19 · Admin dashboard counters — P3
* **Works:** counts, refresh, pull-to-refresh, navigation to management screens.
* **Missing:** counts are RLS-scoped (not platform totals) — now labelled as such; no per-metric drill-down.

### P-20 · Map rendering — P2
* **Works:** native + web map components, challenge markers, live updates.
* **Blocked:** Android/iOS tiles need a real `GOOGLE_MAPS_API_KEY`; without it the app degrades to list mode by design.
