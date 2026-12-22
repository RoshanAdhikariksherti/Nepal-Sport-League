# NSL UI Upgrade — Progress

Keyed by the user's SCR IDs (priority list). Repo `SCREEN_INVENTORY.md` uses different numbering where noted.

| Screen ID | Name | File | Status | Contract | tsc | lint | Date |
|-----------|------|------|--------|----------|-----|------|------|
| SCR-079 | Splash | `src/app/splashscreen.tsx` | Done (UI rebuilt, not committed) | ALL PASS | 0 err | 0 | 2026-12-22 |
| SCR-010 | App Settings | `src/app/appsettingsscreen.tsx` | Done (35 Alert→Toast/ConfirmDialog, not committed) | ALL PASS | 0 err | 0 | 2026-12-22 |

**Done:** 2 / **Remaining:** 96 (per priority list)

## Alert.alert → Toast/ConfirmDialog sweep (Category A)

Repo-wide: **46 files / 222 `Alert.alert`** → now **1 file / 1 `Alert.alert`** remaining.

- Converted: **41 files** use `showToast`/`showConfirm` (31 info→toast, 4 confirm→dialog on appsettings; the rest across the sweep batch).
- **Intentional exception (1):** `matchchatscreen.tsx:87` — a **3-button action sheet** (Cancel / Remove / Retry). Binary `showConfirm` cannot hold 3 actions without dropping Retry (a behavior change), so it is left as `Alert.alert`. Convert later only if a 3-option bottom-sheet is added to the design system.
- Guards applied after the sweep: reverted **6 rogue off-script rewrites** by subagents on non-target files (`auth/verify-email.tsx`, `auth/send-invitation.tsx`, `findmatch.tsx`, `findvenuescreen.tsx`, `mapviewscreen.tsx`, `reportcontentscreen.tsx`) back to HEAD; `send-invitation.tsx` was then converted properly by hand (4 alerts).
- Verification: `tsc --noEmit` exit 0 · eslint on all 41 converted files = **0 errors** (only pre-existing `exhaustive-deps` warnings) · 0 unused `Alert` imports tree-wide.

Design-system additions (additive): `ConfirmDialog` (`ConfirmProvider`/`useConfirm`/`showConfirm`) — now the app-wide replacement for raw `Alert.alert`.

## Category B — `ScrollView+map` list tuning (finding: no safe edits needed)

- Verified with a JSX-aware parser: **300 `.map()`** in `src/app`, **118 return JSX — all 118 already have `key=`** (0 missing). The scanner's "MISS" counts were false positives (data transforms, `options={...}` builders, `.map(Number)`).
- **30 files already use `<FlatList>`** (home, explore, chats, notifications, directories, leaderboards…) — the long feeds are already virtualized.
- Remaining `ScrollView+map` are forms / static option lists (sports/tabs/days/grounds-as-options) — FlatList would be wrong there. Converting the ~10 medium record-lists = structural refactor (header/filters → `ListHeaderComponent`, nested-scroll risk), which violates "presentation-only / no rewrite". **Not done** by design.

## Category C — empty/loading states (finding: already handled) + standardization (done)

- Reran the repo's own `scripts/qa-screen-audit.mjs` (authoritative). Its `list-without-empty`/`no-loading` flags were **false positives**: every real data-list already has empty+loading (custom views or derived `const loading`); flagged "no-empty" files are forms/static-option maps or error/gate views.
- **Real consistency win — standardized 5 rich custom empty views to the shared `EmptyState` component** (presentation-only, text/actions preserved byte-for-byte, icon→emoji to match the 44 existing `EmptyState` screens; error branches left as-is):
  - `matchhistoryscreen.tsx` (📅) · `livescorescreen.tsx` · `mymatcheslistscreen.tsx` (🔍 + 📅, 2 branches) · `shareteamsheetscreen.tsx` (👥) · `userprofilescreen.tsx` (👤 sign-in gate)
- Orphaned dead styles removed where they became unused (`matchhistory`, `livescore`). Error/gate branches that still use `styles.empty*` were kept (styles remain referenced).
- Verification: `tsc --noEmit` exit 0 · eslint on the 5 files = **0 errors** (1 pre-existing `exhaustive-deps` warning) · contract diff shows no data/nav/validation changed by these edits (rpc calls verified still present).

## Category D — no-DS / hardcoded hex (finding: essentially clean)

- Only **1 file** has a hardcoded hex (`mapviewscreen.tsx:502` `#FEE2E2`) and **0** files lack the design system. That hex is one half of a deliberate fixed-contrast danger banner (paired with `rgba(127,29,29,0.92)`) — tokenizing only the text would break the pairing. Left as-is (not a bug).

Notes:
- SCR-079 (user) = `splashscreen.tsx` = SCR-082 in `docs/SCREEN_INVENTORY.md`.
- No commits run (user chose "Skip commits entirely"); tree left for user review.
- A (done) · B (verified: no safe edits needed) · C (verified + 5-screen standardization done) · D (verified: clean).
