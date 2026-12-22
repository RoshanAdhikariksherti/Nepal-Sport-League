# Data & Network Audit — Phase-0 Baseline (Auditor-Data)

## 1. Scope & method

Read-only inspection of the Supabase data layer and its call sites. Root: `C:\xampp\htdocs\AI_Project\nepal-sport-league`.

Method:
- Enumerated every `supabase.rpc(` and `supabase.from(` call site with ripgrep (`rg`), excluding `*.test.ts(x)`.
- Read the data-layer files: `src/lib/supabase.ts`, `src/lib/rpc.ts`, `src/lib/queries.ts`, `src/lib/query-cache.ts`, `src/lib/session-caches.ts`, `src/lib/messaging.ts`, `src/lib/nearby.ts`, `src/lib/realtime-service.ts`, `src/hooks/use-unread-counts.ts`, `src/hooks/use-paginated-list.ts`, `src/lib/storage.ts`.
- Traced mount/focus fetch paths for the heavy screens: home, explore, teamdirectory, playersdirectory, chatslist, leaderboard, calendar, singleplayerprofile.
- Verified whether per-row helpers (`getImageUrl`) are network calls before classifying anything as N+1.

Conventions respected: direct `supabase.rpc(...)` / `supabase.from(...)` in screens is the repo norm and is NOT reported as a defect. `@/lib/rpc` typed wrappers and `@/lib/queries` `cachedRpc` both exist; adoption is partial. No switching of conventions is proposed.

Disk state is current — the prior refetch-churn fixes (useFocusEffect deps → refs, e.g. `use-paginated-list.ts:71-76`) are present and accounted for.

## 2. Findings

| ID | file:line | category | severity | finding | why |
|----|-----------|----------|----------|---------|-----|
| D-01 | `src/app/chatslistscreen.tsx:103,105,132` | waterfall | P2 | On focus, `getUser()` → `from('profiles')` → `rpc('search_teams')` run as sequential `await`s inside one effect, not parallelized. | Three independent round-trips serialize; on 2G this is ~3× RTT added to chat-list open. `search_teams` does not depend on the profiles result. |
| D-02 | `src/lib/nearby.ts:161-164,186` | waterfall | P2 | `findNearestTournaments` awaits 2× `list_leagues`, then a dependent `from('matches')` `.in(leagueIds)` query sequentially. | The matches lookup legitimately depends on league ids, but the two `list_leagues` calls and the eventual `matches` query could be collapsed server-side; as written it is a 2-stage waterfall on every explore open (mitigated by 60s SWR cache). |
| D-03 | `src/app/(tabs)/home.tsx:151-158,200-203` | waterfall | P2 | After the 6-way `Promise.all`, a second `await` fetches `team_stats` (chained). | One extra serialized round-trip after the main batch; batched via `.in()` so not N+1, but the stats could be folded into the initial parallel group only if team ids were known — currently they are not, so this is inherent. Low impact, single query. |
| D-04 | `src/app/matchdetailsscreen.tsx:129-138,215` | waterfall | P2 | 6-call `Promise.all` on open, then a chained `from('team_members')` admin query at 215. | Extra serialized request after the main batch; admin-membership check is not in the parallel group. |
| D-05 | `src/app/calendarscreen.tsx:266-271` | over-fetch | P2 | `from('calendar_events').select('*')` with no column projection (bounded by month `gte/lt`, no `.limit`). | Pulls every column per event; month window bounds row count but not payload width. |
| D-06 | `src/app/tournamentdetailsscreen.tsx:159` | over-fetch | P2 | `from('leagues').select('*')` in the on-open `Promise.all`. | Full-row fetch where the screen likely needs a subset; `maybeSingle` so ≤1 row, low volume. |
| D-07 | `src/app/bracketscreen.tsx:146` | missing-pagination | P2 | `from('matches').select(...).eq('league_id', ...).order('starts_at')` with no `.limit`/`.range`. | A large league could return an unbounded match set; the sibling `league_teams` query at 145 is `.limit(32)`-capped but matches are not. |
| D-08 | `src/app/(tabs)/home.tsx:134` | correctness (fetch-flow) | P2 | `return () => { active = false; };` sits inside the `if (isFresh)` block (lines 131-135), between `setLoading(false)` and the closing brace. | Functionally it returns the cleanup and skips the fetch when cache is fresh (intended), but the misplaced indentation reads like a merge artifact and is fragile. **UNVERIFIED** as intentional vs. copy-paste — confirm author intent. |
| D-09 | scattered | positive / no-defect | — | Per-row `await getImageUrl(...)` in `.map`/`Promise.all` (leaderboard `165-186`, playersdirectory `168-171`, teamdirectory `114-117`, myteamsscreen `145-149`, teamplayerscreen `140-144`, myfollowingscreen `108-118`, searchfiltersmodalscreen `177-186`, teampostsfeedscreen `165-168`, manageplayerscreen `126-129`) is **NOT** an N+1. | `storage.ts:244-249` shows `getImageUrl` is a synchronous Cloudinary URL template builder (returns a resolved Promise, zero network). These loops issue no requests. Recorded so the swarm does not mis-flag them. |
| D-10 | `src/lib/queries.ts` vs call sites | caching-adoption | P2 | A capable cache layer exists (`queryWithCache`: 45s TTL, in-flight dedup, SWR, offline fallback) but is adopted in only ~15 screens via `cachedRpc`. High-traffic reads still call `supabase.rpc` directly: home `154-157`, leaderboard `151-154`, teamprofiledetailscreen `213-218`, chatslist `45`, myteamsscreen `128`. | Uncached direct reads re-fetch on every focus with no dedup, multiplying Postgres load and 2G latency — the exact problem `queries.ts:1-14` documents. Not a bug, but the biggest available win. |
| D-11 | `src/app/admindashboardscreen.tsx:65-69`, `src/app/(tabs)/home.tsx:153`, `src/hooks/use-unread-counts.ts:42-43` | positive / no-defect | — | `select('*', { count: 'exact', head: true })` — 7 occurrences. | `head:true` returns count only, no rows; these are NOT over-fetches despite `select('*')`. Counted separately from real over-fetch (`D-05`, `D-06`). |

