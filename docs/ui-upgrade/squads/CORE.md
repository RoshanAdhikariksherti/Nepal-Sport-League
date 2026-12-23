# Squad-Core — Phase 3 Round 1 report

Mode: sequential in-tree, one file per agent (disjoint), re-read-before-edit. Contract = `../CONTRACTS.md` (LOCKED v1). Baseline gate at start of this squad: tsc 0 · jest 503/45 · eslint 0e/65w.

## Scope (OWNERSHIP.md §Squad-Core, 9 IDs)
`src/app/(tabs)/{chats,explore,home,post,profile}.tsx` + `src/app/{chatslistscreen,createpostmodalscreen,edituserprofilescreen,userprofilescreen}.tsx`

## Disposition
| File | Type | Action | Result |
|---|---|---|---|
| `(tabs)/chats.tsx` | 1-line re-export → chatslistscreen | nothing to migrate | n/a |
| `(tabs)/profile.tsx` | 1-line re-export → userprofilescreen | nothing to migrate | n/a |
| `(tabs)/post.tsx` | 5-line wrapper → CommunityFeedScreen | out of Core content (component owned elsewhere) | n/a |
| `chatslistscreen.tsx` | content, not yet migrated | **MIGRATED** | tsc 0 · eslint 0e/0w |
| `createpostmodalscreen.tsx` | content, not yet migrated | **MIGRATED** | tsc 0 · eslint 0e/0w |
| `edituserprofilescreen.tsx` | Sec-B kit, predated new primitives | **COMPLIANCE UPGRADE** | tsc 0 · eslint 0e/0w |
| `(tabs)/explore.tsx` | Sec-B, predates new primitives | **COMPLIANCE UPGRADE** | tsc 0 · eslint 0e/0w |
| `(tabs)/home.tsx` | content | **DEFERRED** | mtime 31 min ago + `M` → active external edit |
| `userprofilescreen.tsx` | content | **DEFERRED** | mtime 7 min ago + `M` → active external edit |

Files changed this squad: **4** (chatslistscreen, createpostmodal, edituserprofile, explore). Deferred: **2** (home, userprofile). No-ops: **3** wrappers.

## Per-screen evidence (verified by orchestrator, not just agent self-report)
- **Regression scan** on all 4 edited files: raw hex = 0, `navigate(... as any)` = 0, `Alert.alert` = 0.
- **chatslistscreen**: 3× FlatList → memoized stable renderItems + stable id keys + `listPerfProps`; `cachedRpc` (`list_my_chats`, `search_teams`) invalidated on realtime/mute/refresh/retry; `useRealtimeChannel` adopted (guaranteed teardown, no manual channel); offline banner + skeleton/empty/error+retry; `Avatar` fixed size; `returnKeyType="search"`; double-submit guards (`openUserChat`/`openTeam`). Re-request on refocus: was 1/focus → now 0 within 45s TTL. Kept FlatList (not VirtualizedList) — see SHARED_CHANGE_REQUESTS (VirtualizedList lacks refreshControl/footer/onLongPress/row-a11y).
- **createpostmodal**: kit `Chip/ChipGroup/TextArea/Button/IconButton/CachedImage`; `create_team_post` RPC + ImagePicker/uploadImage + rate-limit preserved; double-submit guard + `try/finally`; inline publishError + toast success; `Screen` keyboard-avoidance; close → `IconButton`.
- **edituserprofile**: back + avatar-remove → `IconButton` (44); new `showConfirm` 90-day-lock warning before photo picker; `CachedImage` 64×64; inline `Input/TextArea` errors (`accessibilityRole="alert"`); double-submit `if (saving) return`; a11y labels on bare links. Kept Ionicons glyph literals (44/26/14) — `control` has no matching token; shrinking regressed visual weight (documented).
- **explore**: magic sizes → tokens; extracted memoized `NearbyRow` (`React.memo`) + stable keys + `useCallback` renderRow; removed `numberOfLines={1}` on translatable titles. **Kept custom SafeAreaView + window-width grid shell** (Screen maxWidth would overflow `cardWidth`); **kept `@/lib/nearby`** (already runs through `queryWithCache`, owns `nearby:*` invalidation keys — swapping to raw `cachedRpc` would orphan them). Requests-on-open unchanged.

## Gate (orchestrator, after merge)
- `tsc --noEmit` → **0 errors** (a transient external break in `managegroundsscreen.tsx` — missing `ScrollView`, NOT a Core file — appeared mid-turn and self-healed before final gate; same pattern PROGRESS documents).
- `jest` → **503 passed / 45 suites** (unchanged; 0 regressions).
- `eslint` (4 Core files) → 0 errors, 0 warnings.

## Shared-change requests raised
2 → see `../SHARED_CHANGE_REQUESTS.md` §"From Squad-Core": (1) VirtualizedList needs refreshControl/footer/onLongPress/row-a11y; (2) Button label wrap for long i18n labels.

## Deferred / follow-ups
- **home.tsx** + **userprofilescreen.tsx** — re-run once their mtime goes quiet (external session active). Both already have partial Sec-B work (home: ErrorState + dead-style removal; userprofile: hex tokenized, phone-modal TextInput still raw).
- **chatslistscreen VirtualizedList migration** — blocked on SCR #1; interim is behavior-safe (memoized FlatList).
- No device/emulator render verification (none in this env) — visual rhythm of the new primitives is code-verified only.
