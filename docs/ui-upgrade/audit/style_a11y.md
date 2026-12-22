# UI Upgrade — Phase 0 Baseline Audit: Style & Accessibility

Auditor: **Auditor-Style** · Repo: Merokitab / Nepal Sport League (Expo + React Native, EN/NE bilingual)
Baseline commit: `69e1589` · Date: 2026-12-22 · **READ-ONLY** point-in-time snapshot (tree edited concurrently by other agents).

---

## 1. Scope & method

**Scope:** hardcoded colors, magic-number sizes, inline styles, duplicated primitives, theme gaps, and accessibility gaps — with emphasis on text that breaks under Nepali (Devanagari) or large font scaling.

**Files read in full:** `src/theme/colors.ts`, `src/theme/styles.ts`, `src/theme/theme-context.tsx`, `src/theme/tokens.ts`, `src/components/ui/index.ts`, `Select.tsx`, `Button.tsx`, `Card.tsx`, `Chip.tsx`, `Pill.tsx`; partial reads of `matchhistoryscreen.tsx`, `createteamscreen.tsx`, `home.tsx`.

**Method:** ripgrep counts + targeted reads across `src/app/**` (101 `.tsx`) and `src/components/**` (35 files). Counts are `rg -o` match counts (not unique). Severity: **P0** = breaks theme/legibility for many users; **P1** = clear a11y/consistency defect; **P2** = maintainability.

**Positive baseline:** a real design system exists and is good — `theme/colors.ts` defines a full `ThemeColors` (light `white` + dark `black`), plus `spacing`, `radii`, `shadows`, `fontSize`, `fontWeight`, `lineHeight` token ramps; `theme-context.tsx` supports dark mode + system + persistence; `components/ui/**` (Button/Card/Chip/Pill/Select/etc.) are theme-aware. **The problem is adoption, not absence** — screens frequently bypass these tokens.

---

## 2. Findings

### 2.1 Hardcoded hex colors that should be theme tokens
55 hex matches across 15 files bypass the live theme and will not switch correctly in dark mode.

- `src/app/matchhistoryscreen.tsx:390,394,398` — result-pill backgrounds `#10b98122` / `#ef444422` / `#f59e0b22` and text `#10b981` / `#ef4444` / `#f59e0b` (`:391,395,399`) duplicate `success`/`danger`/`warning` tokens as raw hex. **P1** — these green/red/amber do not adapt to the `black` theme, and re-implement the design-system `Pill` inline.
- `src/app/bracketscreen.tsx:521,556` — `#ef4444` (live) and `#f59e0b` (trophy) hardcoded instead of `colors.live`/`colors.warning`. **P1**.
- `src/components/teams/TeamSharedUI.tsx:127,128` — gender chips `#ec4899`/`#3b82f6`/`#10b981` hardcoded. **P2**.
- `src/components/GlobalErrorBoundary.tsx:89–161` — 12 hardcoded hex values (`#0a0d14`, `#38bdf8`, `#f87171`, …) — an entire dark-only palette with no `white`-theme variant. **P1**.
- `src/components/ErrorBoundary.tsx:159,164` — `#ff6b6b`, `#aaa`. **P2**.
- `src/app/auth/send-invitation.tsx:345,362,379,396,433,980` — `#ffffff` used for active-tab text where `colors.onPrimary` exists. **P2**.
- `src/app/mapviewscreen.tsx:502` `#FEE2E2`; `src/app/(tabs)/home.tsx:721` `#ffffff` badge; `src/app/userprofilescreen.tsx:48` `WHATSAPP_GREEN = '#25D366'` (acceptable brand constant); `src/app/+not-found.tsx:35` `#2e78b7`; `src/app/calendarscreen.tsx:159,206` `shadowColor: '#000'`. **P2**.
- `src/components/live-map.native.tsx:62,64` / `live-map.web.tsx:38,46` — `#3B82F6`, `#FFFFFF` marker colors. **P2**.

