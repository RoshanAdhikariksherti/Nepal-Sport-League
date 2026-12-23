# Squad-Teams — Phase 3 Round 1 Report (full: 8 files migrated this pass + 3 prior)

Date: 2026-12-22 · Mode: sequential in-tree, **dirty-scan gate applied**.
Definition of "MIGRATED" used here (stricter than the other orchestrator's): tc.=0 AND hex=0 AND no raw `TouchableOpacity` on interactive elements AND design-system primitives + a11y roles + list tuning + states. The other orchestrator counts token-clean (tc=0/hex=0) as "migrated" even with raw TouchableOpacity still present — that definitional gap is noted so the two sessions don't double-count.

## Migrated THIS pass (8 files, verified by orchestrator, not self-certified)
| File | Key changes |
|---|---|
| `joinrequestsscreen.tsx` | back→IconButton, picker→Chip, header→Pressable(role), accept/decline→Button(loading/disabled), initials→Avatar; SectionList→memoized `RequestRow` + stable `renderItem`; 3 reads→`cachedRpc` (same names/args) + `invalidateRpc` after `decide_*`; offline banner; deps churn removed |
| `teamdirectoryscreen.tsx` | TeamCard→Pressable(role) + pressed; `numberOfLines` 1→2; `search_teams`→`cachedRpc` 20s |
| `teammatchesscreen.tsx` | row→Pressable(role); `width:160`→`control.selectRowWidth`; batched geo `.in()` (no N+1) |
| `teamplayerscreen.tsx` | row wrapper→`MemoListRow` (no nested pressable); name 1→2; invite→Button; key fallback index-appended; searchWrap→`control.touchTargetMin` |
| `teampostsfeedscreen.tsx` | like/comments→Pressable(role)+`minHeight control.touchTargetMin`+hitSlop10; **force-fresh on focus** (fixes stale-after-create P1); dead keys removed |
| `teamprofiledetailscreen.tsx` | **nested-pressable P1 fixed** (row=View, avatar+name own Pressable, chat Button sibling); L-03 index-key fixed; ErrorState+retry; member-row de-nest |
| `teamstatsscreen.tsx` | chips→`Chip`; `team_stats`+name read parallelized; dead keys removed |
| `manageteamscreen.tsx` | back/clear→IconButton; FlatList tuned (`listPerfProps`+memo `TeamRow`+useCallback); raw `from('teams')`→`queryWithCache` 20s + invalidate on delete; meta 1→2 |

## Prior this session (3 files, survived re-check at 13:xxZ)
`createteam`, `teamdetailedratings`, `manageteamdetails` — verified still MIGRATED (tc=0/TP=0/hex=0).

## Reviewers (4 parallel, read-only) — verdicts on the raw migration
- **Contract: FAIL** → P1 stale `get_team_profile` after create + 4 P2 (dead `invalidateTeamStatsCache`, 2 duplicate-key fallbacks, non-isolated backend files in tree [other orchestrator's pollution, not ours]). All in-scope items fixed; backend-file isolation handled by staging only `src/app/*`.
- **Perf: FAIL** → 2 growable lists untuned (manageteam, joinrequests), 3 waterfalls, focus-effect deps churn. Fixed; waterfalls correctly PARTIAL (teampostsfeed/joinrequests calls are id-dependent — parallelizing would require an extra call, refused to preserve behavior).
- **UX-A11y: FAIL** → P1 nested-pressable (teamprofiledetails) fixed; sub-44 feed actions fixed; shared-file items (ErrorState retry, DivisionPill hex, GroundLocationActions) → SHARED_CHANGE_REQUESTS.
- **QA: PASS** → no P1/P2, only P3 dead keys (removed).

## Merge gate (orchestrator-run, after fixes) — PASS
`tsc --noEmit` = **0** · `eslint <8 files>` = **0 errors / 6 warnings** (all `react-hooks/exhaustive-deps`; 4 pre-existing, 2 intentional from deps-churn fix) · `jest --runInBand` = **503/45** (no regression). Independent marker re-scan: all 8 MIGRATED.

## DEFERRED (externally held by the other orchestrator at scan — do not double-dispatch)
`createteam`(prior, done), `myteamsscreen`, `shareteamsheetscreen`, `teamdetailedratings`(prior, done), `teaminvitescreen`, `teammanagement`, `manageteamdetails`(prior, done). The 12-file Teams backlog the other orchestrator claims is largely OLD-STYLE (raw TouchableOpacity) per our spot-check — coordinate via PROGRESS; Phase-5 sweep re-passes any not fully adopted.

## Notes
- No backend/Supabase/schema/edge-function change. All RPC names/args/schemas identical.
- Device smoke evidence still MISSING for these screens (needs a real device run).
