# UI Upgrade — PROGRESS (orchestrator running log; updated after every merge)

> ⚠️ Tree is edited by concurrent sessions. Re-verify disk state before each edit. Baselines below are point-in-time.

## Phase 0 — Baseline audit — ✅ COMPLETE (approved)
5 read-only auditors → `audit/*.md`, merged into `00_BASELINE.md`. Totals: **0 P0 · 12 P1 · ~43 P2 · 4 P3**. No source changed.

## Phase 1 — Foundation — ✅ COMPLETE (contract LOCKED, orchestrator re-verified)
> **Orchestrator re-check (2026-12-22, this turn):** Phase 1 was found **already executed on disk** by a concurrent session against the drafted contract. Foundation agents were **NOT re-dispatched** (would clobber verified work). Independently confirmed: all deliverable files exist (`design-system/index.ts`, `ui/IconButton.tsx`, `ui/StatusPill.tsx`, `ui/VirtualizedList.tsx`+`MemoListRow`, `hooks/use-realtime-channel.ts`, `hooks/use-network-status.ts`, `lib/{realtime-manager,prefetch,optimistic}.ts`, `control` token in `colors.ts`), barrels wired, and gate re-run: **tsc 0 · jest 503/45 suites pass**. `CONTRACTS.md` flipped DRAFT→**LOCKED** with §9 resolutions recorded (§10).
Inputs found on disk: `CONTRACTS.md`, `BUDGETS.md`. Resolved §9/§10 open decisions on the docs' **recommended defaults**. Ran the 4 foundation agents **sequentially in merge order** (not parallel worktrees) — the tree is dirty from concurrent sessions and later agents build on earlier real output; ran tsc+eslint+jest + Reviewer-Foundation after EACH. Each agent stayed inside its ownership.

| Agent | Owned paths | Delivered (all additive) | Gate after merge | Reviewer |
|---|---|---|---|---|
| DesignSystem | `src/theme/colors.ts`, `src/components/ui/**`, new `src/design-system/index.ts` | `control` token, `radii.sm2/md2`, `fontSize.note`, `IconButton`, `StatusPill`, a11y deltas (Button/Chip/Select/Card/Avatar), facade | tsc 0 · eslint 0 · jest 475 | ✅ PASS |
| DataLayer | `src/lib/{query-cache,queries,session-caches}.ts`, new `use-network-status.ts`/`prefetch.ts`/`optimistic.ts` | `useNetworkStatus`, prefetch, `optimisticCall`, opt-in cache persistence (OFF), `rpcCacheKey` | tsc 0 · eslint 0 · jest 486 | ✅ PASS |
| ListsImages | `src/lib/list-perf.ts`, new `VirtualizedList.tsx`, barrel | `VirtualizedList`+`MemoListRow`, `getItemLayout`, `buildKeyExtractor` | tsc 0 · eslint 0 · jest 492 | ✅ PASS |
| Realtime | new `realtime-manager.ts`/`use-realtime-channel.ts` | refcounted shared-channel manager + focus-gated `useRealtimeChannel` (guaranteed cleanup) | tsc 0 · eslint 0 · jest 503 | ✅ PASS |

**Final Phase-1 gate (repo-wide):** `npx tsc --noEmit` = 0 · `npx eslint .` = 0 errors / 67 warnings · `npx jest --runInBand` = **503 pass / 45 suites**. Baseline was 475/39 → **+28 tests, 0 regressions.**

### Decisions locked (recommended defaults)
- Kit stays at `src/components/ui` + thin `src/design-system` facade (no 90-file move).
- Off-scale: **added tokens** (`fontSize.note`, `radii.sm2/md2`) rather than codemod 900+ sites.
- Cache: **keep+extend `query-cache`** (no TanStack). **No new dependencies.**
- Lists: **tuned FlatList wrapper** (no FlashList).
- `realtime-service.ts` left intact; squads adopt `useRealtimeChannel` in Phase 3.

### Orchestrator-pending (NOT done — risky / need explicit go-ahead)
- **`getThumbUrl`** shared change (`storage.ts`) — raised by ListsImages, OPEN, non-blocking. `storage.ts` is concurrently edited → apply carefully before Phase 3 image work.
- **Native `asyncRoutes`** — kept OFF (needs device smoke test).
- **Dep prune** (`ts-jest`/`expo-symbols`/`expo-system-ui`; verify `expo-font`/`@expo/ngrok`) — not done.
- **`reactCompiler`** — left OFF.
- **navigationHistory** (37 raw pushes) — treated best-effort → Phase 3 cleanup, not a hard gate.

## Phase 3 — Screen squads — ROUND 1 IN PROGRESS
`SCREEN_INVENTORY.md` reconciled (contiguous SCR-001…098, one squad each, sums 98 ✓). Mode: **sequential in-tree, squad-by-squad** (concurrent sessions actively editing; parallel agents only within disjoint file sets). Dirty-file rule: files held by other sessions are DEFERRED.

### Round 1 status
| Squad | Screens | Reviewers | Gate | Status |
|---|---|---|---|---|
| Squad-Auth | 17 migrated (2 compliant redirects skipped) | Contract FAIL→fixed · Perf PASS · UX FAIL→fixed · QA PASS | tsc 0 · eslint 0/65 · jest 503/45 | ✅ CLOSED — `squads/AUTH.md` |
| Squad-Core | 9 | — | — | queued |
| Squad-Teams | 15 | — | — | queued |
| Squad-Matches | 16 | — | — | queued |
| Squad-Players | 11 | — | — | queued |

Auth extras: reviewer findings PERF-01…07 / UX-01…12 / QA-01…05 implemented via a 4-agent parallel swarm (disjoint files); foundation deltas (PageHead/Form/Chip) logged APPLIED in `SHARED_CHANGE_REQUESTS.md`. Open: QA-06 needs `@testing-library/react-native` (new dep — user go-ahead required); PERF-07 deferred (needs cache+invalidate follow-up); device-smoke evidence MISSING for 17 auth screens.

Concurrency watch: an external session is doing Alert→ConfirmDialog removal repo-wide; it transiently broke calendarscreen → teaminvitescreen → mymatcheslistscreen → lineup/postopenspots (all self-healed by our final gate). Re-run repo tsc before trusting any squad gate.

## Phase 4 / 5 — NOT STARTED
- Phase 4 = bundle/startup items (native `asyncRoutes` trial, dep prune, `reactCompiler`) — all need explicit go-ahead + device tests.
- Phase 5 = final sweep: deferred/dirty files re-pass (Teams/Matches files were externally held), regression pass, evidence pack.

## Backups
`%TEMP%\nsl_backup_2026-12-22` — 34 foundation files snapshot (pre-Phase-1). Repo is git-tracked at HEAD `69e1589`.
