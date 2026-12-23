/**
 * Design tokens for the Nepal Sport League app — 3 Solid Themes.
 *
 * Themes: white (light), black (dark), purple (ultra-luxury dark).
 * Each theme is fully self-contained: all ThemeColors keys are defined
 * per-theme with opaque solid surfaces matching that theme's identity.
 * `purple` reuses the dark base derivation and overrides the brand,
 * accent, ink and status ramps with the Obsidian × Royal-Purple palette.
 */

import { StyleSheet } from 'react-native';

/* -------------------------------------------------------------------------- */
/* Theme Definitions                                                           */
/* -------------------------------------------------------------------------- */

export type ThemeName = 'white' | 'black' | 'purple';

export interface ThemeColors {
  /* Primary colors */
  primary: string;
  primaryHover: string;
  secondary: string;

  /* Glow & effects */
  glow: string;
  cardBg: string;
  cardSubtle: string;
  border: string;
  phoneBorder: string;

  /* Text colors */
  textAccent: string;
  cardText: string;
  mutedText: string;

  /* Background */
  bgOverlay: string;

  /* Legacy palette properties for backward compatibility */
  brand900: string;
  brand800: string;
  brand700: string;
  brand600: string;
  brand500: string;
  brand400: string;
  brand300: string;
  brand100: string;
  brand50: string;

  ink900: string;
  ink800: string;
  ink700: string;
  ink500: string;
  ink400: string;
  ink300: string;
  ink200: string;
  ink100: string;
  ink50: string;

  background: string;
  backgroundDeep: string;
  surface: string;
  surface2: string;
  surface3: string;
  elevated: string;

  text: string;
  textSecondary: string;
  textMuted: string;
  textFaint: string;
  textInverse: string;

  borderStrong: string;
  divider: string;

  accent: string;
  accentSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  live: string;

  gradientStart: string;
  gradientMid: string;
  gradientEnd: string;
  glass: string;
  glassBorder: string;
  backgroundAlt: string;
  surfaceAlt: string;
  surfaceMuted: string;
  surfaceActive: string;
  surfaceNeutral: string;
  trackNeutral: string;
  accentDeep: string;
  accentDeepest: string;
  accentEmerald: string;
  accentGreen: string;
  textSoft: string;
  textPlaceholder: string;
  borderHairline: string;
  borderMuted: string;
  dangerText: string;
  dangerDeep: string;
  dangerBorder: string;
  dangerSurface: string;
  warningAccent: string;
  mapBackground: string;
  mapText: string;
  mapSurface: string;
  mapInk: string;
  stadiumSky: string;
  stadiumGlow: string;
  black: string;
  onAccentMuted: string;
  scrim: string;

  onPrimary: string;
  primaryDark: string;
  primaryLight: string;
  primarySoft: string;
}

/* -------------------------------------------------------------------------- */
/* Helper: build a complete ThemeColors from a dark or light base              */
/* -------------------------------------------------------------------------- */

type ThemeBase = Pick<
  ThemeColors,
  | 'primary' | 'primaryHover' | 'secondary' | 'glow' | 'cardBg' | 'cardSubtle'
  | 'border' | 'phoneBorder' | 'textAccent' | 'cardText' | 'mutedText' | 'bgOverlay'
> & { isLight: boolean };