## 3. Counts / metrics

- **Total `supabase.rpc(` call sites (non-test):** 245
- **Total `supabase.from(` call sites (non-test):** 65
- **`@/lib/rpc` typed-wrapper imports:** 6 files (`achievementsscreen`, `bookgroundscreen`, `auth/send-invitation`, `locationselectscreen`, `managematchscreen`, `userprofilescreen`) — minority convention, left as-is.
- **`cachedRpc` adoption:** ~15 screens (bracket, calendar, matchdetails, matchhistory, teammatches, results, leaderboard-adjacent, playersdirectory, teamdirectory, openchallenges, leaguescreen, leaguestandings, livescore, tournamentdetails, creatematch, realtime-service).
- **`select('*')` occurrences (non-test):** 10 total → 7 are `head:true` count-only (not over-fetch, D-11); **3 are real row over-fetches** (D-05, D-06, and `manageteamdetailsscreen`-adjacent `match_live` single-row at `managematchscreen.tsx:209`).
- **`.range(` occurrences:** 1 (`appnotificationscreen.tsx:40`, via `use-paginated-list`).
- **`.limit(` occurrences:** 33.
- **Unpaginated list `.from()` reads (no `.limit`/`.range`, non-`.in`, non-`maybeSingle`):** 1 clear case — `bracketscreen.tsx:146` (D-07). Others (`teammatchesscreen:98/104`, `playersneededscreen:181/187`, `managechallengesscreen:80/83`, `messaging.ts:63`, `CommunityFeedScreen:568/575/582/588`) are capped with `.limit()`.
- **Requests-on-open (network round-trips, excluding non-network `getImageUrl`):**
  - **home:** 7 (6 parallel + 1 chained `team_stats`) — module `homeCache` guards refetch (D-03).
  - **explore:** ~6 (1 `getUserLocation` + nearby helpers: grounds 1, challenges 1, tournaments 3, players 1) — all `queryWithCache` SWR 60s.
  - **leaderboard:** 4 (4 parallel RPCs; per-row `getImageUrl` = 0 net) — direct, uncached (D-10).
  - **teamdirectory:** 1 (`getUserLocation` + `cachedRpc search_teams`).
  - **playersdirectory:** 1 (`refreshOnce`/`getUserLocation` + `cachedRpc search_players`).
  - **chatslist:** 3-4 sequential (`list_my_chats` + `getUser` + `profiles` + `search_teams`) — waterfall D-01, uncached.
  - **calendar:** 3 (`getUser` + `Promise.all[calendar_events, 2× cachedRpc list_my_matches]`).
  - **singleplayerprofile:** 3 (parallel `get_player_profile` + `get_follow_stats` + `get_favorite_vote_summary`).
