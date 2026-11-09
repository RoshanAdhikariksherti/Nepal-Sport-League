# FEATURE_IMPLEMENTATION_TRACKER.md — Nepal Sport League

Last updated: 2026-11-03

Feature inventory from the Phase 0 audit (2026-11-01), re-verified against the current tree.
The app has 83 screens across ~100 routes; the table below groups them by feature area rather
than listing every screen. A feature is marked complete only when UI → business logic → data
service all work.

| Feature | Current Status | Problems | Required Work | Final Status |
|---|---|---|---|---|
| App startup / onboarding | FULLY IMPLEMENTED | None | — | DONE |
| Auth: signup, login, logout, verify-email | FULLY IMPLEMENTED | None | — | DONE |
| Auth: forgot/reset password | FULLY IMPLEMENTED | None | — | DONE |
| Auth: WhatsApp OTP verify | FULLY IMPLEMENTED | Delivery depends on live Cloud API secrets (F-07) | Dashboard verification (user) | DONE (code) / VERIFY (ops) |
| Invitation codes | IMPLEMENTED WITH BUGS (live) | Hardened `send-invitation-code` exists locally but uncommitted/undeployed (F-03) | Commit + `supabase functions deploy send-invitation-code` | PENDING COMMIT+DEPLOY |
| Profile view/edit | FULLY IMPLEMENTED | None | — | DONE |
| Teams: create/manage/roster/join requests | FULLY IMPLEMENTED | None | — | DONE |
| Matches: create, details, results, ratings | FULLY IMPLEMENTED | None | — | DONE |
| Challenges: new, open, details | FULLY IMPLEMENTED | None | — | DONE |
| Live map challenges | FULLY IMPLEMENTED | Phase 0 flagged interval leak — re-inspected, cleanup is correct | — | DONE |
| Tournaments: create, brackets, dashboards, fixtures | FULLY IMPLEMENTED | None | — | DONE |
| Leagues: tables, standings | FULLY IMPLEMENTED | None | — | DONE |
| Grounds: booking, availability, locations | FULLY IMPLEMENTED | Android maps degrade without real GOOGLE_MAPS_API_KEY (F-04) | User supplies real key | DONE (code) / BLOCKED (key) |
| Chat (match/team/direct) | FULLY IMPLEMENTED | None | — | DONE |
| Notifications | FULLY IMPLEMENTED | None | — | DONE |
| Search / filters / pagination | FULLY IMPLEMENTED | Perf refactor (pagination hooks, session caches) present but uncommitted (F-03) | Commit | PENDING COMMIT |
| Admin dashboard | FULLY IMPLEMENTED | Uses platform-admin probe migration (uncommitted, F-03) | Commit + run migration | PENDING COMMIT+MIGRATION |
| Settings / blocked users / report content | FULLY IMPLEMENTED | None | — | DONE |
| Offline gate / error-empty-loading states | FULLY IMPLEMENTED | None | — | DONE |
| Ads (AdMob) | NOT IMPLEMENTED (intentionally) | Package caused iOS launch-crash risk with no ad code (F-02) | Removed 2026-11-03 | REMOVED |
| Crash reporting (Sentry) | NOT IMPLEMENTED | F-08 | Decide on Sentry account + DSN; install @sentry/react-native | OPEN |
| On-device smoke test of all 83 screens | NOT DONE | F-09 | Run on emulator/device | OPEN (user) |

## Uncommitted work riding with F-03 (verified in working tree, 2026-11-03)

- 109 modified files, ~2,155 insertions: security hardening (send-invitation-code, verify_jwt),
  performance refactor (use-paginated-list, list-perf, session-caches, debounce, performance-indexes
  migration), platform-admin probe, new tests (7 suites / 37 tests pass).
- Untracked new files: `scripts/check-schema.mjs`, `src/app/+not-found.tsx`, pagination/session-cache/
  debounce/team-roles libs + tests, two new migrations, `docs/features/`.

Rule applied: no feature was marked complete because its screen exists; each row reflects code
inspection through the data layer.