function buildTheme(base: ThemeBase): ThemeColors {
  const light = base.isLight;
  return {
    primary: base.primary,
    primaryHover: base.primaryHover,
    secondary: base.secondary,
    glow: base.glow,
    cardBg: base.cardBg,
    cardSubtle: base.cardSubtle,
    border: base.border,
    phoneBorder: base.phoneBorder,
    textAccent: base.textAccent,
    cardText: base.cardText,
    mutedText: base.mutedText,
    bgOverlay: base.bgOverlay,

    /* brand — light: royal navy (NSL), dark: monochrome black/white */
    brand900: light ? '#001B3D' : '#000000',
    brand800: light ? '#062450' : '#0A0A0A',
    brand700: light ? '#0A3068' : '#1A1A1A',
    brand600: base.primaryHover,
    brand500: base.primary,
    brand400: base.textAccent,
    brand300: light ? '#5B9FE8' : '#FFFFFF',
    brand100: light ? '#DCEBFA' : 'rgba(255,255,255,0.14)',
    brand50: light ? '#EFF5FC' : 'rgba(255,255,255,0.07)',

    /* inks — light: navy-tinted, dark: white/grey */
    ink900: light ? '#10233F' : '#FFFFFF',
    ink800: light ? '#16304F' : '#E5E5E5',
    ink700: light ? '#274063' : '#BFBFBF',
    ink500: light ? '#64748B' : '#A3A3A3',
    ink400: light ? '#7C8CA1' : '#8C8C8C',
    ink300: light ? '#A8BAD0' : '#737373',
    ink200: light ? '#D9E2EF' : 'rgba(255,255,255,0.22)',
    ink100: light ? '#E7EEF7' : 'rgba(255,255,255,0.14)',
    ink50: light ? '#F4F7FC' : 'rgba(255,255,255,0.08)',

    /* surfaces — light: navy-tinted, dark: black/grey */
    background: light ? '#F4F7FC' : '#000000',
    backgroundDeep: light ? '#E7EEF7' : '#000000',
    surface: base.cardBg,
    surface2: light ? '#EFF5FC' : '#0A0A0A',
    surface3: light ? '#FFFFFF' : '#141414',
    elevated: base.cardBg,

    /* text */
    text: light ? '#10233F' : base.cardText,
    textSecondary: light ? '#64748B' : '#D4D4D4',
    textMuted: light ? '#64748B' : base.mutedText,
    textFaint: light ? '#94A3B8' : '#8C8C8C',
    textInverse: light ? '#ffffff' : '#000000',

    /* lines */
    borderStrong: base.border,
    divider: light ? 'rgba(16,35,63,0.12)' : 'rgba(255,255,255,0.14)',

    /* semantic — light: navy brand, dark: monochrome (status kept for meaning) */
    accent: light ? '#3678BD' : '#FFFFFF',
    accentSoft: light ? '#DCEBFA' : 'rgba(255,255,255,0.10)',
    success: light ? '#0E9F6E' : '#34D399',
    successSoft: light ? 'rgba(14,159,110,0.12)' : 'rgba(52,211,153,0.14)',
    warning: light ? '#D97706' : '#FBBF24',
    warningSoft: light ? 'rgba(217,119,6,0.12)' : 'rgba(251,191,36,0.14)',
    danger: light ? '#DC2626' : '#FB7185',
    dangerSoft: light ? 'rgba(220,38,38,0.10)' : 'rgba(251,113,133,0.14)',
    info: light ? '#3678BD' : '#FFFFFF',
    infoSoft: light ? 'rgba(54,120,189,0.10)' : 'rgba(255,255,255,0.10)',
    live: light ? '#E11D48' : '#FB7185',

    /* gradients — light: royal navy, dark: black→grey (no navy) */
    gradientStart: light ? '#F4F7FC' : '#000000',
    gradientMid: light ? '#DCEBFA' : '#0A0A0A',
    gradientEnd: light ? '#A8CCF2' : '#1A1A1A',

    glass: base.cardBg,
    glassBorder: base.border,
    backgroundAlt: light ? '#E7EEF7' : '#050505',
    surfaceAlt: base.cardSubtle,
    surfaceMuted: light ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.06)',
    surfaceActive: light ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.10)',
    surfaceNeutral: light ? '#E7EEF7' : '#141414',
    trackNeutral: light ? '#D9E2EF' : '#262626',
    accentDeep: light ? '#0A3068' : '#E5E5E5',
    accentDeepest: light ? '#082868' : '#FFFFFF',
    accentEmerald: base.primary,
    accentGreen: base.textAccent,
    textSoft: light ? '#64748B' : '#D4D4D4',
    textPlaceholder: light ? '#94A3B8' : '#8C8C8C',
    borderHairline: light ? 'rgba(16,35,63,0.10)' : 'rgba(255,255,255,0.12)',
    borderMuted: light ? 'rgba(16,35,63,0.16)' : 'rgba(255,255,255,0.18)',
    dangerText: light ? '#B91C1C' : '#FDA4AF',
    dangerDeep: light ? 'rgba(220,38,38,0.10)' : 'rgba(251,113,133,0.14)',
    dangerBorder: light ? 'rgba(220,38,38,0.30)' : 'rgba(251,113,133,0.35)',
    dangerSurface: light ? '#FEE2E2' : '#FB7185',
    warningAccent: light ? '#D97706' : '#FBBF24',
    mapBackground: light ? '#E7EEF7' : '#000000',
    mapText: light ? '#10233F' : '#FFFFFF',
    mapSurface: light ? '#D9E2EF' : '#141414',
    mapInk: light ? '#F4F7FC' : '#FFFFFF',
    stadiumSky: light ? '#DCEBFA' : '#0A0A0A',
    stadiumGlow: base.glow,
    black: '#000000',
    onAccentMuted: light ? 'rgba(16,35,63,0.6)' : 'rgba(255,255,255,0.72)',
    scrim: light ? 'rgba(16,35,63,0.45)' : 'rgba(0,0,0,0.66)',

    onPrimary: light ? '#ffffff' : '#000000',
    primaryDark: base.primaryHover,
    primaryLight: base.cardSubtle,
    primarySoft: light ? 'rgba(10,48,104,0.08)' : 'rgba(255,255,255,0.08)',
  };
}

