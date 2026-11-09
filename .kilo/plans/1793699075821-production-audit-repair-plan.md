# Plan: Full production audit and autonomous repair cycle

## Goal
Run a read-only baseline, write/update `rep.md` registry with all findings across the 9 issue classes, then repair P0/P1 autonomously with verification, updating `rep.md` per issue.

## Constraints
- Plan mode: no source edits now. Implementation by a capable agent after approval.
- Evidence only; one source of truth `rep.md`; smallest safe changes; strict TS.
- Stop/escalate on architectural decisions (navigation swap, state lib, native config, major SDK bump) -> `HUMAN-SIGN-OFF`.

## Phase 0 baseline (read-only)
1. Read package.json, app.json, app.config.js, tsconfig, eslint config, .env/.env.example, README, docs.
2. Run (non-destructive): `npx expo-doctor`, `npx expo install --check`, `npx tsc --noEmit`, `npx eslint .`, `npm test -- --watchAll=false`, `npm run check:schema`.
3. Discover with ripgrep (TODO/FIXME/HACK, EXPO_PUBLIC_.*KEY|SECRET|TOKEN, any, console.log, hardcoded urls).
4. Do not modify.

## Phase 1 audit -> rep.md
Scan classes 1.1-1.9. Each finding: unique ID TD-P{0-3}-NNN, file:line, evidence, proposed fix, verification command. Omit passing checks; record passes in Dependency & Toolchain Health table. Include summary stats, trends, debt score, next actions.

## Phase 2 repair loop
Order by priority P0->P3. Per issue: mark IN_PROGRESS, smallest fix, run verification, FIXED with note or revert + "Attempted fix failed". Re-run tsc + tests every 3 fixes. No new any/secret/inline styles. Escalate arch decisions.

## Phase 3 close-out
Full gate (tsc, expo-doctor, expo install --check, eslint, tests, secret grep, check:schema). Refresh rep.md stats. Report fixed/remaining/blockers/next human action (no separate report file).

## Validation
- tsc --noEmit clean
- eslint clean
- jest pass
- expo-doctor pass
- expo install --check pass
- secret grep empty
- check:schema pass (except documented blocked migrations)

## Open questions
1. Should repair stop at P1 or also attempt P2/P3 in same cycle? (Recommended: P0+P1 only, then report; P2/P3 queued.)
2. Any additional verification commands beyond listed? (Recommended: use existing npm scripts.)
