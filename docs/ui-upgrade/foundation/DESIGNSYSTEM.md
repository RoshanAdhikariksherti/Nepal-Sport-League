# Agent-DesignSystem — Phase-1 Foundation Report

Owner: DesignSystem (Phase-1 foundation). Scope strictly limited to
`src/theme/colors.ts | tokens.ts | styles.ts`, `src/components/ui/**`, and the new
`src/design-system/index.ts`. No edits to `src/lib`, `src/hooks`, `src/app`, configs, or `_layout.tsx`.

## Verification
- `npx tsc --noEmit` → **0 errors** (TSC_EXIT=0).
- `npx eslint src/components/ui src/theme src/design-system` → **0 errors / 0 warnings** (EXIT=0).
- Baseline preserved (was 0 errors / 67 warnings project-wide; this agent added no new errors).
- Full jest suite intentionally NOT run (orchestrator owns it).

## Files changed

### Added
- `src/components/ui/IconButton.tsx` — new accessible icon-only button (44 min touch target).
- `src/components/ui/StatusPill.tsx` — new semantic status/result badge (soft-token bg).
- `src/design-system/index.ts` — thin re-export facade (components + tokens).
- `docs/ui-upgrade/foundation/DESIGNSYSTEM.md` — this report.

### Modified (all additive / backward-compatible)
- `src/theme/colors.ts`
  - `radii.sm2 = 8` (`:373`), `radii.md2 = 10` (`:375`) — existing values untouched.
  - `fontSize.note = 13` (`:429`).
  - `export const control = { touchTargetMin:44, selectRowWidth:160, iconSm:16, iconMd:20, iconLg:24 } as const` (`:385`).
- `src/components/ui/index.ts` — barrel now exports `IconButton` (+ `IconButtonSize`/`IconButtonVariant`) and `StatusPill` (+ `StatusTone`). No existing exports removed.
- `src/components/ui/Button.tsx` — `sm`/`iconOnly` raised to `control.touchTargetMin` via `Math.max` (`:94` square, `:101` minHeight) + `hitSlop={8}` (`:114`). md/lg visual sizes unchanged.
- `src/components/ui/Chip.tsx` — `hitSlop` grown to reach the 44 target without altering chip-row layout (documented inline).
- `src/components/ui/Select.tsx` — `accessibilityRole="button"` + `accessibilityLabel` announcing the selected value on both iOS and Android triggers; `accessibilityLabel="Close"` + role on modal close button. Public props unchanged.
- `src/components/ui/Card.tsx` — `accessibilityRole={onPress ? 'button' : undefined}`.
- `src/components/ui/Avatar.tsx` — `onError` fallback to the existing initials `View` (uri-keyed, mirrors `CachedImage.tsx`). Props identical.

## Components done
1. `IconButton` — `{ icon, onPress, accessibilityLabel (required), size?: 'sm'|'md'|'lg', variant?: 'ghost'|'soft'|'outline', hitSlop?=8 }`. 44×44 min target from `control.touchTargetMin`, `accessibilityRole="button"`, theme-aware via `useTheme()`, Ionicons (like siblings). Icon sizes map to `control.iconSm/iconMd/iconLg`.
2. `StatusPill` — dedicated component (chosen over mutating `Pill` to keep `Pill` 100% stable for 90+ screens). Tones `success|danger|warn|live|info|muted` use `colors.successSoft/dangerSoft/warningSoft/dangerSoft(live)/infoSoft/surface3` — never raw hex — so result pills render correctly in BOTH light and dark. `live` tone shows a pulsing dot.

## a11y deltas applied
- Button: `sm` + `iconOnly` min dimension ≥ 44; `hitSlop`.
- Chip: hitSlop to 44-equivalent touch area.
- Select: trigger role/label announcing selection; close-button label.
- Card: `button` role when pressable.
- Avatar: broken-URI → initials (no blank tile).

## Tokens added
`control.*`, `radii.sm2`, `radii.md2`, `fontSize.note` — all additive, existing values unchanged.

## Skipped / notes
- `control` added directly to `colors.ts` (not a separate `sizes.ts`) so `@/theme/colors` and `@/design-system` both resolve it with zero new files; `theme-context.tsx` was NOT edited (outside ownership) — components import `control` from `@/theme/colors` directly.
- `StatusPill` implemented as a new component rather than a `Pill` variant, per the "either/or" in the brief, to avoid touching `Pill`'s public surface used across many screens.
- No shared-code changes needed → nothing written to `SHARED_CHANGE_REQUESTS.md`.

## How squads use it
```ts
// Preferred kit import (unchanged for existing screens):
import { IconButton, StatusPill, Button, Card } from '@/components/ui';

// Single design-system surface (facade re-exports components + tokens):
import { StatusPill, colors, control, radii, fontSize } from '@/design-system';

<IconButton icon="share-outline" accessibilityLabel="Share match" onPress={onShare} size="md" variant="soft" />
<StatusPill label="Victory" tone="success" />
<StatusPill label="Live" tone="live" />
<StatusPill label="Draw" tone="warn" />

// Tokens:
control.touchTargetMin // 44
radii.sm2 /* 8 */; radii.md2 /* 10 */; fontSize.note /* 13 */
```
All new components are theme-aware (light/dark) via `useTheme()`/`useThemeColors()` — do not pass raw hex.
