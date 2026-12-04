/**
 * Design tokens for the Nepal Sport League app — 6 Glassmorphic Themes.
 *
 * Themes: purple, red, blue, white (light), orange, black
 * Each theme is fully self-contained: all ThemeColors keys are defined
 * per-theme with values that match that theme's identity (dark glass
 * surfaces for dark themes, light surfaces for white).
 */

import { StyleSheet } from 'react-native';

/* -------------------------------------------------------------------------- */
/* Theme Definitions                                                           */
/* -------------------------------------------------------------------------- */

export type ThemeName = 'nsl' | 'purple' | 'red' | 'blue' | 'white' | 'orange' | 'black';

export interface ThemeColors {
  /* Primary colors */
  primary: string;
  primaryHover: string;
  secondary: string;

  /* Glow & effects */
  glow: string;
  glassBg: string;
  glassSubtle: string;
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
  | 'primary' | 'primaryHover' | 'secondary' | 'glow' | 'glassBg' | 'glassSubtle'
  | 'border' | 'phoneBorder' | 'textAccent' | 'cardText' | 'mutedText' | 'bgOverlay'
> & { isLight: boolean };

function buildTheme(base: ThemeBase): ThemeColors {
  const light = base.isLight;
  return {
    primary: base.primary,
    primaryHover: base.primaryHover,
    secondary: base.secondary,
    glow: base.glow,
    glassBg: base.glassBg,
    glassSubtle: base.glassSubtle,
    border: base.border,
    phoneBorder: base.phoneBorder,
    textAccent: base.textAccent,
    cardText: base.cardText,
    mutedText: base.mutedText,
    bgOverlay: base.bgOverlay,

    /* brand — theme-tinted emerald family kept for legacy gradient users */
    brand900: light ? '#062f22' : '#0b0714',
    brand800: light ? '#0a4530' : '#160d24',
    brand700: light ? '#07563d' : '#241238',
    brand600: base.primaryHover,
    brand500: base.primary,
    brand400: base.textAccent,
    brand300: base.textAccent,
    brand100: light ? 'rgba(6,47,34,0.10)' : 'rgba(255,255,255,0.12)',
    brand50: light ? 'rgba(6,47,34,0.05)' : 'rgba(255,255,255,0.06)',

    /* inks — light themes get real dark inks; dark themes get pale inks */
    ink900: light ? '#0e1a14' : '#FAF5FF',
    ink800: light ? '#17231d' : '#F5EDFC',
    ink700: light ? '#2c3a33' : '#D8CBE8',
    ink500: light ? '#55665d' : '#B5A4C8',
    ink400: light ? '#718078' : '#A78BFA',
    ink300: light ? '#93a29a' : '#8D7AA5',
    ink200: light ? '#c3cec7' : 'rgba(255,255,255,0.22)',
    ink100: light ? '#e2e9e4' : 'rgba(255,255,255,0.14)',
    ink50: light ? '#f0f4f1' : 'rgba(255,255,255,0.08)',

    /* surfaces */
    background: light ? '#E9EEF7' : '#0b0714',
    backgroundDeep: light ? '#DDE5F0' : '#08050e',
    surface: base.glassBg,
    surface2: light ? 'rgba(255,255,255,0.58)' : 'rgba(255,255,255,0.07)',
    surface3: light ? 'rgba(255,255,255,0.76)' : 'rgba(255,255,255,0.10)',
    elevated: base.glassBg,

    /* text */
    text: light ? '#0F172A' : base.cardText,
    textSecondary: light ? '#334155' : '#D8CBE8',
    textMuted: light ? '#475569' : base.mutedText,
    textFaint: light ? '#64748B' : '#8D7AA5',
    textInverse: '#ffffff',

    /* lines */
    borderStrong: base.border,
    divider: light ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.12)',

    /* semantic — consistent across themes so status colours stay readable */
    accent: base.primary,
    accentSoft: base.glassSubtle,
    success: light ? '#059669' : '#34D399',
    successSoft: light ? 'rgba(5,150,105,0.12)' : 'rgba(52,211,153,0.14)',
    warning: light ? '#D97706' : '#FBBF24',
    warningSoft: light ? 'rgba(217,119,6,0.12)' : 'rgba(251,191,36,0.14)',
    danger: light ? '#DC2626' : '#FB7185',
    dangerSoft: light ? 'rgba(220,38,38,0.10)' : 'rgba(251,113,133,0.14)',
    info: light ? '#2563EB' : '#60A5FA',
    infoSoft: light ? 'rgba(37,99,235,0.10)' : 'rgba(96,165,250,0.14)',
    live: light ? '#E11D48' : '#FB7185',

    /* gradients */
    gradientStart: light ? '#E9EEF7' : '#0b0714',
    gradientMid: light ? '#C7D2E5' : '#1c1230',
    gradientEnd: light ? '#94A3B8' : '#35165e',

    glass: base.glassBg,
    glassBorder: base.border,
    backgroundAlt: light ? '#DDE5F0' : '#100a1c',
    surfaceAlt: base.glassSubtle,
    surfaceMuted: light ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.06)',
    surfaceActive: light ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.10)',
    surfaceNeutral: light ? '#E2E8F0' : '#20172c',
    trackNeutral: light ? '#CBD5E1' : '#392b4c',
    accentDeep: base.primaryHover,
    accentDeepest: base.primary,
    accentEmerald: base.primary,
    accentGreen: base.textAccent,
    textSoft: light ? '#334155' : '#D8CBE8',
    textPlaceholder: light ? '#94A3B8' : '#8D7AA5',
    borderHairline: light ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.12)',
    borderMuted: light ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.18)',
    dangerText: light ? '#B91C1C' : '#FDA4AF',
    dangerDeep: light ? 'rgba(220,38,38,0.10)' : 'rgba(251,113,133,0.14)',
    dangerBorder: light ? 'rgba(220,38,38,0.30)' : 'rgba(251,113,133,0.35)',
    dangerSurface: light ? '#FEE2E2' : '#FB7185',
    warningAccent: light ? '#D97706' : '#FBBF24',
    mapBackground: light ? '#E8EFE5' : '#100a1c',
    mapText: light ? '#365342' : '#D8CBE8',
    mapSurface: light ? '#C5D0C8' : '#20172c',
    mapInk: light ? '#F2F6F0' : '#FAF5FF',
    stadiumSky: light ? '#d9f1ff' : '#172338',
    stadiumGlow: base.glow,
    black: '#000000',
    onAccentMuted: light ? 'rgba(14,26,20,0.6)' : 'rgba(250,245,255,0.72)',
    scrim: light ? 'rgba(9,33,22,0.45)' : 'rgba(5,3,10,0.62)',

    onPrimary: '#ffffff',
    primaryDark: base.primaryHover,
    primaryLight: base.glassSubtle,
    primarySoft: light ? 'rgba(37,99,235,0.08)' : 'rgba(255,255,255,0.06)',
  };
}