- **Cache: YES.** Custom, not a library. `src/lib/query-cache.ts` (`queryWithCache`: Map-backed, 45s default TTL, in-flight dedup via `pendingFetches`, stale-while-revalidate, offline stale fallback) + `src/lib/queries.ts` (`cachedRpc` + named `invalidate*` helpers wired into `src/lib/rpc.ts` mutation sites). `src/lib/session-caches.ts` wipes user caches on sign-out. **No react-query / SWR / Apollo / redux** (confirmed absent in `package.json` and source).
- **Refetch-on-focus:** `useFocusEffect` used widely; churn reduced by `use-paginated-list.ts:71-76` (callbacks read through a ref). Uncached screens (D-10) refetch fully on each focus.
- **Realtime:** `use-unread-counts.ts:113-136` — single channel, foreground-gated + debounced (600ms), unique channel name per mount to survive Strict Mode/fast-refresh overlap. `realtime-service.ts:184-191,264-269` — debounced (900ms) refetch via `cachedRpc(..., force)` on `postgres_changes`. Well-behaved; no polling timers found.

## 4. Quick wins

1. **Route the hot uncached reads through `cachedRpc`** (home `list_my_matches`/`search_teams`/`list_leagues`, leaderboard `player_leaderboard`/`team_leaderboard`/`list_favorite_rankings`, teamprofiledetailscreen profile/squad/follow/vote, chatslist `list_my_chats`). The wrapper is drop-in (`{data,error}`-shaped, `queries.ts:11-12`) and already has invalidation wired at mutation sites — this is the single highest-leverage, lowest-risk change (D-10).
2. **Parallelize the chatslist effect** — `Promise.all([getUser, profiles, search_teams])` where independent (D-01).
3. **Project columns instead of `select('*')`** in `calendarscreen.tsx:268` and `tournamentdetailsscreen.tsx:159` (D-05, D-06).
4. **Add `.limit()` to `bracketscreen.tsx:146`** to match the sibling capped `league_teams` query (D-07).
5. **Clarify `home.tsx:134` return placement** (D-08) — cosmetic/robustness, confirm intent first.

## 5. Open questions / shared-change requests

- **`src/lib/queries.ts` / `src/lib/query-cache.ts` (shared, read-only for me):** Confirm intended TTL policy before widening `cachedRpc` adoption — leaderboard/home may want shorter than the 45s default given live scores. Proposing only adoption, not a contract change.
- **`src/app/(tabs)/home.tsx:134` (D-08):** Is the early `return` inside `if (isFresh)` intentional cache-hit short-circuit or a misplaced cleanup? Needs owner confirmation before any edit.
- **Backend contract:** `search_players`/`search_teams` return `avatar_path`/`logo_path` but not resolved URLs; screens build URLs client-side via `getImageUrl`. If a future change returns signed URLs, the per-row loops (D-09) would become real N+1s — flagging the boundary, not requesting a change.
- **`cachedRpc` vs direct `.rpc` split:** ~15 of many screens use the cache. Is there a deliberate freshness rationale for the uncached ones (e.g. leaderboard wanting always-live ranks)? UNVERIFIED — confirm with product before mass-migrating.
- **Pagination:** Most list reads rely on RPC `p_limit`/`p_offset` params (server-side paging) rather than `.range()`; only `appnotificationscreen` uses the `use-paginated-list` hook. Confirm whether other long lists (chats, my-matches) are expected to grow beyond their RPC limits and need client infinite-scroll.
