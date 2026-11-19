# NSL Project Audit — 07 Bugs and Risks

Every item is evidence-based with `file:line`. Severity reflects user impact today. "Read-only remediation direction" describes the fix without applying it.

## CRITICAL

**C1. Hosted Supabase schema is behind local migrations — five features fail in production.**
Evidence: live probes 2026-11-15 (04 §10): `get_booked_slots`, `book_ground`, `get_match_lineup`, `get_match_time_proposals`, `list_team_invites`, `export_my_account_data` → PGRST202; `tournament_bracket_picks` table → PGRST205. Migrations 20261110000002/3, 20261114000001 (and presumably 20261115000001) not applied to the hosted project.
Impact: ground booking write always fails; bracket picks do not persist server-side; invite-code panel fails; match-detail lineup tab and time-proposal list fail; account export runs on the Edge Function's fallback path only.
Remediation direction: fix C2 first, then apply migrations 20261110000001→20261115000001 in order to the hosted project (`npm run db:push` or the `sync_schema_migrations.sql` manual path), then re-run the probe.

**C2. Two RPCs in migration 20261110000003 reference columns that do not exist.**
Evidence: `supabase/migrations/20261110000003_missing_features_rpcs.sql:165` — `p.avatar_url` in `get_match_lineup`; real column `profiles.avatar_path` (20260101000002_tables.sql:26). Lines 492/499 — `player_ratings.skill_rating/punctuality_rating/sportsmanship_rating` in `export_my_account_data`; real columns `skill/teamwork/punctuality/sportsmanship` (20260101000002_tables.sql:334-337).
Impact: the moment 20261110000003 is deployed, `get_match_lineup` (match-detail lineup tab) and `export_my_account_data` (data export) start raising SQL errors at runtime.
Remediation direction: correct the two functions in the migration file (or a new migration) before deploying C1.

**C3. Critical source files are untracked in git.**
Evidence: `git status --porcelain` (2026-11-15) — untracked: `src/lib/query-cache.ts`, `src/lib/query-cache.test.ts`, `src/lib/network-resilience-2g.test.ts`, `supabase/functions/send-push-notification/`, `supabase/migrations/20261114000001_restrict_ground_bookings_and_bracket_picks.sql`, `supabase/migrations/20261115000001_atomic_phone_otp_limits.sql`.
Impact: a fresh clone cannot build (query-cache is imported by `nearby.ts`, `findvenuescreen.tsx`, `findtournscreen.tsx`); the push Edge Function and two security migrations exist only on this machine.
Remediation direction: commit these files.

## HIGH

**H1. Migration ledger is stale.**
Evidence: `supabase/migration-ledger.json` and `supabase/sync_schema_migrations.sql` end at 20261110000003; the two newest migrations are absent from both.
Impact: anyone using the manual sync path will skip the two newest migrations, silently perpetuating C1.
Remediation direction: regenerate with `npm run db:ledger`.

**H2. Push notification delivery is not wired.**
Evidence: `src/lib/push-notifications.ts:122` `sendPushNotificationAsync` has zero callers (grep). `supabase/functions/send-push-notification/` exists (untracked) and is fully implemented (Expo Push, preference mirroring, batching); `private.notify` creates inbox rows but never calls the function.
Impact: users receive in-app notifications via Realtime only; no notification reaches a device when the app is closed. Token registration (device_tokens) is dead weight in practice.
Remediation direction: invoke the function from the notification-producing server path (e.g., a DB webhook on `notifications` insert or inside `private.notify` via pg_net/http extension), or accept in-app-only delivery and remove the client sender.

**H3. "Create Tournament" exposed to all users but admin-only server-side.**
Evidence: `(tabs)/explore.tsx` Create grid includes tournament; `createtournamentscreen.tsx:135` calls `admin_create_league`; :149-151 maps "forbidden" to an "ask an organizer" hint.
Impact: every non-admin who fills the 7-field form gets a failure at submit. UX-breaking, not a security hole (RPC is properly gated).
Remediation direction: gate the entry behind `usePlatformAdmin` (already available) or add a user-facing creation RPC.

**H4. WhatsApp OTP production-readiness depends on unverified server secrets; dev OTP leak path exists.**
Evidence: `supabase/functions/_shared/whatsapp.ts:72` `MOCK_WHATSAPP` dev path returns the OTP in the HTTP response; `src/lib/auth.ts:289` surfaces it in the UI; `.env` lacks `WHATSAPP_ACCESS_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`/`OTP_HASH_SECRET` (names compared only). `verify_jwt=false` for both OTP endpoints (config.toml) is intentional but makes the server-side rate limiting (`reserve_phone_otp`, `record_phone_otp_failure`) the only abuse control.
Impact: if deployed with `MOCK_WHATSAPP=true`, accounts can be created by anyone with a phone number without owning a SIM. With real secrets it works, but atomic hardening of the OTP counters (20261115000001) is not deployed.
Remediation direction: ensure `MOCK_WHATSAPP` is unset in the hosted function secrets; deploy 20261115000001; add an integration test for the mock path.

## MEDIUM

**M1. Bracket is a prediction UI, not a tournament engine.**
Evidence: `bracketscreen.tsx` computes the bracket client-side from `league_teams` + `teams` (:76) with BYE auto-advance; server stores picks only (`get/save_bracket_picks`). No server-side progression or result-seeded bracket.
Impact: expectations mismatch if marketed as live tournament tracking. Leaderboards (`player_leaderboard`, `team_leaderboard` RPCs) also have no consuming screen — only the orphaned `use-home-highlights.ts` ever called them.

