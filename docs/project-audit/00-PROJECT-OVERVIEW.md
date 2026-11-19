# NSL Project Audit — 00 Project Overview

**Audit date:** 2026-11-15
**Audit type:** Read-only, evidence-based. No application source, UI, configuration, database, or dependencies were modified. Documentation was written only inside `docs/project-audit/`.
**Working tree at audit time:** many modified files present (pre-existing local work, left untouched). No secrets are quoted in any audit document; only variable names are referenced.

---

## 1. What this project is

Nepal Sport League (NSL) is a React Native app built with **Expo ~57 / Expo Router ~57 / React 19.2 / RN 0.86.3**, backed by **Supabase** (PostgreSQL 15 + Auth + Storage + Realtime + Edge Functions) with a documented SQL-first backend in `supabase/migrations/`. It supports email/password, Google, and WhatsApp-OTP authentication, team/match/challenge/league management, ground booking, chat, notifications, and a platform-admin console.

There is **no Redux/Zustand/TanStack Query** — state is local React state plus module-level TTL caches (`src/lib/query-cache.ts`, `(tabs)/home.tsx` `homeCache`) cleared on sign-out via `src/lib/session-caches.ts`, and Supabase Realtime channels drive cross-screen updates.

## 2. Method

1. Full directory enumeration and file-type counts.
2. Four parallel deep-read passes: (a) all 106 route files, (b) all 32 SQL migrations + 7 Edge Functions + client lib, (c) hooks/services/context wiring + 8 end-to-end feature traces, (d) dead-code/mock/stub scan.
3. Static verification: `npx tsc --noEmit` (clean), `npx jest` (19 suites / 95 tests, all passing), `scripts/check-schema.mjs` static mode (client↔migration contract).
4. **Live remote probe** (read-only GET requests against the hosted PostgREST with the publishable key from `.env`): table existence and read-only RPC existence — see `04-SUPABASE-BACKEND-INVENTORY.md` §10.

**Facts vs assumptions:** everything below marked with `file:line` is verified fact. Runtime behaviours that could not be exercised here (authed flows against the hosted project, real WhatsApp/Resend delivery, hosted Realtime/cron state) are marked **UNVERIFIED**.

## 3. Headline counts

| Item | Count | Evidence |
|---|---|---|
| Source files (src, .ts/.tsx) | 212 (74 ts + 138 tsx) | `find src -name '*.ts*'` |
| Expo Router route files | 106 (all `.tsx`), incl. 2 layouts, `index`, `+not-found` | `src/app/` |
| Bottom tabs | 5 (Home, Discover, Teams, Messages, Profile) | `src/app/(tabs)/_layout.tsx` |
| Shared components | 10 root + 18 UI + 1 storybook viewer | `src/components/` |
| Hooks | 9 (+4 test files) | `src/hooks/` |
| Lib modules | 33 (+15 test files) + 8 i18n dicts | `src/lib/` |
| SQL migrations | 32 | `supabase/migrations/` |
| Public tables (local migrations) | 38 (+4 `private.*` tables) | grep `create table public.*` |
| Public RPC functions (local) | 115 distinct names | grep `create or replace function public.*` |
| Tables deployed on hosted project | 36 (snapshot) — **newest 4–5 migrations NOT deployed** | `remote-introspection.json` + live probe 2026-11-15 |
| Storage buckets | 3: `avatars`, `team-logos`, `post-images` | migrations 20260101000008, 20261020000010 |
| Edge Functions | 7 (+ `_shared/whatsapp.ts`) | `supabase/functions/` |
| Realtime channels in app | 12, all with `removeChannel` cleanup | grep `.channel(` |
| Tables in realtime publication | 11 | migrations 20260101000008, 20261020000009/10, 20261025000002 |
| Test suites | 19 suites / 95 tests, **all passing**, node-only (0 component tests) | `npx jest` |
| TypeScript | `tsc --noEmit` clean | 2026-11-15 run |

## 4. Top findings (summary — details in 07-BUGS-AND-RISKS.md)