/* -------------------------------------------------------------------------- */
/* The 3 themes                                                                */
/* -------------------------------------------------------------------------- */

const themeColors: Record<ThemeName, ThemeColors> = {
  white: buildTheme({
    isLight: true,
    primary: '#0A3068',
    primaryHover: '#082868',
    secondary: '#164A8A',
    glow: 'rgba(255, 255, 255, 0.6)',
    cardBg: '#FFFFFF',
    cardSubtle: '#EFF5FC',
    border: '#D9E2EF',
    phoneBorder: 'rgba(16, 35, 63, 0.2)',
    textAccent: '#3678BD',
    cardText: '#10233F',
    mutedText: '#64748B',
    bgOverlay: 'linear-gradient(135deg, rgba(244, 247, 252, 0.92), rgba(220, 235, 250, 0.92))',
  }),
  black: buildTheme({
    isLight: false,
    primary: '#FFFFFF',
    primaryHover: '#E5E5E5',
    secondary: '#FFFFFF',
    glow: 'rgba(255, 255, 255, 0.16)',
    cardBg: '#000000',
    cardSubtle: '#0A0A0A',
    border: '#262626',
    phoneBorder: 'rgba(255, 255, 255, 0.25)',
    textAccent: '#FFFFFF',
    cardText: '#FFFFFF',
    mutedText: '#A3A3A3',
    bgOverlay: 'linear-gradient(135deg, rgba(0, 0, 0, 0.97), rgba(10, 10, 10, 0.98))',
  }),
  /**
   * Purple — Ultra Luxury Dark. Obsidian black × royal purple × platinum white.
   * Built on the dark base derivation, then every brand / accent / ink / surface /
   * status token is overridden with the approved palette. Status colors stay
   * semantically intact (live, success, warning, error, info are NOT purple).
   */
  purple: {
    ...buildTheme({
      isLight: false,
      primary: '#713BEE',
      primaryHover: '#4C2585',
      secondary: '#8B5CF6',
      glow: 'rgba(139, 92, 246, 0.35)',
      cardBg: '#191820',
      cardSubtle: '#211D2B',
      border: '#302A3B',
      phoneBorder: 'rgba(139, 92, 246, 0.28)',
      textAccent: '#B99AFF',
      cardText: '#FFFFFF',
      mutedText: '#777180',
      bgOverlay: 'linear-gradient(135deg, rgba(9, 9, 13, 0.97), rgba(25, 24, 32, 0.98))',
    }),

    /* primary brand family */
    primary: '#713BEE',
    primaryHover: '#4C2585',
    primaryDark: '#4C2585',
    primaryLight: '#A78BFA',
    primarySoft: 'rgba(113, 59, 238, 0.14)',
    onPrimary: '#FFFFFF',
    secondary: '#8B5CF6',
    textAccent: '#B99AFF',
    glow: 'rgba(139, 92, 246, 0.35)',

    /* backgrounds & surfaces */
    background: '#09090D',
    backgroundDeep: '#09090D',
    backgroundAlt: '#111116',
    surface: '#191820',
    surface2: '#111116',
    surface3: '#211D2B',
    elevated: '#211D2B',
    cardBg: '#191820',
    cardSubtle: '#211D2B',
    surfaceAlt: '#211D2B',
    surfaceNeutral: '#292333',
    surfaceMuted: 'rgba(255, 255, 255, 0.05)',
    surfaceActive: 'rgba(139, 92, 246, 0.18)',
    trackNeutral: '#292333',

    /* text */
    text: '#FFFFFF',
    cardText: '#FFFFFF',
    textSecondary: '#B8B3C2',
    textMuted: '#777180',
    mutedText: '#777180',
    textFaint: '#514B59',
    textSoft: '#B8B3C2',
    textPlaceholder: '#514B59',
    textInverse: '#09090D',
    onAccentMuted: 'rgba(184, 179, 194, 0.72)',

    /* borders & lines */
    border: '#302A3B',
    borderStrong: '#302A3B',
    borderHairline: '#25212D',
    borderMuted: 'rgba(48, 42, 59, 0.85)',
    divider: 'rgba(255, 255, 255, 0.08)',
    phoneBorder: 'rgba(139, 92, 246, 0.28)',

    /* purple accent identity */
    accent: '#A78BFA',
    accentSoft: 'rgba(139, 92, 246, 0.16)',
    accentDeep: '#4C2585',
    accentDeepest: '#713BEE',
    accentGreen: '#22C55E',
    accentEmerald: '#34D399',

    /* brand ramp → royal purple */
    brand900: '#09090D',
    brand800: '#111116',
    brand700: '#191820',
    brand600: '#4C2585',
    brand500: '#713BEE',
    brand400: '#8B5CF6',
    brand300: '#A78BFA',
    brand100: 'rgba(139, 92, 246, 0.16)',
    brand50: 'rgba(139, 92, 246, 0.09)',

    /* ink ramp → lavender-grey (platinum white → obsidian) */
    ink900: '#FFFFFF',
    ink800: '#B8B3C2',
    ink700: '#B8B3C2',
    ink500: '#777180',
    ink400: '#777180',
    ink300: '#514B59',
    ink200: '#302A3B',
    ink100: '#25212D',
    ink50: '#191820',

    /* semantic status — preserved for meaning, never purple */
    success: '#34D399',
    successSoft: 'rgba(52, 211, 153, 0.14)',
    warning: '#FBBF24',
    warningSoft: 'rgba(251, 191, 36, 0.14)',
    warningAccent: '#FBBF24',
    danger: '#F87171',
    dangerSoft: 'rgba(248, 113, 113, 0.14)',
    dangerText: '#FCA5A5',
    dangerDeep: 'rgba(248, 113, 113, 0.14)',
    dangerBorder: 'rgba(248, 113, 113, 0.35)',
    dangerSurface: '#F87171',
    info: '#60A5FA',
    infoSoft: 'rgba(96, 165, 250, 0.14)',
    live: '#22C55E',

    /* gradients & glass */
    gradientStart: '#09090D',
    gradientMid: '#191820',
    gradientEnd: '#211D2B',
    glass: '#191820',
    glassBorder: '#302A3B',
    bgOverlay: 'linear-gradient(135deg, rgba(9, 9, 13, 0.97), rgba(25, 24, 32, 0.98))',

    /* map & stadium */
    mapBackground: '#09090D',
    mapText: '#FFFFFF',
    mapSurface: '#191820',
    mapInk: '#FFFFFF',
    stadiumSky: '#111116',
    stadiumGlow: 'rgba(139, 92, 246, 0.35)',
    scrim: 'rgba(9, 9, 13, 0.72)',
    black: '#000000',
  },
};

