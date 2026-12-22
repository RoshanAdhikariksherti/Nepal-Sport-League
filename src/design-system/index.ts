/**
 * Design-system facade — a single, stable import surface for the UI kit and
 * design tokens. Pure re-exports only (no logic): components come from
 * `@/components/ui` and tokens from `@/theme/colors`, so nothing moves and the
 * 90+ existing `@/components/ui` imports keep working unchanged.
 */

export * from '@/components/ui';

export {
  colors,
  control,
  spacing,
  radii,
  fontSize,
  fontWeight,
  lineHeight,
  shadows,
} from '@/theme/colors';

export type { ThemeColors, ThemeName, ThemeMode, Palette } from '@/theme/colors';