| # | Severity | Finding |
|---|---|---|
| 1 | **CRITICAL** | Hosted Supabase schema is **behind local migrations**: `get_booked_slots`, `book_ground`, `get_match_lineup`, `get_match_time_proposals`, `list_team_invites`, `export_my_account_data`, `get/save_bracket_picks` and table `tournament_bracket_picks` are **missing remotely** (live-probed PGRST202/PGRST205 on 2026-11-15). Ground booking, bracket picks, invite-code listing, and match lineup/time-proposal UI fail against the hosted project today. |
| 2 | **CRITICAL** | Two RPCs in `supabase/migrations/20261110000003_missing_features_rpcs.sql` reference **nonexistent columns**: `get_match_lineup` uses `p.avatar_url` (real column: `profiles.avatar_path`, 20260101000002:26) and `export_my_account_data` uses `player_ratings.skill_rating/punctuality_rating/sportsmanship_rating` (real columns: `skill`/`punctuality`/`sportsmanship`, 20260101000002:334-337). They will fail at runtime the moment migration 20261110000003 is deployed. |
| 3 | **CRITICAL (process)** | Core source files are **untracked in git**: `src/lib/query-cache.ts` (+2 test files), `supabase/functions/send-push-notification/`, and migrations `20261114000001`/`20261115000001`. Losing this machine loses the caching layer, the push function, and two security migrations. |
| 4 | HIGH | Migration ledger (`supabase/migration-ledger.json`, `supabase/sync_schema_migrations.sql`) ends at `20261110000003` — the two newest migrations are absent from both. |
| 5 | HIGH | **Push notification delivery is not wired**: `sendPushNotificationAsync` (`src/lib/push-notifications.ts:122`) has zero callers. Users get notifications only via the realtime in-app inbox; the `send-push-notification` Edge Function is never invoked by the app. |
| 6 | HIGH | `create_tournament` UI exposed to every user (`(tabs)/explore.tsx` Create grid) but the only creation path is admin-only RPC `admin_create_league` — normal users always get a "forbidden" error (`createtournamentscreen.tsx:149-151`). |
| 7 | MEDIUM | `welcome-email` Edge Function is never invoked anywhere in `src/`; pg_cron scheduling (`supabase/maintenance_cron.sql`) is a manual out-of-band step not present in any migration. |
| 8 | MEDIUM | Dead/orphaned code: `src/lib/messaging.ts`, `src/hooks/use-home-highlights.ts`, `src/lib/signup-diagnostics.ts`, stale `src/lib/rpc.ts` wrappers with wrong signatures (`createChallengeRpc`, `submitResultRpc`), unused UI exports, orphan screens (`setupprofilescreen`, `groundlocationsscreen`, `emptystatescreen`). |
| 9 | MEDIUM | i18n is dead weight: 108-key dictionary mounted in `_layout` but consumed by 0 of 106 screens; 7 dictionary files are empty; two rival bilingual mechanisms coexist (`appsettingsscreen` `tx()`, `lib/errors.ts` `SERVER_MESSAGES`). |
| 10 | MEDIUM | Env drift: `.env` lacks 11 keys declared in `.env.example` (incl. `WHATSAPP_*`, `RESEND_API_KEY`, `OTP_HASH_SECRET`, `MOCK_WHATSAPP`); WhatsApp OTP depends on `OTP_HASH_SECRET` being set in Edge Function secrets (function throws otherwise, `supabase/functions/_shared/whatsapp.ts`). |

## 5. Feature status rollup (25 features — full detail in 06-IMPLEMENTATION-STATUS.md)

| Status | Count | Items |
|---|---|---|
| COMPLETE | 14 | auth (email/Google/recovery), onboarding, profiles, teams, spots/recruitment, challenges, results & ratings, live scores, chat, social, settings incl. GDPR, admin console, calendar, search |
| PARTIALLY IMPLEMENTED | 5 | WhatsApp OTP (mock path, no post-auth redirect), tournaments (admin-only creation exposed to all; cosmetic format/cap), match details (lineup/time-proposal tabs broken on live), notifications (delivery not wired), localization (unused provider) |
| BROKEN (on hosted project) | 3 | ground booking write, bracket picks, team invite-code listing |
| UI ONLY | 2 | `emptystatescreen`, `storybookscreen` (dev) |
| NOT IMPLEMENTED | 1 | Nepali localization coverage (dictionary unused) |
| UNVERIFIED (runtime) | — | hosted Realtime delivery, pg_cron actually scheduled, WhatsApp/Resend delivery with real secrets, RLS runtime behaviour (local SQL test suite exists but was not executed here) |

## 6. Recommended safest implementation order

1. **Push/commit the untracked critical files** (query-cache, push function, 2 migrations) — zero risk, prevents data loss.
2. **Fix the two defective RPCs** (`get_match_lineup` → `p.avatar_path` + join position from `player_sports`; `export_my_account_data` → real `player_ratings` columns) **before** deploying migration 20261110000003.
3. **Regenerate the migration ledger** (`npm run db:ledger`) so ledger + sync script cover all 32 migrations.
4. **Apply the 4 pending migrations to the hosted project** (20261110000001→20261115000001 in order) after step 2 — this un-breaks ground booking, brackets, invite listing, and lineup/time proposals.
5. Wire push delivery: call the `send-push-notification` Edge Function from the notification-producing server paths (`private.notify`) rather than client-side, or add a server-side dispatcher.
6. Gate or remove the "Create Tournament" entry for non-admins; wire `welcome-email` or delete it; schedule `run_maintenance` via pg_cron on the hosted project.
7. Delete dead code (`lib/messaging.ts`, `use-home-highlights.ts`, `signup-diagnostics.ts`, stale `rpc.ts` wrappers, orphan screens) in one dedicated cleanup commit.
8. Decide i18n fate (either adopt the provider across screens or remove it), then add component/screen tests (currently zero).

Each step is independent of the next; steps 2–4 are the only ones requiring database changes and are safe because the defective RPCs are fixed first.

## 7. Report index

| File | Contents |
|---|---|
| `01-PROJECT-STRUCTURE.md` | Full tree, file counts, root artifacts, git hygiene |
| `02-SCREEN-INVENTORY.md` | All 106 route files with purpose/backend/status |
| `03-MODULE-INVENTORY.md` | 14 functional modules and their files |
| `04-SUPABASE-BACKEND-INVENTORY.md` | Tables, RLS, RPCs, triggers, storage, realtime, Edge Functions, hosted-vs-local drift |
| `05-FEATURE-TO-BACKEND-MAPPING.md` | Per-feature execution chains |
| `06-IMPLEMENTATION-STATUS.md` | Status classification of every screen/feature |
| `07-BUGS-AND-RISKS.md` | 24 findings with severity and evidence |
| `08-DEPENDENCY-MAPPING.md` | npm + internal + external-service dependency graph |
| `09-TESTING-PLAN.md` | Current coverage and concrete test plan |
