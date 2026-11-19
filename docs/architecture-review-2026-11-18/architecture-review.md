# Nepal Sport League - architecture review (2026-11-18)

Scope: whole repo (src/ Expo client, supabase/ migrations + Edge Functions + tests, scripts/, .github/).
Method: static read of source, migrations and config; `npx tsc --noEmit` clean; full `jest` run; `npm run check:schema` static OK. No network calls against the hosted project; no source or migration edits.
Verdict: the design is sound for a two-person product, but launch is blocked on one red test file, one drift between local migrations and the hosted database, and one broken notification chain the docs already describe as working.

## Summary

| ID | Finding | Severity | Confidence |
|---|---|---|---|
| A1 | Test suite red: 4 failures in diagnostics.test.ts; causes are real defects in diagnostics.ts and reporting.ts | Blocker | High |
| A2 | 8 migrations, 1 Edge Function and 9 src paths untracked in Git | Blocker | High |
| A3 | Hosted DB lags local migrations; features since 2026-11-10 404 (PGRST202/205) at runtime | Blocker | High (prior live probe) |
| A4 | Two RPCs select missing columns (avatar_url, skill_rating) | High | High |
| A5 | Push has no invocation path from notifications to send-push-notification | High | High |
| A6 | Navigation has three hand-maintained sources of truth (~106 files, layout names, ~95-route table) | High | High |
| A7 | Session state derived in 5 places; redirect ladders differ; no coverage | Medium | High |
| A8 | Realtime debounce per hook instance; every event refetches whole list | Medium | High |
| A9 | i18n machinery real but dictionaries stubs; README claims bilingual UI | Medium | High |
| A10 | Map/venue UI duplicated across 3 screens | Low | Medium |

## A1 - Test suite is red (blocker)

`npm test` (21 suites, 325 tests) currently reports 1 failed suite, 4 failed tests, 321 passed.

Causes:

1. `diagnostic sanitizers > sanitizes non-enumerable Error message and stack`
   `src/lib/diagnostics.ts:24-42`: `sanitizeDiagnosticText` applies a bare 6-digit rule and an 8+-digit phone rule to every string, regardless of context. The fixture UUID `12345678-1234-4123-8123-123456789012` is rewritten to `[redacted]-1234-4123-8123-[phone]` (observed in the failure output). The unit test at `diagnostics.test.ts:144` cannot pass, and no legal user id survives this sanitizer - every log line that should say which user failed loses the id.

2. `reporting boundaries > does not retain a non-UUID user ID` (email, 10-digit phone, handle)
   `src/lib/reporting.ts:29-33`: `diagnosticUser` returns `{ id }` for any trimmed non-empty string, so `player@example.com`, `9801234567` and `user-123` are accepted as identity.
   `src/lib/reporting.ts:226`: the Sentry envelope sets `user: context?.user ?? undefined` from the caller context, so the id reaches the remote body.
   The test (`diagnostics.test.ts:264-274`) asserts `payload.user` is undefined and the local log records `'anonymous'` (`reporting.ts:124`, `safeContext.user?.id ?? 'anonymous'`). The expectation is correct; the guard is missing.

3. Same file, the sanitized-stack assertion. `src/lib/reporting.ts:41` copies `fields.stack` from `sanitizeDiagnosticValue(error)` without re-scrubbing sensitive key=value pairs. `sanitizeDiagnosticText` only knows value shapes (JWT, `Bearer ...`, 64-hex, emails, digit runs), not `key=value`, and `temporaryCredential` is an 18-char mixed token with no digits, so nothing matches. This is a real redaction hole, not only an assertion mismatch: any `x-otp-proxy-secret=...` or `temp_password=...` value that is not a JWT/hex/email/digit run lands in the local log file and the Sentry payload.

Fix (small, contained):
- `diagnosticUser`: keep only when the id matches UUID_PATTERN (already exported in diagnostics.ts).
- `reporting.ts:226`: `user: safeContext.user ?? undefined`.
- `reporting.ts:38-41`: scrub message and stack with the sensitive-key regex from `diagnostics.ts:31-37` before building the Error.
- `sanitizeDiagnosticText`: move the 6-digit and 8+-digit rules into `sensitiveField` so they apply only to sensitive keys.

Redaction semantics change, so add a table test: uuid, email, 6-digit OTP, 10-digit phone, SHA-256 hex, JWT, Bearer, `flag=1`, `retry=2`, `temp_password=...`, `code=PGRST116`. Only the sensitive rows should be rewritten.