**M2. Dead/orphaned modules create trap surfaces.**
Evidence: `src/lib/messaging.ts` (full chat service, 0 importers), `src/hooks/use-home-highlights.ts` (0 importers), `src/lib/signup-diagnostics.ts:6` (0 callers), `src/lib/rpc.ts` `createChallengeRpc`/`submitResultRpc` carry **stale parameter signatures** that would fail if used (screens correctly call `supabase.rpc` directly), unused UI exports (`MetricCard`/`StatInline`/`KeyValue`, `PageHead`/`ScreenHeader`/`ListRow`, `Hero`, `showToast`, `BarLine`), orphan screens (`setupprofilescreen`, `groundlocationsscreen`, `emptystatescreen`).
Remediation direction: single cleanup commit; delete rather than comment.

**M3. i18n infrastructure is dead weight with two rival mechanisms.**
Evidence: `LanguageProvider` mounted (`_layout.tsx:330`), 108 keys in `src/lib/i18n/strings.ts`, **0 of 106 screens** use `useLanguage()/t()`; 7 dictionary files empty (`chat.ts:3`, `directories.ts:3`, `leaderboard.ts:3`, `leagues.ts:3`, `matches.ts:3`, `moderation.ts:3`, `teams.ts:3`); appsettingsscreen has its own `tx()` (:159); `lib/errors.ts:8-28` has a third bilingual map.
Impact: maintenance burden and a false impression of Nepali support.
Remediation direction: adopt or remove; never ship a third mechanism.

**M4. Split user-feedback systems.**
Evidence: 188 `Alert.alert` calls across `src/app` vs 25 screens importing `useToast` (e.g., `creatematchscreen.tsx:85`).
Impact: inconsistent UX; some destructive confirmations are Alerts while successes are toasts.

**M5. Leftover debug logging fires on every real upload.**
Evidence: `src/lib/storage.ts:119-123` — `console.log('[storage] ... upload: ...')` with comment "The user asked for a size log before every upload".
Impact: log noise in production (though `_layout.tsx:28-33` neuters `console.log` in prod builds — verify it covers this path).

**M6. `storybookscreen` route remains registered in production bundles.**
Evidence: route registered `_layout.tsx:289` and `use-app-navigation.ts:88`; double-guarded (`appsettingsscreen.tsx:548` dev-only entry; screen returns "Not available" in prod :18-27; viewer lazy-imported).
Impact: low — deep-linkable route exists but renders a stub in prod; bundle cost mitigated by lazy import.

**M7. Env drift.**
Evidence: `.env` has 6 keys vs 14 in `.env.example`; 3 local keys undocumented (`GOOGLE_IOS_URL_SCHEME`, `WHATSAPP_WEB_JWT_SECRET`, `WHATSAPP_WEB_SESSION_TIMEOUT`); `EXPO_PUBLIC_SENTRY_DSN` absent so `reporting.ts` Sentry path is inactive.
Impact: onboarding a second machine/deploy silently misses features.

**M8. Repository hygiene.**
Evidence: `remote-introspection.json` (live DB dump) is git-tracked; `audit-report.html`/`report.txt`/`report2.txt` untracked at repo root; `.idea/` committed; two lockfiles (`bun.lock` + `package-lock.json`); `metadata.json:7` claims an unused "SERVER_SIDE_GEMINI_API" capability; `scripts/supabase-proxy.js:4-5` hardcodes the live project host.
Impact: low individually; collectively confusing.

## LOW

**L1. Cosmetic navigation quirks.** `userprofilescreen.tsx:389` "Bracket" menu item warns "Select a league first" but navigates anyway to an empty bracket; :395 "Verification status" shows "Verification is being updated" yet navigates. `livescorescreen.tsx:142` chains to the redundant `livescoreviewscreen` implementation.

**L2. Orphan screens still reachable by direct URL.** `setupprofilescreen`, `groundlocationsscreen`, `emptystatescreen` render real UI if deep-linked; none is gated as dev-only.

**L3. Export RPC fallback divergence.** `supabase/functions/export-account-data/index.ts` falls back to direct reads of profiles/player_sports when the RPC fails — the fallback omits ratings/messages/calendar data the RPC (once fixed) would include.

**L4. Legacy weak invitation-code policies.** Superseded by 20261025000002 hardening; noted for archaeology only.

## Risks explicitly checked and found SOUND

- **No client call to a nonexistent table/RPC** — `scripts/check-schema.mjs` static contract passes; all 27 client-used tables and ~90 client-called RPCs exist in migrations.
- **No leaked realtime channels** — 12/12 channels paired with `removeChannel`.
- **No service-role key in the app** — only publishable key; Edge Functions hold service role server-side.
- **Auth session persistence** — SecureStore with chunking + fallback; sign-out clears storage, caches, and push tokens.
- **Server-side validation everywhere** — SECURITY DEFINER RPCs with pinned search_path, stable PTxxx error codes, `is_clean_text` DB checks, rate-limit triggers; client zod is UX only.
- **Anti-enumeration** — `accept_team_invite` null-return; single generic invalid response in `send-invitation-code`.
- **Suspension enforcement** — RESTRICTIVE `active_accounts_only` on all public tables + `storage.objects`.