export { themeColors };

/* -------------------------------------------------------------------------- */
/* Legacy color palette (kept for backward compatibility)                     */
/* -------------------------------------------------------------------------- */

export const brand = {
  900: '#001B3D',
  800: '#062450',
  700: '#0A3068',
  600: '#082868',
  500: '#164A8A',
  400: '#3678BD',
  300: '#5B9FE8',
  100: '#DCEBFA',
  50: '#EFF5FC',
} as const;

export const ink = {
  900: '#10233F',
  800: '#16304F',
  700: '#274063',
  500: '#64748B',
  400: '#7C8CA1',
  300: '#A8BAD0',
  200: '#D9E2EF',
  100: '#E7EEF7',
  50: '#F4F7FC',
} as const;

/* -------------------------------------------------------------------------- */
/* Live shared palette                                                         */
/* -------------------------------------------------------------------------- */

export type Palette = ThemeColors;
export type ThemeMode = 'light' | 'dark';

/**
 * Mutable singleton consumed by screens that `import { colors }`.
 * `applyLegacyTheme` mutates it in place so inline styles pick up the
 * current theme on the next render. Module-scope StyleSheet snapshots
 * still need `useThemedStyles` / `useCommonStyles` to stay in sync.
 */
export const colors: Palette = { ...themeColors.black };