## A2 - Untracked work (blocker)

`git status --porcelain -uall src supabase`:

- migrations (8): 20261114000001_restrict_ground_bookings_and_bracket_picks, 20261115000001_atomic_phone_otp_limits, 20261116000001_team_admin_match_visibility, 20261116000002_redeem_invitation_codes_on_signup, 20261116000003_grant_invitation_code_insert, 20261116000004_consume_phone_otp_atomically, 20261116000005_harden_whatsapp_otp_delivery, 20261116000006_whatsapp_auth_hardening
- Edge Function: supabase/functions/send-push-notification/
- src: src/components/teams/, src/lib/diagnostics.test.ts, nepal-geo.ts, network-resilience-2g.test.ts, phone.ts, query-cache.ts, query-cache.test.ts, secureStorage.test.ts, whatsapp-auth-client.ts
- debris: supabase/tests/__pycache__/

This is the WhatsApp OTP hardening, invite-code redemption, team-admin visibility, push function and the failing tests themselves. A `git clean -fd` or a fresh clone loses all of it. Stage everything; add `__pycache__/` to .gitignore.

## A3 - Hosted schema drift (blocker)

Local supabase/migrations is 32 files. The prior live probe (docs/project-audit/04, section 10) reports RPCs failing with PostgREST PGRST202 (function not found) and PGRST205 (table not found). TypeScript cannot catch this: the client has no generated Database type, so tsc is green while the app 404s at runtime.

Concrete effect: book_ground and get_bracket_picks are defined locally in the November batches, but the probe still lacked them - ground booking and bracket picks fail on hosted with the screen's generic error.

The repo already has the gate: `npm run check:schema -- --live` and `npm run db:ledger`. Neither runs in CI. Put the static check in CI and the live check in the release job (it needs hosted credentials).

## A4 - RPCs that will fail on first execution (high)

| RPC | Missing reference | Real schema |
|---|---|---|
| get_match_lineup (20261110000003_missing_features_rpcs.sql:160-175) | profiles.avatar_url | profiles.avatar_path |
| export_my_account_data (same file:500-509) | player_ratings.skill_rating, punctuality_rating, sportsmanship_rating | player_ratings.skill, teamwork, punctuality, sportsmanship |

Both are reachable from normal UI: match details calls get_match_lineup; Settings calls export_my_account_data for "download my data". The export failure lands after the user's confirmation - the worst place for a SQL error.

## A5 - Push is built but unreachable (high)

private.notify(...) inserts into notifications and returns. supabase/functions/send-push-notification/ exists (untracked) and config.toml records it, but nothing references it: no trigger in any migration, no database webhook, no pg_net / net.http_post call, no cron entry (grep over supabase/ for send-push-notification, http_post, supabase_functions, cron.schedule). The notification row is written and the OS-level push never fires.

Two further gaps even if it were called: no push-token table exists in the migrations, so the function has nobody to address; and verify_jwt = true in config.toml would reject a trigger-fired request that carries no user JWT.

README and CHANGELOG describe push as live. Either wire it (device token table -> trigger/queue on notifications insert -> function invoked with a trigger secret and verify_jwt = false withheld for that path) or remove the claim from docs and UI copy.

## A6 - Navigation drift (high)

Three hand-maintained route lists:
- route files: ~106 under src/app/
- declared screens: the explicit Stack.Screen set in src/app/_layout.tsx
- navigation table: the ~95-name literal in src/hooks/use-app-navigation.ts

Plus deep-link route strings in the root layout and notification payloads as a fourth input. No test or lint compares any of them. Failure is quiet: a screen file exists but is never declared (unreachable by name), or the nav table pushes a name the layout does not declare. This matters more than usual because there is no catch-all route.

Cheap fix: one jest test that walks src/app/**/*.tsx, normalises paths to route names, and diffs the three sets; report as a failure with the list. Roughly 30 lines, no runtime, catches the next class of typo at PR time.

## A7 - Five concurrent session derivations (medium)

1. AuthSessionProvider: context bootstrap, version counter preferring auth events over getSession(), push registration on SIGNED_IN/TOKEN_REFRESHED.
2. Root layout: entry redirect for authenticated users on auth routes with a 100 ms timer, and the sign-out retry ladder at 0/200/500/1200 ms.
3. use-post-auth-redirect: its own retry ladder with different delays.
4. 56 direct supabase.auth.getSession()/getUser() call-sites across 44 files.
5. signOutAndRedirect() in lib/auth.ts: exported API used directly by appsettingsscreen and also wrapped by the useAuth hook.