### 2.2 Hardcoded rgba that should use `scrim` / `bgOverlay` / `divider`
39 `rgba(`/`rgb(` matches. Modal overlays re-invent the scrim:
- `adminreportsscreen.tsx:169`, `adminownershipclaimsscreen.tsx:73`, `appsettingsscreen.tsx:123`, `calendarscreen.tsx:211`, `groundownerportalscreen.tsx:140`, `PostCommentsModal.tsx:199`, `home.tsx:708` all use `rgba(0,0,0,0.5|0.6|0.65)` instead of `colors.scrim`. **P2** — inconsistent dim, no theme awareness.
- `calendarscreen.tsx:137` `rgba(239,68,68,0.09)` = hardcoded danger tint instead of `dangerSoft`. **P1**.

### 2.3 Magic-number sizes duplicated across screens
The `fontSize`/`spacing`/`radii` tokens exist but screens use off-scale literals.

- **`width: 160` Select/dropdown row — the prior-work pattern is NOT centralized.** 33 occurrences across 28 screens, hardcoded per-screen inside `useMemo` style factories: `asktoplayscreen.tsx:60,62`, `bookgroundscreen.tsx:263`, `bracketscreen.tsx:86`, `challengedetailscreen.tsx:79`, `creatematchscreen.tsx:131`, `createteamscreen.tsx:86,87`, `createtournamentscreen.tsx:82`, `findmatch.tsx:94`, `findtournscreen.tsx:88,89`, `fixturesscreen.tsx:82`, `groundavailabilitiescreen.tsx:236`, `leaderboardscreen.tsx:94`, `leaguescreen.tsx:45`, `leaguestandingsscreen.tsx:51`, `lineupscreen.tsx:111`, `livescorescreen.tsx:69`, `managechallengesscreen.tsx:339`, `managematchscreen.tsx:490`, `manageteamscreen.tsx:64`, `matchhistoryscreen.tsx:543`, `newchallengescreen.tsx:93`, `openchallengesscreen.tsx:80,81`, `playersdirectoryscreen.tsx:86,87`, `playersneededscreen.tsx:112`, `postopenspotsscreen.tsx:113,114`, `teammatchesscreen.tsx:371`. **P1** — no single source of truth; a width change requires editing 28 files. `Select.tsx` has no built-in row width, so every consumer repeats it.
- **fontSize off-scale:** theme ramp is `10.5/11/12.5/14/16/19/26/34`, but screens use `12` (230×), `13` (171×), `11` (125×), `15` (43×), `10` (41×). `13` is used 171× yet is not a token. Total numeric `fontSize:` = 968. **P2**.
- **radii off-scale:** `borderRadius` numeric = 400; top values `8` (106×), `10` (77×), `12` (48×), `16` (32×). `8` and `10` are not in `radii` (`6/9/12/16/22/999`). **P2**.
- **padding/margin off-scale:** numeric `padding*` = 1084, `margin*` = 987. `padding:14` (54×), `padding:10` (13×), `padding:28` (10×) are not in `spacing` (`4/8/12/16/20/24/32/40/48`). **P2**.

### 2.4 Inline `style={{…}}` objects created per render
428 `style={{` occurrences (351 in `src/app` alone). Many are inside list `renderItem`/`.map` bodies, allocating a new object every render (defeats memoization, extra GC in long lists). Examples: `bracketscreen.tsx:521,556`, `matchhistoryscreen.tsx:386–403`, `send-invitation.tsx:345–433`. **P2** (perf + consistency). Note: only 7 uses of the correct `style={({pressed}) => …}` render-prop form on Pressables.

### 2.5 Duplicated near-identical primitives (design-system bypass)
- 94 files define their own `StyleSheet.create`; 36 local `pill`/`chip`/`card`/`badge`/`tag` style keys re-implement `components/ui` primitives. Example: `matchhistoryscreen.tsx:530–537` defines local `chip`/`chipText` duplicating `<Chip>`; `:386–406` builds result pills duplicating `<Pill>`. **P1** — drift from the shared primitives; a11y attributes present on `<Chip>`/`<Pill>` are lost in the hand-rolled copies.
- 1131 raw `<TouchableOpacity>` vs 17 `<Pressable>` vs the design-system `<Button>` — most tappable rows bypass `<Button>` (which centralizes `accessibilityRole`/`accessibilityLabel`/`accessibilityState`/min-height). **P1**.

### 2.6 Accessibility gaps