let themeVersion = 0;

/** Monotonic counter bumped on every `applyLegacyTheme` call. */
export function getThemeVersion(): number {
  return themeVersion;
}

/** Point the shared palette at a theme. Safe to call multiple times. */
export function applyLegacyTheme(name: ThemeName): void {
  const next = themeColors[name];
  if (!next) return;
  // Mutate in place so existing `colors.xxx` references see new values.
  for (const key of Object.keys(next) as (keyof ThemeColors)[]) {
    (colors as unknown as Record<string, string>)[key] = next[key];
  }
  themeVersion += 1;
}

// Apply default immediately so first-paint module imports see white.
applyLegacyTheme('white');

/* -------------------------------------------------------------------------- */
/* Spacing, radii, elevation, type                                            */
/* -------------------------------------------------------------------------- */

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  huge: 48,
  section: 32,
} as const;

export const radii = {
  xs: 6,
  sm: 9,
  sm2: 8,
  md: 12,
  md2: 10,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/**
 * Control sizing tokens — touch targets, icon steps and select-row widths.
 * Additive to the ramp; existing components can opt into these values.
 */
export const control = {
  touchTargetMin: 44,
  selectRowWidth: 160,
  iconSm: 16,
  iconMd: 20,
  iconLg: 24,
} as const;

export const shadows = {
  none: {},
  sm: {
    shadowColor: '#0a1512',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  md: {
    shadowColor: '#0a1512',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  lg: {
    shadowColor: '#0a1512',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 8,
  },
  xl: {
    shadowColor: '#092116',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.28,
    shadowRadius: 32,
    elevation: 16,
  },
} as const;

/** Type ramp mirrored from the demo's `--fs-*` scale. */
export const fontSize = {
  label: 10.5,
  caption: 11,
  note: 13,
  small: 12.5,
  body: 14,
  h3: 16,
  h2: 19,
  h1: 26,
  display: 34,
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
} as const;

export const lineHeight = {
  tight: 1.15,
  snug: 1.35,
  normal: 1.55,
  relaxed: 1.7,
} as const;

// Re-export StyleSheet for consumers that historically imported it from here.
export { StyleSheet };