Each one decides independently how long to wait and what counts as signed out, so regressions you will care about on 2G - redirect flicker on cold start, bouncing back to login mid-session, replacing to home before the local scope sign-out finishes - are not observable in the suite because no screen or ladder is tested. Do not collapse in one refactor; add useSession() (single reader) and redirectIfSignedOut(path) (single ladder), migrate one screen per PR, delete a ladder when its last consumer moves, and test the ladder once.

## A8 - Realtime refetch cost (medium)

Twelve channels, each handler building its own debounce(600-900 ms) inside the hook and calling the full-list refresh RPC. Two screens watching the same channel produce two debouncers and two full list RPCs per burst; a live match screen plus home plus a chat all watch score data.

Data-side fix first: keyset pagination + cursor on the list RPCs, so a refresh pulls only post-cursor rows. use-paginated-list.ts exists but only 5 screens use it. Then hoist the debouncer libraries to a module-level registry keyed by channel so subscribers share one call. Neither needs schema changes.

## A9 - i18n is inert (medium)

lib/i18n.tsx implements dictionary assembly, provider and tx(). strings.ts is the only populated dictionary; the per-domain modules (chat, directories, leaderboard, leagues, matches, moderation, teams) are 80-100 byte stubs. Outside i18n.tsx, errors.ts is the only importer; screens hold English literals. README claims a bilingual UI. Correct the README now; if Nepali-first is a real product goal, move screen copy to the dictionary domain by domain as a tracked backlog.

## A10 - Map/venue surface overlap (low)

Find match, venues and the ground picker each carry their own map wrapper, coordinate formatters and a no-key/denied-permission empty state - near-identical across 15 files, differing mostly in copy. app.config.js already skips the Maps plugin unless GOOGLE_MAPS_API_KEY looks like `AIza...` and is long enough, so the failure mode is handled but the fallback UI is implemented three times. Extract <MapPicker/> and the formatters; give no-key mode a single defined empty state. Not launch-blocking: it is the codebase's main duplication and the usual source of "fixed the key in one screen" bugs.

## What is genuinely good

- RLS is enabled on the public surface with per-table policies; SECURITY DEFINER RPCs pin search_path‍, revoke from public and grant to a specific role. The 4 anon list RPCs are deliberate and read-only.
- Missing or placeholder Supabase config disables auth actions and logs a diagnostic instead of crashing boot.
- Storage path ownership is enforced in SQL (bucket/<auth.uid()>/...), buckets are private, per-bucket size caps are set; the client never trusts a filename.
- The fetch wrapper (timeout, exponential backoff with jitter capped, abort passthrough, in-flight dedupe, CSRF headers on mutations) is deliberate and tuned for 2G.
- No service-role key ships to the client; the comment in src/lib/supabase.ts explains why and where privileged work belongs. That is the most important rule in a Supabase-only stack, kept in writing.

## Recommended order of operations

1. A1 red to green: UUID-only diagnosticUser, sensitive-key scrub of message and stack, digit rules moved to the sensitive branch, redaction table test. This unblocks `npm test`, which gates everything else.
2. A2 stage the 8 migrations, send-push-notification/, the 9 src paths; ignore __pycache__/.
3. A4 correct the two RPC bodies, then A3 push migrations to hosted and re-run `check:schema -- --live` until clean; wire the static check into CI.
4. A6 add the navigation cross-check test.
5. A5 wire push end to end, or remove the claims from README/CHANGELOG/UI copy.
6. A7 migrate one screen at a time to useSession() and a single redirect ladder; test the ladder once it is single.
7. A9 correct the README's bilingual claim now; schedule the copy sweep if Nepali-first is a goal.
8. A10 extract <MapPicker/> when the next map feature lands.

Items 1-4 gate launch. 5 is a promise to users. 6-8 bear the maintenance debt that will decide how fast the next feature ships.

## Caveats

- A3's hosted evidence is the prior live probe recorded in docs/project-audit/04, not a run in this environment (no hosted credentials). A4 and A5 are local-schema and repo evidence and independent of hosted state.
- Graphviz `dot` is not installed here, so `.dot` files are canonical sources of access, not rendered images. Render with `dot -Tsvg file.dot -o file.svg`.
- Nothing under src/ or supabase/ was modified. The only additions are files in docs/architecture-review-2026-11-18/.
