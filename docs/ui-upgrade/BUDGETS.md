# UI Upgrade — PERFORMANCE BUDGETS (Phase 0.5 draft — for approval)

The "main plan" budgets were not in the orchestrator context, so this is a **proposed** table derived from the Phase-0 baseline. Reviewer-Perf/Reviewer-QA gate squads against these. **All runtime numbers are UNMEASURED** (no device/emulator in this environment) — treat as targets to validate on a device, not achieved values.

Legend: **B** = budget (target), **Baseline** = current measured-from-code value, **✓/✗/~** = pass / over / partial.

## 1. Startup / cold boot
| Metric | Budget | Baseline (code-derived) | Status |
|---|---|---|---|
| Fixed artificial boot delay | 0 ms | ~900 ms splash timeout (`splashscreen.tsx:185`) | ✗ |
| Loading stages before first route | 1 | 2 (native splash → JS spinner → splash route) | ✗ |
| Root-layout eager top-level imports | ≤ 12 | 22 (`_layout.tsx:1-23`) | ✗ |
| Cold start (device) | not measured | — | TBD |
| Native async/lazy routes | enabled | web-only (`app.json:66-69`) | ✗ |
| Bundled splash asset | ≤ 200 KB | 1.27 MB (`assets/images/splash.png`) | ✗ |

## 2. Network per screen-on-open (round-trips, excl. non-network `getImageUrl`)
| Screen | Budget | Baseline | Status |
|---|---|---|---|
| Hot tab (home/explore) | ≤ 6, all parallel | home 7 (6∥ + 1 chained) | ~ |
| List/directory | ≤ 3 | teamdirectory 1, playersdirectory 1 | ✓ |
| Detail (match/team/tournament) | ≤ 6 parallel | matchdetails 6∥ + 1 chained | ~ |
| Chats list | ≤ 2 parallel | 3-4 sequential (waterfall D-01) | ✗ |
| Leaderboard | ≤ 4 | 4∥ but **uncached** (D-10) | ~ |
| Any screen | 0 sequential-dependent fetches that could parallelize | D-01, D-02, D-03, D-04 present | ✗ |

## 3. Caching / dedup adoption
| Metric | Budget | Baseline | Status |
|---|---|---|---|
| Hot repeated reads through `cachedRpc`/`useQuery` | 100% | ~15 of many screens (D-10) | ✗ |
| Duplicate cache/dedup layers | 1 | 2 (`query-cache` + `homeCache`) | ✗ |
| Requests on realtime event | 1 debounced refetch | met (`realtime-service.ts` 900ms) | ✓ |
| Default TTL | 30–60 s (per-data) | 45 s | ✓ |

## 4. Lists / rendering
| Metric | Budget | Baseline | Status |
|---|---|---|---|
| Growable list (>~50) virtualized (FlatList/wrapper) | 100% | 9 ScrollView+map sites | ✗ |
| `keyExtractor` present on FlatList | 100% | 40/40 | ✓ |
| Stable keys (no `-${index}` on data lists) | 100% | 5 violations (L-02..05) | ✗ |
| `renderItem` from `useCallback` | 100% | ~4 of 32+ files | ✗ |
| Row components memoized | all long lists | 1 memoized row repo-wide (L-11) | ✗ |
| `listPerfProps` spread on FlatList | 100% | 28/40 | ~ |
| FlashList adoption | decision | 0 | TBD |

## 5. Style / design-system adoption
| Metric | Budget | Baseline | Status |
|---|---|---|---|
| Raw hex in `src/app` (excl. brand constants) | 0 | 55 matches / 15 files | ✗ |
| Raw `rgba(`/`rgb(` (use `scrim`/semantic) | 0 | 39 | ✗ |
| `width:160` literals (use `control.selectRowWidth`) | 0 | 33 / 28 files | ✗ |
| Off-scale `fontSize`/`borderRadius`/`padding` | token ramp only | 968 / 400 / 1084 numeric | ✗ |
| Inline `style={{}}` in list item bodies | 0 (hoisted) | part of 428 | ✗ |
| Local pill/chip/card clones (use primitives) | 0 | 36 keys / 94 StyleSheet files | ✗ |

## 6. Accessibility
| Metric | Budget | Baseline | Status |
|---|---|---|---|
| Touch targets (interactive) | ≥ 44×44 | 16 named buttons 32–38px; `Button sm/iconOnly`, `Chip` under 44 | ✗ |
| Icon-only buttons with `accessibilityLabel` | 100% | many missing (S-4; exact total UNVERIFIED) | ✗ |
| Screens with `accessibilityRole` present | 100% | 72/101 (29 have none) | ✗ |
| `allowFontScaling={false}` | 0 | 0 | ✓ |
| `numberOfLines={1}` on translatable text without full-value label | 0 | 106 | ✗ |

## 7. Lifecycle / memory
| Metric | Budget | Baseline | Status |
|---|---|---|---|
| Realtime channels created:cleaned | 1:1 | 20:20 | ✓ |
| Intervals created:cleared | 1:1 | 4:4 | ✓ |
| AppState/Linking/Network listeners added:removed | 1:1 | 4:4 / 2:2 / 1:1 | ✓ |
| `onAuthStateChange`:unsubscribed | 1:1 | 3:3 | ✓ |
| Post-await setState guarded (`active`/`cancelled`) | 100% | all audited guarded | ✓ |
| Data subscriptions focus-gated | 100% | 1 mount-gated clock (fixed last turn) + 1 intentional global badge | ✓ |
| Raw network `<Image>` (unsized) | 0 | 0 (1 local sized) | ✓ |
| Memory after 20 back-and-forth navigations | not measured | — | TBD |

## 8. Quality gates (every merge + every squad round)
| Gate | Budget | Baseline |
|---|---|---|
| `npx tsc --noEmit` | 0 errors | 0 ✓ (external churn may break — re-verify per merge) |
| `npx eslint <touched>` | 0 errors | 0 ✓ (pre-existing `exhaustive-deps` warnings tolerated, not added) |
| `npx jest` | all pass | 455–461 / 37 suites ✓ |
| `node scripts/check-schema.mjs` | OK | 118 RPC / 33 tables ✓ |
| Route parity (`_layout` Stack.Screen ↔ filesystem) | 100% | UNVERIFIED (Nav open question) |

## 9. What "done" means numerically (exit criteria for Phase 3–5)
- §1 artificial boot delay → 0; loading stages → 1; bundled splash ≤ 200 KB.
- §2 zero fixable waterfalls; hot reads 100% cached (§3 dedup layers → 1).
- §4 growable lists 100% virtualized + memoized + stable keys; `listPerfProps` 100%.
- §5/§6 hardcoded-color/`width:160`/sub-44 targets → 0 in migrated screens; icon buttons labeled.
- §7 stays fully paired (no regression) — this is a **guard**, already green.
- §8 stays green after every merge.

## 10. Open decisions gating budgets (need your call)
1. **Cache library**: keep+extend `query-cache` (proposed) vs adopt TanStack Query.
2. **FlashList**: adopt (needs dep + compat check) vs tuned FlatList only (proposed).
3. **asyncRoutes on native**: enable (boot win) vs keep eager (stability) — needs native smoke test.
4. **Device availability**: can you run a device/emulator so the Measure agent records real §1/§7 numbers? If not, runtime rows stay "not measured."
