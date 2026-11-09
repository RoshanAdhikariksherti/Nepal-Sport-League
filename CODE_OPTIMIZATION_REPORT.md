# CODE_OPTIMIZATION_REPORT.md — Nepal Sport League

Last updated: 2026-11-03

## Optimizations already in the working tree (from the prior session, uncommitted — F-03)

These were verified present and passing on 2026-11-03; they must be committed to take effect in the repo:

| Optimization | Files | Technique |
|---|---|---|
| Paginated list loading | `src/hooks/use-paginated-list.ts` (new), findplayerscreen.tsx (−107 lines of ad-hoc logic), chatslistscreen.tsx, appnotificationscreen.tsx, admindashboardscreen.tsx | Shared hook replaces per-screen fetch-all patterns → bounded payloads, fewer duplicate queries |
| Session-scoped caches | `src/lib/session-caches.ts` (new) + tests | Avoids refetching stable reference data within a session |
| Debounced search | `src/lib/debounce.ts` (new) + tests | Fewer Supabase queries per keystroke in search screens |
| List perf helpers | `src/lib/list-perf.ts` (new) | FlatList tuning helpers (keyExtractor/windowing) |
| Team-role logic dedup | `src/lib/team-roles.test.ts` (new) | Extracted + tested logic previously duplicated across team screens |
| DB indexes | `supabase/migrations/20261101000002_performance_indexes.sql` (new) | Indexes supporting the hot list queries |
| Home screen render cost | `src/app/(tabs)/home.tsx` (138-line diff) | Reduced re-render work |

## Optimizations applied in this pass

- **Dependency pruning (F-02):** removed `react-native-google-mobile-ads` — a native module that
  forced custom dev builds, added startup/launch risk, and served no code path. Bundle and install
  size reduced; Expo Go compatibility restored for that surface.

## Verified non-issues (no change needed)

- **Interval leaks (F-10):** both `setInterval` sites clear their timers correctly (see
  BUG_FIX_REPORT.md BF-04).
- **Excessive re-render patterns:** React Compiler is available (experiments flag, currently off);
  the codebase uses `useCallback`/`useFocusEffect` correctly at the flagged sites.
- **`console.log` at src/lib/storage.ts:112:** intentional upload-size logging (user-requested).

## Measurements

Jest suite runtime: 1.5s for 37 tests. No before/after runtime numbers are available for the
working-tree optimizations (they predate this session); measurement requires an on-device run
(F-09 blocker).

## Duplicate / dead code sweep (2026-11-03)

- No orphan screens; no dead assets (Phase 0 verified, re-checked this pass via gates).
- Duplicate `walk` icon usage ×17 (F-13) — cosmetic, deferred.
- `dist/` is gitignored build output, not tracked bloat (F-14 closed as non-issue).