**Touch targets < 44pt (P1):** 31 style lines set `width`/`height` in 32–43; 16 are named button styles. Concrete:
- `matchhistoryscreen.tsx:490` `backBtn 36×36`; `findmatch.tsx:51` `backBtn 36×36`; `fixturesscreen.tsx:63` `headerBtn 36×36`; `searchfiltersmodalscreen.tsx:66` `closeBtn 36×36`; `home.tsx:714` `drawerClose 34×34`, `:719` `iconBtn 36×36`; `manageplayerscreen.tsx:46` `backBtn 32×32`; `playersneededscreen.tsx:61`, `playersdirectoryscreen.tsx:71`, `teammatchesscreen.tsx:367`, `teamplayerscreen.tsx:54` `backBtn 32×32`; `matchchatscreen.tsx:204` `send 38×38`.
- **Design-system itself:** `Button.tsx:44` `sm` size → minHeight ≈ 35.5pt and `iconOnly` sm ≈ 38×38 (`Button.tsx:94`) — both below 44pt. `Chip.tsx:168` chip height ≈ 30pt (`paddingVertical:7`). `Select.tsx:247` is OK (`minHeight:44`). **P1** — even correct usage can yield undersized targets.
- `hitSlop` used only 9× total — negligible compensation for small targets.

**Icon-only buttons missing `accessibilityLabel` (P1):**
- `matchhistoryscreen.tsx:295–297` — `<TouchableOpacity onPress={() => setSearchQuery('')}>` wrapping only `Ionicons close-circle`, no label.
- `Select.tsx:171–173` — modal close `TouchableOpacity` with only `Ionicons close`, no `accessibilityLabel`/`accessibilityRole`.
- `Select.tsx:133–155` — the select trigger `TouchableOpacity` has no `accessibilityRole="button"` nor label announcing selected value.
- Sample of files with ≥5 `<Ionicons>` and ≤1 `accessibilityLabel`: `matchhistoryscreen.tsx`, `playerprofilescreen.tsx`, `teaminvitescreen.tsx`. (Exact icon-only-missing-label total **UNVERIFIED** — bounded multiline regex was unreliable; flagged for a dedicated a11y pass.)

**Screens with no `accessibilityRole` anywhere (P1):** 29 of 101 app files, including core auth and tabs: `login.tsx`, `signup.tsx`, `forgot-password.tsx`, `reset-password.tsx`, `callback.tsx`, `(tabs)/chats.tsx`, `(tabs)/post.tsx`, `(tabs)/profile.tsx`, `splashscreen.tsx`, `setupprofilescreen.tsx`, `matchhistoryscreen.tsx`, `teamdirectoryscreen.tsx`, `upgradeprofilescreen.tsx`, `achievementsscreen.tsx`, `admindashboardscreen.tsx`, `blockedusersscreen.tsx`, `rolesselectscreen.tsx`, etc.

**Truncation / Nepali + large-font clipping (P1):**
- `numberOfLines={1}` appears **106×** (and `numberOfLines={2}` 14×; total 126). 3306 `tx()` bilingual calls across 91 files containing Devanagari — Nepali strings are frequently longer than English, so single-line truncation silently hides content (e.g. `Select.tsx:116,150` selected label; `Button.tsx:130` `numberOfLines={1}` label; `Pill.tsx:68`).
- 43 fixed-height rows in the 10–39pt band that contain text (clipping risk under `scaleFont`); e.g. `matchhistoryscreen.tsx:515` `searchContainer height:42` with inner text.
- **`allowFontScaling={false}`: 0 occurrences** (good — nothing explicitly blocks scaling). However `allowFontScaling` is never set to `true`/handled either (0 mentions), so there is no deliberate large-font accommodation; combined with fixed heights + `numberOfLines={1}`, large accessibility text sizes will clip/truncate. **P1**.

---

## 3. Counts / metrics

