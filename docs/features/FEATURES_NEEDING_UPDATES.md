# Features Needing Updates

Working features that require modernisation, hardening, performance work or maintenance. Nothing here is broken today — it is debt that will bite later.

### U-01 · Migration pipeline (P1)
26 SQL files are applied by hand in the Supabase SQL editor. There is no ledger, no drift detection and no rollback. This is the direct cause of BROKEN-01/02 and of the five unapplied migrations.
*Update:* adopt `supabase db push` (CLI already linked in `supabase/.temp`), record a migration ledger, and gate deploys on `npm run check:schema:live`.

### U-02 · Test coverage (P1)
4 suites / 25 tests, all in `src/lib`. `src/app` (100 screens), `src/components`, `src/hooks` and `src/theme` are at 0 %. No coverage threshold, no CI.
*Update:* add `test:coverage` + `coverageThreshold` (start at 25 % statements on `src/lib` + `src/hooks`), component tests for the flows fixed here, and a CI workflow running typecheck + lint + test + `check:schema`.

### U-03 · Dependency advisories (P2)
`npm audit` reports 6 high advisories. Runtime-reachable: `expo-router` → `query-string` → `decode-uri-component` (ReDoS on malformed deep links). Build-time only: `@expo/cli`, `node-forge` (the nested `zod@3` under `@expo/cli` is also flagged; the app's own `zod` is 4.6.7 and outside the vulnerable range).
*Update:* the expo-router fix requires Expo SDK 58 (major). Track it; do not render untrusted deep-link query strings in bulk in the meantime. Re-audit after every SDK bump.

### U-04 · Observability (P2)
`writeDiagnosticLog` writes to the device filesystem only. Production errors are invisible to the team, and `friendlyError` deliberately hides detail from users.
*Update:* add a remote sink (Sentry or a Supabase edge function) behind a sampling flag; strip `console.*` from release bundles.

### U-05 · Data-access layer (P2)
61 RPC call sites and 28 table reads are written inline in screens. Validation and error mapping are repeated, and testing a screen requires mocking Supabase globally.
*Update:* a thin `src/data/` module per domain (teams, matches, chat, leagues) returning typed results; screens call it. Do not change behaviour while extracting.

### U-06 · Duplicate discovery logic (P3)
`lib/nearby.ts` and `lib/realtime-service.ts` both call `search_challenges`/`search_spots` with overlapping mapping; `lib/auth.ts` and `lib/auth-session.tsx` overlap on session handling; `lib/navigation.ts` is superseded by `hooks/use-app-navigation.ts`.
*Update:* consolidate; keep one source of truth per domain.

### U-07 · Generated database types (P3)
Several screens hand-roll row types (`userprofilescreen`, `singleplayerprofilescreen`, `teamprofiledetailscreen`, `achievementsscreen`). That is how the field-name mismatches in BUG-09/11/12 survived.
*Update:* generate `src/types/database.ts` from the live schema and replace hand-rolled rows. This would have caught every one of those bugs at compile time.

### U-08 · console.* in release builds (P3)
14 call sites are not stripped in production. No PII is logged (verified), so this is bundle noise rather than a leak.
*Update:* `babel-plugin-transform-remove-console` in production, or route through the diagnostics module.

### U-09 · Onboarding speed (P3)
Three full-screen steps before the home feed, with a network call on two of them.
*Update:* merge sport + location into one scrollable step; make both skippable without losing the rest of the flow.

### U-10 · Accessibility (P2)
Inconsistent labels/roles on `TouchableOpacity`, uneven contrast in the dark theme, no dynamic-type verification. See N-14.
