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

export type ThemeName =
  | 'white'
  | 'black'
  | 'green'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'red'
  | 'aether_gold'
  | 'aether_blue'
  | 'aether_violet'
  | 'aether_silver'
  | 'aether_obsidian'
  | 'aether_mint';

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

  /* ---------------------------------------------------------------------- */
  /* Additional Standard Themes — complete coherent token sets              */
  /* ---------------------------------------------------------------------- */

  green: {
    ...buildTheme({
      isLight: true,
      primary: '#059669',
      primaryHover: '#047857',
      secondary: '#10B981',
      glow: 'rgba(16, 185, 129, 0.25)',
      cardBg: '#FFFFFF',
      cardSubtle: '#ECFDF5',
      border: '#BBF7D0',
      phoneBorder: 'rgba(6, 78, 59, 0.18)',
      textAccent: '#047857',
      cardText: '#064E3B',
      mutedText: '#3F6658',
      bgOverlay: 'linear-gradient(135deg, rgba(240, 253, 244, 0.94), rgba(209, 250, 229, 0.92))',
    }),
    brand900: '#022C22',
    brand800: '#064E3B',
    brand700: '#065F46',
    brand600: '#047857',
    brand500: '#059669',
    brand400: '#10B981',
    brand300: '#34D399',
    brand100: '#D1FAE5',
    brand50: '#ECFDF5',
    ink900: '#064E3B',
    ink800: '#0F5132',
    ink700: '#1F5C48',
    ink500: '#3F6658',
    ink400: '#5A7D70',
    ink300: '#8AB0A0',
    ink200: '#BBF7D0',
    ink100: '#DCFCE7',
    ink50: '#F0FDF4',
    background: '#F0FDF4',
    backgroundDeep: '#DCFCE7',
    backgroundAlt: '#E6F9EE',
    surface: '#FFFFFF',
    surface2: '#ECFDF5',
    surface3: '#FFFFFF',
    elevated: '#FFFFFF',
    surfaceAlt: '#ECFDF5',
    surfaceNeutral: '#DCFCE7',
    trackNeutral: '#BBF7D0',
    text: '#064E3B',
    textSecondary: '#2F5D4E',
    textMuted: '#3F6658',
    textSoft: '#3F6658',
    textFaint: '#5A7D70',
    textPlaceholder: '#5A7D70',
    divider: 'rgba(6, 78, 59, 0.12)',
    borderHairline: 'rgba(6, 78, 59, 0.10)',
    borderMuted: 'rgba(6, 78, 59, 0.18)',
    accent: '#059669',
    accentSoft: '#D1FAE5',
    accentDeep: '#047857',
    accentDeepest: '#065F46',
    primarySoft: 'rgba(5, 150, 105, 0.10)',
    gradientStart: '#F0FDF4',
    gradientMid: '#DCFCE7',
    gradientEnd: '#A7F3D0',
    mapBackground: '#DCFCE7',
    mapText: '#064E3B',
    mapSurface: '#BBF7D0',
    mapInk: '#F0FDF4',
    stadiumSky: '#D1FAE5',
    scrim: 'rgba(2, 44, 34, 0.45)',
    onAccentMuted: 'rgba(6, 78, 59, 0.65)',
  },

  blue: {
    ...buildTheme({
      isLight: true,
      primary: '#1D4ED8',
      primaryHover: '#1E40AF',
      secondary: '#3B82F6',
      glow: 'rgba(59, 130, 246, 0.25)',
      cardBg: '#FFFFFF',
      cardSubtle: '#EFF6FF',
      border: '#BFDBFE',
      phoneBorder: 'rgba(30, 58, 138, 0.18)',
      textAccent: '#1D4ED8',
      cardText: '#172554',
      mutedText: '#475D85',
      bgOverlay: 'linear-gradient(135deg, rgba(239, 246, 255, 0.94), rgba(219, 234, 254, 0.92))',
    }),
    brand900: '#172554',
    brand800: '#1E3A8A',
    brand700: '#1E40AF',
    brand600: '#1D4ED8',
    brand500: '#2563EB',
    brand400: '#3B82F6',
    brand300: '#60A5FA',
    brand100: '#DBEAFE',
    brand50: '#EFF6FF',
    ink900: '#172554',
    ink800: '#1E3A8A',
    ink700: '#2E4C80',
    ink500: '#475D85',
    ink400: '#6479A0',
    ink300: '#93A9CE',
    ink200: '#BFDBFE',
    ink100: '#DBEAFE',
    ink50: '#EFF6FF',
    background: '#EFF6FF',
    backgroundDeep: '#DBEAFE',
    backgroundAlt: '#E6F0FF',
    surface: '#FFFFFF',
    surface2: '#EFF6FF',
    surface3: '#FFFFFF',
    elevated: '#FFFFFF',
    surfaceAlt: '#EFF6FF',
    surfaceNeutral: '#DBEAFE',
    trackNeutral: '#BFDBFE',
    text: '#172554',
    textSecondary: '#365080',
    textMuted: '#475D85',
    textSoft: '#475D85',
    textFaint: '#6479A0',
    textPlaceholder: '#6479A0',
    divider: 'rgba(23, 37, 84, 0.12)',
    borderHairline: 'rgba(23, 37, 84, 0.10)',
    borderMuted: 'rgba(23, 37, 84, 0.18)',
    accent: '#2563EB',
    accentSoft: '#DBEAFE',
    accentDeep: '#1E40AF',
    accentDeepest: '#1E3A8A',
    primarySoft: 'rgba(29, 78, 216, 0.10)',
    gradientStart: '#EFF6FF',
    gradientMid: '#DBEAFE',
    gradientEnd: '#BFDBFE',
    mapBackground: '#DBEAFE',
    mapText: '#172554',
    mapSurface: '#BFDBFE',
    mapInk: '#EFF6FF',
    stadiumSky: '#DBEAFE',
    scrim: 'rgba(23, 37, 84, 0.45)',
    onAccentMuted: 'rgba(23, 37, 84, 0.65)',
  },

  pink: {
    ...buildTheme({
      isLight: true,
      primary: '#BE185D',
      primaryHover: '#9D174D',
      secondary: '#EC4899',
      glow: 'rgba(236, 72, 153, 0.24)',
      cardBg: '#FFFFFF',
      cardSubtle: '#FDF2F8',
      border: '#FBCFE8',
      phoneBorder: 'rgba(131, 24, 67, 0.18)',
      textAccent: '#BE185D',
      cardText: '#500724',
      mutedText: '#7A4960',
      bgOverlay: 'linear-gradient(135deg, rgba(253, 242, 248, 0.94), rgba(252, 231, 243, 0.92))',
    }),
    brand900: '#500724',
    brand800: '#831843',
    brand700: '#9D174D',
    brand600: '#BE185D',
    brand500: '#DB2777',
    brand400: '#EC4899',
    brand300: '#F472B6',
    brand100: '#FCE7F3',
    brand50: '#FDF2F8',
    ink900: '#500724',
    ink800: '#6D1438',
    ink700: '#7E2A4D',
    ink500: '#7A4960',
    ink400: '#93657B',
    ink300: '#C29AB0',
    ink200: '#FBCFE8',
    ink100: '#FCE7F3',
    ink50: '#FDF2F8',
    background: '#FDF2F8',
    backgroundDeep: '#FCE7F3',
    backgroundAlt: '#FDE8F3',
    surface: '#FFFFFF',
    surface2: '#FDF2F8',
    surface3: '#FFFFFF',
    elevated: '#FFFFFF',
    surfaceAlt: '#FDF2F8',
    surfaceNeutral: '#FCE7F3',
    trackNeutral: '#FBCFE8',
    text: '#500724',
    textSecondary: '#7A3554',
    textMuted: '#7A4960',
    textSoft: '#7A4960',
    textFaint: '#93657B',
    textPlaceholder: '#93657B',
    divider: 'rgba(80, 7, 36, 0.12)',
    borderHairline: 'rgba(80, 7, 36, 0.10)',
    borderMuted: 'rgba(80, 7, 36, 0.18)',
    accent: '#BE185D',
    accentSoft: '#FCE7F3',
    accentDeep: '#9D174D',
    accentDeepest: '#831843',
    primarySoft: 'rgba(190, 24, 93, 0.10)',
    gradientStart: '#FDF2F8',
    gradientMid: '#FCE7F3',
    gradientEnd: '#FBCFE8',
    mapBackground: '#FCE7F3',
    mapText: '#500724',
    mapSurface: '#FBCFE8',
    mapInk: '#FDF2F8',
    stadiumSky: '#FCE7F3',
    scrim: 'rgba(80, 7, 36, 0.45)',
    onAccentMuted: 'rgba(80, 7, 36, 0.65)',
  },

  red: {
    ...buildTheme({
      isLight: true,
      primary: '#B91C1C',
      primaryHover: '#991B1B',
      secondary: '#EF4444',
      glow: 'rgba(239, 68, 68, 0.24)',
      cardBg: '#FFFFFF',
      cardSubtle: '#FEF2F2',
      border: '#FECACA',
      phoneBorder: 'rgba(127, 29, 29, 0.18)',
      textAccent: '#B91C1C',
      cardText: '#450A0A',
      mutedText: '#7A4B4B',
      bgOverlay: 'linear-gradient(135deg, rgba(254, 242, 242, 0.94), rgba(254, 226, 226, 0.92))',
    }),
    brand900: '#450A0A',
    brand800: '#7F1D1D',
    brand700: '#991B1B',
    brand600: '#B91C1C',
    brand500: '#DC2626',
    brand400: '#EF4444',
    brand300: '#F87171',
    brand100: '#FEE2E2',
    brand50: '#FEF2F2',
    ink900: '#450A0A',
    ink800: '#6B1A1A',
    ink700: '#7F2B2B',
    ink500: '#7A4B4B',
    ink400: '#946565',
    ink300: '#C49A9A',
    ink200: '#FECACA',
    ink100: '#FEE2E2',
    ink50: '#FEF2F2',
    background: '#FEF2F2',
    backgroundDeep: '#FEE2E2',
    backgroundAlt: '#FDE8E8',
    surface: '#FFFFFF',
    surface2: '#FEF2F2',
    surface3: '#FFFFFF',
    elevated: '#FFFFFF',
    surfaceAlt: '#FEF2F2',
    surfaceNeutral: '#FEE2E2',
    trackNeutral: '#FECACA',
    text: '#450A0A',
    textSecondary: '#7A2E2E',
    textMuted: '#7A4B4B',
    textSoft: '#7A4B4B',
    textFaint: '#946565',
    textPlaceholder: '#946565',
    divider: 'rgba(69, 10, 10, 0.12)',
    borderHairline: 'rgba(69, 10, 10, 0.10)',
    borderMuted: 'rgba(69, 10, 10, 0.18)',
    accent: '#B91C1C',
    accentSoft: '#FEE2E2',
    accentDeep: '#991B1B',
    accentDeepest: '#7F1D1D',
    primarySoft: 'rgba(185, 28, 28, 0.10)',
    gradientStart: '#FEF2F2',
    gradientMid: '#FEE2E2',
    gradientEnd: '#FECACA',
    mapBackground: '#FEE2E2',
    mapText: '#450A0A',
    mapSurface: '#FECACA',
    mapInk: '#FEF2F2',
    stadiumSky: '#FEE2E2',
    scrim: 'rgba(69, 10, 10, 0.45)',
    onAccentMuted: 'rgba(69, 10, 10, 0.65)',
  },

  /* ---------------------------------------------------------------------- */
  /* Premium Aether Themes (7-day unlock via rewarded video ad)             */
  /* ---------------------------------------------------------------------- */

  aether_gold: {
    ...buildTheme({
      isLight: false,
      primary: '#EAB308',
      primaryHover: '#CA8A04',
      secondary: '#FACC15',
      glow: 'rgba(234, 179, 8, 0.34)',
      cardBg: '#17140D',
      cardSubtle: '#221D11',
      border: '#3D321B',
      phoneBorder: 'rgba(234, 179, 8, 0.3)',
      textAccent: '#FDE047',
      cardText: '#FEF9E7',
      mutedText: '#B5A684',
      bgOverlay: 'linear-gradient(135deg, rgba(13, 11, 7, 0.97), rgba(34, 29, 17, 0.98))',
    }),
    brand900: '#0D0B07',
    brand800: '#17140D',
    brand700: '#221D11',
    brand600: '#CA8A04',
    brand500: '#EAB308',
    brand400: '#FACC15',
    brand300: '#FDE047',
    brand100: 'rgba(234, 179, 8, 0.18)',
    brand50: 'rgba(234, 179, 8, 0.09)',
    ink900: '#FEF9E7',
    ink800: '#E5D8B3',
    ink700: '#D6C7A1',
    ink500: '#B5A684',
    ink400: '#9A8C6D',
    ink300: '#6F644B',
    ink200: '#3D321B',
    ink100: '#2A2213',
    ink50: '#17140D',
    background: '#0D0B07',
    backgroundDeep: '#0D0B07',
    backgroundAlt: '#120F0A',
    surface: '#17140D',
    surface2: '#120F0A',
    surface3: '#221D11',
    elevated: '#221D11',
    surfaceAlt: '#221D11',
    surfaceNeutral: '#2A2213',
    surfaceMuted: 'rgba(254, 249, 231, 0.05)',
    surfaceActive: 'rgba(234, 179, 8, 0.18)',
    trackNeutral: '#332A18',
    text: '#FEF9E7',
    textSecondary: '#D6C7A1',
    textMuted: '#B5A684',
    textSoft: '#D6C7A1',
    textFaint: '#85785C',
    textPlaceholder: '#85785C',
    textInverse: '#0D0B07',
    divider: 'rgba(254, 249, 231, 0.10)',
    borderHairline: '#2A2213',
    borderMuted: 'rgba(61, 50, 27, 0.85)',
    accent: '#FACC15',
    accentSoft: 'rgba(234, 179, 8, 0.16)',
    accentDeep: '#CA8A04',
    accentDeepest: '#EAB308',
    primarySoft: 'rgba(234, 179, 8, 0.14)',
    onPrimary: '#1A1404',
    gradientStart: '#0D0B07',
    gradientMid: '#17140D',
    gradientEnd: '#2A220F',
    glass: '#17140D',
    glassBorder: '#3D321B',
    mapBackground: '#0D0B07',
    mapSurface: '#17140D',
    stadiumSky: '#120F0A',
    scrim: 'rgba(13, 11, 7, 0.74)',
  },

  aether_blue: {
    ...buildTheme({
      isLight: false,
      primary: '#2563EB',
      primaryHover: '#1D4ED8',
      secondary: '#60A5FA',
      glow: 'rgba(59, 130, 246, 0.36)',
      cardBg: '#0E1525',
      cardSubtle: '#152038',
      border: '#24365C',
      phoneBorder: 'rgba(59, 130, 246, 0.3)',
      textAccent: '#93C5FD',
      cardText: '#F0F6FF',
      mutedText: '#97AED1',
      bgOverlay: 'linear-gradient(135deg, rgba(7, 12, 24, 0.97), rgba(21, 32, 56, 0.98))',
    }),
    brand900: '#070C18',
    brand800: '#0E1525',
    brand700: '#152038',
    brand600: '#1D4ED8',
    brand500: '#2563EB',
    brand400: '#60A5FA',
    brand300: '#93C5FD',
    brand100: 'rgba(59, 130, 246, 0.18)',
    brand50: 'rgba(59, 130, 246, 0.09)',
    ink900: '#F0F6FF',
    ink800: '#C8D9F2',
    ink700: '#B5C8E6',
    ink500: '#97AED1',
    ink400: '#7B93BA',
    ink300: '#53688A',
    ink200: '#24365C',
    ink100: '#1B2845',
    ink50: '#0E1525',
    background: '#070C18',
    backgroundDeep: '#070C18',
    backgroundAlt: '#0B111E',
    surface: '#0E1525',
    surface2: '#0B111E',
    surface3: '#152038',
    elevated: '#152038',
    surfaceAlt: '#152038',
    surfaceNeutral: '#1B2845',
    surfaceMuted: 'rgba(240, 246, 255, 0.05)',
    surfaceActive: 'rgba(59, 130, 246, 0.20)',
    trackNeutral: '#223254',
    text: '#F0F6FF',
    textSecondary: '#B5C8E6',
    textMuted: '#97AED1',
    textSoft: '#B5C8E6',
    textFaint: '#6B82A6',
    textPlaceholder: '#6B82A6',
    textInverse: '#070C18',
    divider: 'rgba(240, 246, 255, 0.10)',
    borderHairline: '#1B2845',
    borderMuted: 'rgba(36, 54, 92, 0.85)',
    accent: '#60A5FA',
    accentSoft: 'rgba(59, 130, 246, 0.18)',
    accentDeep: '#1D4ED8',
    accentDeepest: '#2563EB',
    primarySoft: 'rgba(59, 130, 246, 0.16)',
    onPrimary: '#FFFFFF',
    gradientStart: '#070C18',
    gradientMid: '#0E1525',
    gradientEnd: '#13264A',
    glass: '#0E1525',
    glassBorder: '#24365C',
    mapBackground: '#070C18',
    mapSurface: '#0E1525',
    stadiumSky: '#0B111E',
    scrim: 'rgba(7, 12, 24, 0.74)',
  },

  aether_violet: {
    ...buildTheme({
      isLight: false,
      primary: '#9333EA',
      primaryHover: '#7E22CE',
      secondary: '#C084FC',
      glow: 'rgba(168, 85, 247, 0.38)',
      cardBg: '#160F24',
      cardSubtle: '#211636',
      border: '#3C2860',
      phoneBorder: 'rgba(168, 85, 247, 0.34)',
      textAccent: '#D8B4FE',
      cardText: '#FAF5FF',
      mutedText: '#B29ECC',
      bgOverlay: 'linear-gradient(135deg, rgba(11, 7, 20, 0.97), rgba(33, 22, 54, 0.98))',
    }),
    brand900: '#0B0714',
    brand800: '#160F24',
    brand700: '#211636',
    brand600: '#7E22CE',
    brand500: '#9333EA',
    brand400: '#C084FC',
    brand300: '#D8B4FE',
    brand100: 'rgba(168, 85, 247, 0.18)',
    brand50: 'rgba(168, 85, 247, 0.09)',
    ink900: '#FAF5FF',
    ink800: '#DECFF5',
    ink700: '#CBB8E6',
    ink500: '#B29ECC',
    ink400: '#937DB0',
    ink300: '#65527D',
    ink200: '#3C2860',
    ink100: '#281B40',
    ink50: '#160F24',
    background: '#0B0714',
    backgroundDeep: '#0B0714',
    backgroundAlt: '#110B1C',
    surface: '#160F24',
    surface2: '#110B1C',
    surface3: '#211636',
    elevated: '#211636',
    surfaceAlt: '#211636',
    surfaceNeutral: '#281B40',
    surfaceMuted: 'rgba(250, 245, 255, 0.05)',
    surfaceActive: 'rgba(168, 85, 247, 0.20)',
    trackNeutral: '#32224F',
    text: '#FAF5FF',
    textSecondary: '#CBB8E6',
    textMuted: '#B29ECC',
    textSoft: '#CBB8E6',
    textFaint: '#7D6A96',
    textPlaceholder: '#7D6A96',
    textInverse: '#0B0714',
    divider: 'rgba(250, 245, 255, 0.10)',
    borderHairline: '#281B40',
    borderMuted: 'rgba(60, 40, 96, 0.85)',
    accent: '#C084FC',
    accentSoft: 'rgba(168, 85, 247, 0.18)',
    accentDeep: '#7E22CE',
    accentDeepest: '#9333EA',
    primarySoft: 'rgba(168, 85, 247, 0.16)',
    onPrimary: '#FFFFFF',
    gradientStart: '#0B0714',
    gradientMid: '#160F24',
    gradientEnd: '#2B174D',
    glass: '#160F24',
    glassBorder: '#3C2860',
    mapBackground: '#0B0714',
    mapSurface: '#160F24',
    stadiumSky: '#110B1C',
    scrim: 'rgba(11, 7, 20, 0.74)',
  },

  aether_silver: {
    ...buildTheme({
      isLight: true,
      primary: '#475569',
      primaryHover: '#334155',
      secondary: '#64748B',
      glow: 'rgba(148, 163, 184, 0.34)',
      cardBg: '#FFFFFF',
      cardSubtle: '#F1F5F9',
      border: '#CBD5E1',
      phoneBorder: 'rgba(71, 85, 105, 0.2)',
      textAccent: '#334155',
      cardText: '#0F172A',
      mutedText: '#475569',
      bgOverlay: 'linear-gradient(135deg, rgba(248, 250, 252, 0.96), rgba(226, 232, 240, 0.95))',
    }),
    brand900: '#0F172A',
    brand800: '#1E293B',
    brand700: '#334155',
    brand600: '#334155',
    brand500: '#475569',
    brand400: '#64748B',
    brand300: '#94A3B8',
    brand100: '#E2E8F0',
    brand50: '#F1F5F9',
    ink900: '#0F172A',
    ink800: '#1E293B',
    ink700: '#334155',
    ink500: '#475569',
    ink400: '#64748B',
    ink300: '#94A3B8',
    ink200: '#CBD5E1',
    ink100: '#E2E8F0',
    ink50: '#F1F5F9',
    background: '#F1F5F9',
    backgroundDeep: '#E2E8F0',
    backgroundAlt: '#E9EEF5',
    surface: '#FFFFFF',
    surface2: '#F8FAFC',
    surface3: '#FFFFFF',
    elevated: '#FFFFFF',
    surfaceAlt: '#F1F5F9',
    surfaceNeutral: '#E2E8F0',
    trackNeutral: '#CBD5E1',
    text: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#475569',
    textSoft: '#475569',
    textFaint: '#64748B',
    textPlaceholder: '#64748B',
    divider: 'rgba(15, 23, 42, 0.10)',
    borderHairline: 'rgba(15, 23, 42, 0.08)',
    borderMuted: 'rgba(15, 23, 42, 0.16)',
    accent: '#475569',
    accentSoft: 'rgba(100, 116, 139, 0.14)',
    accentDeep: '#334155',
    accentDeepest: '#1E293B',
    primarySoft: 'rgba(71, 85, 105, 0.10)',
    onPrimary: '#FFFFFF',
    gradientStart: '#F8FAFC',
    gradientMid: '#EEF2F6',
    gradientEnd: '#DCE3EC',
    glass: 'rgba(255, 255, 255, 0.92)',
    glassBorder: '#CBD5E1',
    mapBackground: '#E2E8F0',
    mapText: '#0F172A',
    mapSurface: '#CBD5E1',
    mapInk: '#F8FAFC',
    stadiumSky: '#E2E8F0',
    scrim: 'rgba(15, 23, 42, 0.45)',
    onAccentMuted: 'rgba(15, 23, 42, 0.65)',
  },

  aether_obsidian: {
    ...buildTheme({
      isLight: false,
      primary: '#E5E7EB',
      primaryHover: '#D1D5DB',
      secondary: '#9CA3AF',
      glow: 'rgba(229, 231, 235, 0.18)',
      cardBg: '#0F0F12',
      cardSubtle: '#18181D',
      border: '#27272E',
      phoneBorder: 'rgba(255, 255, 255, 0.16)',
      textAccent: '#F3F4F6',
      cardText: '#FAFAFA',
      mutedText: '#9C9CA8',
      bgOverlay: 'linear-gradient(135deg, rgba(5, 5, 7, 0.98), rgba(18, 18, 22, 0.99))',
    }),
    brand900: '#050507',
    brand800: '#0F0F12',
    brand700: '#18181D',
    brand600: '#D1D5DB',
    brand500: '#E5E7EB',
    brand400: '#F3F4F6',
    brand300: '#FFFFFF',
    brand100: 'rgba(229, 231, 235, 0.14)',
    brand50: 'rgba(229, 231, 235, 0.07)',
    ink900: '#FAFAFA',
    ink800: '#D4D4DC',
    ink700: '#C4C4CC',
    ink500: '#9C9CA8',
    ink400: '#7C7C88',
    ink300: '#5A5A64',
    ink200: '#27272E',
    ink100: '#1D1D24',
    ink50: '#0F0F12',
    background: '#050507',
    backgroundDeep: '#050507',
    backgroundAlt: '#0A0A0D',
    surface: '#0F0F12',
    surface2: '#0A0A0D',
    surface3: '#18181D',
    elevated: '#18181D',
    surfaceAlt: '#18181D',
    surfaceNeutral: '#1D1D24',
    surfaceMuted: 'rgba(255, 255, 255, 0.05)',
    surfaceActive: 'rgba(255, 255, 255, 0.12)',
    trackNeutral: '#27272E',
    text: '#FAFAFA',
    textSecondary: '#C4C4CC',
    textMuted: '#9C9CA8',
    textSoft: '#C4C4CC',
    textFaint: '#72727D',
    textPlaceholder: '#72727D',
    textInverse: '#09090B',
    divider: 'rgba(255, 255, 255, 0.10)',
    borderHairline: '#1D1D24',
    borderMuted: 'rgba(39, 39, 46, 0.90)',
    accent: '#D4D4D8',
    accentSoft: 'rgba(255, 255, 255, 0.08)',
    accentDeep: '#D1D5DB',
    accentDeepest: '#FAFAFA',
    primarySoft: 'rgba(229, 231, 235, 0.10)',
    onPrimary: '#09090B',
    gradientStart: '#050507',
    gradientMid: '#0F0F12',
    gradientEnd: '#1A1A22',
    glass: '#0F0F12',
    glassBorder: '#27272E',
    mapBackground: '#050507',
    mapSurface: '#0F0F12',
    stadiumSky: '#0A0A0D',
    scrim: 'rgba(5, 5, 7, 0.78)',
  },

  aether_mint: {
    ...buildTheme({
      isLight: false,
      primary: '#34D399',
      primaryHover: '#10B981',
      secondary: '#6EE7B7',
      glow: 'rgba(52, 211, 153, 0.34)',
      cardBg: '#0B1714',
      cardSubtle: '#11241F',
      border: '#1F3F36',
      phoneBorder: 'rgba(52, 211, 153, 0.28)',
      textAccent: '#6EE7B7',
      cardText: '#ECFDF5',
      mutedText: '#8CB8AA',
      bgOverlay: 'linear-gradient(135deg, rgba(6, 15, 13, 0.97), rgba(17, 36, 31, 0.98))',
    }),
    brand900: '#060F0D',
    brand800: '#0B1714',
    brand700: '#11241F',
    brand600: '#10B981',
    brand500: '#34D399',
    brand400: '#6EE7B7',
    brand300: '#A7F3D0',
    brand100: 'rgba(52, 211, 153, 0.18)',
    brand50: 'rgba(52, 211, 153, 0.09)',
    ink900: '#ECFDF5',
    ink800: '#BFE6DA',
    ink700: '#A7D3C5',
    ink500: '#8CB8AA',
    ink400: '#6B998B',
    ink300: '#4A6E63',
    ink200: '#1F3F36',
    ink100: '#173029',
    ink50: '#0B1714',
    background: '#060F0D',
    backgroundDeep: '#060F0D',
    backgroundAlt: '#081210',
    surface: '#0B1714',
    surface2: '#081210',
    surface3: '#11241F',
    elevated: '#11241F',
    surfaceAlt: '#11241F',
    surfaceNeutral: '#173029',
    surfaceMuted: 'rgba(236, 253, 245, 0.05)',
    surfaceActive: 'rgba(52, 211, 153, 0.18)',
    trackNeutral: '#1F3F36',
    text: '#ECFDF5',
    textSecondary: '#A7D3C5',
    textMuted: '#8CB8AA',
    textSoft: '#A7D3C5',
    textFaint: '#5E8579',
    textPlaceholder: '#5E8579',
    textInverse: '#052E1E',
    divider: 'rgba(236, 253, 245, 0.10)',
    borderHairline: '#173029',
    borderMuted: 'rgba(31, 63, 54, 0.85)',
    accent: '#34D399',
    accentSoft: 'rgba(52, 211, 153, 0.16)',
    accentDeep: '#10B981',
    accentDeepest: '#34D399',
    primarySoft: 'rgba(52, 211, 153, 0.14)',
    onPrimary: '#052E1E',
    gradientStart: '#060F0D',
    gradientMid: '#0B1714',
    gradientEnd: '#112D25',
    glass: '#0B1714',
    glassBorder: '#1F3F36',
    mapBackground: '#060F0D',
    mapSurface: '#0B1714',
    stadiumSky: '#081210',
    scrim: 'rgba(6, 15, 13, 0.74)',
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

// Apply default immediately so first-paint module imports match ThemeContext DEFAULT_THEME ('black').
applyLegacyTheme('black');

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