| Metric | Value | Source |
|---|---|---|
| Hardcoded hex (app+components, excl. theme) | **55** matches / 15 files | `rg #[0-9A-Fa-f]{6,3}` |
| Hardcoded `rgba(`/`rgb(` | **39** | `rg 'rgba?\('` |
| Inline `style={{` (per-render objects) | **428** (351 in `src/app`) | `rg 'style=\{\{'` |
| Numeric `fontSize:` | **968** | |
| Numeric `width:` / `height:` | **177 / 153** | |
| Numeric `padding*` / `margin*` | **1084 / 987** | |
| Numeric `borderRadius:` | **400** | |
| `width: 160` dropdown pattern | **33 occurrences / 28 files** | hardcoded, not centralized |
| Files with own `StyleSheet.create` | **94** | |
| Local pill/chip/card/badge/tag style keys | **36** | design-system bypass |
| Raw `<TouchableOpacity>` / `<Pressable>` / `<Ionicons>` | **1131 / 17 / 515** | |
| `accessibilityLabel` / `accessibilityRole` / `accessibilityState` | **278 / 321 / 37** | |
| `hitSlop` | **9** | very low |
| `numberOfLines` (of which `={1}`) | **126 (106)** | truncation risk |
| Sub-44pt named button styles (`backBtn`/`iconBtn`/`closeBtn`/`headerBtn`) | **16** (31 width-in-32–43 lines) | |
| App files with **no** `accessibilityRole` | **29 / 101** | |
| `allowFontScaling={false}` | **0** | none explicit |
| `tx()` bilingual calls / files w/ Devanagari | **3306 / 91** | |

---

## 4. Quick wins

1. **Centralize the 160px Select row.** Add a token (e.g. `theme/colors.ts` → `export const controlSizes = { selectRow: 160, ... }`) or give `Select.tsx` a `rowWidth`/`selectRowStyle` default, then delete the 33 per-screen `width:160` literals. Single highest-leverage consistency fix.
2. **Tokenize the result/status pills.** Replace `matchhistoryscreen.tsx:390–399` and `bracketscreen.tsx:521,556` hex with `<Pill variant="success|danger|warn">` / `colors.success/danger/warning/live`. Fixes dark mode + dedup at once.
3. **Raise touch targets ≥44.** Bump `backBtn`/`iconBtn`/`closeBtn`/`headerBtn` from 32–38 to 44 (or add `hitSlop={{top,right,bottom,left:8}}`), and fix `Button.tsx` `sm`/`iconOnly` and `Chip.tsx` min-height to 44.
4. **Add the missing a11y attributes on shared primitives:** `Select.tsx` trigger `accessibilityRole="button"` + label of selected value; modal close `accessibilityLabel="Close"`; `Card.tsx` `onPress` variant `accessibilityRole="button"`.
5. **Swap `rgba(0,0,0,0.5)` overlays → `colors.scrim`** in the 7 modal files.
6. **Audit `numberOfLines={1}` on translatable strings** — prefer `numberOfLines={2}` or wrapping for Nepali; add `minHeight` instead of fixed `height` on text rows to survive large fonts.

---

## 5. Open questions / shared-change requests

`src/design-system/**` does **not** exist yet. To the orchestrator — requested additions (I stay read-only; these are shared, not mine to write):

- **`design-system/sizes.ts` (or extend `theme/colors.ts`):** a `control` scale — `selectRowWidth`, `touchTargetMin: 44`, icon sizes. This is the shared fix for §2.3/§2.6 and the 160px pattern.
- **Enforce token usage:** ESLint rule or codemod banning raw `#[0-9A-Fa-f]{6}` / `rgba(` and off-scale numeric `fontSize/borderRadius/padding` in `src/app/**` (allow-list `theme/**`, `constants.ts`, brand colors like `WHATSAPP_GREEN`).
- **`<IconButton>` primitive** in `components/ui` (44pt min, required `accessibilityLabel`, `hitSlop` default) to replace the 16 hand-rolled `backBtn`/`iconBtn`/`closeBtn` and reduce the 1131 raw `TouchableOpacity`.
- **`<StatusPill>`/result-pill** component (or extend `<Pill>` with a translucent-bg variant) to kill the duplicated result/status chips in `matchhistoryscreen`/`bracketscreen`.
- **Font-scaling policy:** decide whether to adopt `expo`-`a11y`/`Text` defaults with wrapping + `minHeight`, and whether a `maxFontSizeMultiplier` should be set app-wide to bound Devanagari growth.
- **Open question:** `theme/styles.ts` still ships a legacy `commonStyles` proxy and `createGlassStyles` with hardcoded `fontSize:18`, `padding:16`, `borderRadius:12/8` — should the upgrade consolidate these into the token ramp, or deprecate them? (Affects ~91 files using `useThemeColors`.)
- **Open question:** `GlobalErrorBoundary.tsx` is dark-only hardcoded — confirm it should be made theme-aware or intentionally left as a pre-theme crash screen.