/* -------------------------------------------------------------------------- */
/* The 6 themes                                                                */
/* -------------------------------------------------------------------------- */

const themeColors: Record<ThemeName, ThemeColors> = {
  nsl: buildTheme({
    isLight: false,
    // NSL brand palette extracted from the logo: deep-navy crest, royal-blue
    // mountains, light-blue swoosh, white accents.
    primary: '#1D5FBF',
    primaryHover: '#0A2A5E',
    secondary: '#5FA8E8',
    glow: 'rgba(29, 95, 191, 0.45)',
    glassBg: 'rgba(10, 42, 94, 0.72)',
    glassSubtle: 'rgba(255, 255, 255, 0.07)',
    border: 'rgba(95, 168, 232, 0.35)',
    phoneBorder: 'rgba(95, 168, 232, 0.4)',
    textAccent: '#8FC1F0',
    cardText: '#F5F9FF',
    mutedText: '#7FA8D6',
    bgOverlay: 'linear-gradient(135deg, rgba(8, 34, 80, 0.92), rgba(4, 16, 40, 0.97))',
  }),
  purple: buildTheme({
    isLight: false,
    primary: '#A855F7',
    primaryHover: '#9333EA',
    secondary: '#EC4899',
    glow: 'rgba(168, 85, 247, 0.4)',
    glassBg: 'rgba(28, 18, 48, 0.72)',
    glassSubtle: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(168, 85, 247, 0.35)',
    phoneBorder: 'rgba(168, 85, 247, 0.4)',
    textAccent: '#E9D5FF',
    cardText: '#FAF5FF',
    mutedText: '#A78BFA',
    bgOverlay: 'linear-gradient(135deg, rgba(30, 10, 60, 0.88), rgba(10, 5, 25, 0.95))',
  }),
  red: buildTheme({
    isLight: false,
    primary: '#EF4444',
    primaryHover: '#DC2626',
    secondary: '#F97316',
    glow: 'rgba(239, 68, 68, 0.4)',
    glassBg: 'rgba(45, 18, 22, 0.72)',
    glassSubtle: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(239, 68, 68, 0.35)',
    phoneBorder: 'rgba(239, 68, 68, 0.4)',
    textAccent: '#FCA5A5',
    cardText: '#FEF2F2',
    mutedText: '#F87171',
    bgOverlay: 'linear-gradient(135deg, rgba(50, 10, 15, 0.88), rgba(20, 5, 8, 0.95))',
  }),
  blue: buildTheme({
    isLight: false,
    primary: '#06B6D4',
    primaryHover: '#0891B2',
    secondary: '#3B82F6',
    glow: 'rgba(6, 182, 212, 0.4)',
    glassBg: 'rgba(15, 32, 55, 0.72)',
    glassSubtle: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(6, 182, 212, 0.35)',
    phoneBorder: 'rgba(6, 182, 212, 0.4)',
    textAccent: '#67E8F9',
    cardText: '#ECFEFF',
    mutedText: '#38BDF8',
    bgOverlay: 'linear-gradient(135deg, rgba(8, 30, 55, 0.88), rgba(4, 15, 30, 0.95))',
  }),
  white: buildTheme({
    isLight: true,
    primary: '#2563EB',
    primaryHover: '#1D4ED8',
    secondary: '#0D9488',
    glow: 'rgba(255, 255, 255, 0.6)',
    glassBg: 'rgba(255, 255, 255, 0.72)',
    glassSubtle: 'rgba(37, 99, 235, 0.08)',
    border: 'rgba(15, 23, 42, 0.12)',
    phoneBorder: 'rgba(15, 23, 42, 0.2)',
    textAccent: '#1D4ED8',
    cardText: '#0F172A',
    mutedText: '#475569',
    bgOverlay: 'linear-gradient(135deg, rgba(225, 232, 245, 0.75), rgba(190, 205, 225, 0.85))',
  }),
  orange: buildTheme({
    isLight: false,
    primary: '#F97316',
    primaryHover: '#EA580C',
    secondary: '#EAB308',
    glow: 'rgba(249, 115, 22, 0.4)',
    glassBg: 'rgba(45, 25, 15, 0.72)',
    glassSubtle: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(249, 115, 22, 0.35)',
    phoneBorder: 'rgba(249, 115, 22, 0.4)',
    textAccent: '#FDBA74',
    cardText: '#FFF7ED',
    mutedText: '#FB923C',
    bgOverlay: 'linear-gradient(135deg, rgba(50, 25, 10, 0.88), rgba(25, 10, 5, 0.95))',
  }),
  black: buildTheme({
    isLight: false,
    primary: '#64748B',
    primaryHover: '#475569',
    secondary: '#0F172A',
    glow: 'rgba(255, 255, 255, 0.15)',
    glassBg: 'rgba(18, 20, 26, 0.76)',
    glassSubtle: 'rgba(255, 255, 255, 0.03)',
    border: 'rgba(255, 255, 255, 0.15)',
    phoneBorder: 'rgba(255, 255, 255, 0.25)',
    textAccent: '#E2E8F0',
    cardText: '#F8FAFC',
    mutedText: '#94A3B8',
    bgOverlay: 'linear-gradient(135deg, rgba(8, 10, 14, 0.96), rgba(2, 3, 5, 0.98))',
  }),
};

export { themeColors };

/* -------------------------------------------------------------------------- */
/* Legacy color palette (kept for backward compatibility)                     */
/* -------------------------------------------------------------------------- */

export const brand = {
  900: '#062f22',
  800: '#0a4530',
  700: '#07563d',
  600: '#087a52',
  500: '#0d9c68',
  400: '#37b987',
  300: '#7ad3ae',
  100: '#dff5e9',
  50: '#f0faf5',
} as const;

export const ink = {
  900: '#0e1a14',
  800: '#17231d',
  700: '#2c3a33',
  500: '#55665d',
  400: '#718078',
  300: '#93a29a',
  200: '#c3cec7',
  100: '#e2e9e4',
  50: '#f0f4f1',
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
export const colors: Palette = { ...themeColors.purple };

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
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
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
