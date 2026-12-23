# Squad-Matches — Phase 3 Round 1 Report (collision-limited)

Date: 2026-12-22 · Mode: sequential in-tree, **strict dirty-scan gate**.

## Why this squad is small (important)
At the pre-dispatch scan, **12 of 15 Matches files were externally held (mtime <30m)** — the OTHER orchestrator session was actively migrating Matches in real time (its PROGRESS row claimed "Matches CLOSED 11 migrated + 4 deferred" at ~13:4xZ, and it kept touching files <9m). Dispatching a full Matches squad would have clobbered a live writer (the exact failure that already hit auth's `send-invitation`/`verify-email`). Per the user's dirty-scan instruction, held files were DEFERRED, not fought.

## Migrated (verified by orchestrator)
| File | State | Notes |
|---|---|---|
| `matchratingscreen.tsx` | **MIGRATED** (tc=0/TP=0/hex=0) | Reads→`cachedRpc` (parallel `Promise.all` preserved, names/args identical); all TouchableOpacity→Pressable(role)+label+pressed; touch targets via `control.touchTargetMin`; Devanagari 1→2 lines; `invalidateRpc('list_rating_tasks')` added. **R-C-01 fix PRESERVED**: `invalidateTeamRatingsCache(match.opponent_team_id)` import + call intact, not reordered. |
| `findmatch.tsx` | already MIGRATED (VL=2, TP=0) | pre-existing, confirmed compliant, no change needed |
| `livescorescreen.tsx` | already MIGRATED (VL=2, TP=0) | pre-existing, confirmed compliant |

## DEFERRED — externally held by the other orchestrator at scan (do NOT double-dispatch)
`challengedetailscreen, creatematchscreen, managechallengesscreen, managematchscreen, matchchatscreen, matchdetailsscreen, matchhistoryscreen, matchresultsubmitscreen, mymatcheslistscreen, newchallengescreen, openchallengesscreen` (all <30m held).
`rateindividualplayerscreen.tsx` — flaky ENOENT/EPERM (concurrent writer); Glob finds it, statSync intermittently fails. Re-check in Phase-5 sweep.

## Reviewers / gate
Full 4-reviewer pass was run on the substantive Teams batch (see TEAMS.md); Matches this pass was a single-file surgical change (matchratingscreen) verified by orchestrator markers + R-C-01 preservation. Repo gate after merge: **tsc 0 · jest 503/45**.

## Recommendation
Matches should be owned by ONE orchestrator. The other session is mid-Matches; this session will not re-touch its held files. Phase-5 sweep re-passes any Matches file left with raw TouchableOpacity (the other orchestrator's "migrated" counts token-clean, not full adoption).
