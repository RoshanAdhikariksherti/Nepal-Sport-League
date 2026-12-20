import { StyleSheet } from 'react-native';

import {
  shadows,
  spacing,
  radii,
  fontWeight,
  themeColors,
  colors,
  getThemeVersion,
  type ThemeColors,
  type ThemeName,
} from './colors';

/** Shared visual treatment for tappable solid cards across screens and tabs. */
export function createCardStyle(c: Pick<ThemeColors, 'cardBg' | 'border' | 'primary'>) {
  return {
    backgroundColor: c.cardBg,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radii.lg,
    shadowColor: c.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 6,
  } as const;
}

/**
 * Solid card style factory — generates card styles based on theme colors.
 * Call this inside a component using useThemeColors().
 */
export function createGlassStyles(themeName: ThemeName = 'white') {
  const tc = themeColors[themeName];

  return StyleSheet.create({
    screenContainer: { flex: 1, backgroundColor: tc.cardBg },
    glassCard: {
      backgroundColor: tc.cardBg,
      borderWidth: 1,
      borderColor: tc.border,
      borderRadius: radii.lg,
      padding: spacing.base,
      marginBottom: spacing.md,
      ...shadows.xl,
    },
    glassCardSubtle: {
      backgroundColor: tc.cardSubtle,
      borderWidth: 1,
      borderColor: tc.border,
      borderRadius: radii.md,
      padding: spacing.md,
      marginBottom: spacing.md,
      ...shadows.sm,
    },
    glassPill: {
      backgroundColor: tc.cardSubtle,
      borderWidth: 1,
      borderColor: tc.border,
      borderRadius: radii.pill,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: spacing.base,
      backgroundColor: tc.cardBg,
      borderBottomWidth: 1,
      borderBottomColor: tc.border,
    },
    headerTitle: { color: tc.cardText, fontSize: 18, fontWeight: fontWeight.bold },
    content: { padding: spacing.base, paddingBottom: 32, flexGrow: 1 },
    card: {
      backgroundColor: tc.cardBg,
      borderWidth: 1,
      borderColor: tc.border,
      borderRadius: radii.md,
      padding: spacing.base,
      marginBottom: spacing.md,
      ...shadows.sm,
    },
    label: { color: tc.mutedText, fontSize: 11, marginBottom: spacing.xs },
    input: {
      backgroundColor: tc.cardSubtle,
      borderWidth: 1,
      borderColor: tc.border,
      color: tc.cardText,
      padding: spacing.md,
      borderRadius: radii.sm,
      marginBottom: spacing.lg,
    },
    primaryButton: {
      backgroundColor: tc.primary,
      padding: spacing.md,
      borderRadius: radii.md,
      alignItems: 'center',
    },
    primaryButtonText: { color: tc.onPrimary, fontWeight: fontWeight.bold },
    secondaryButton: {
      backgroundColor: tc.cardSubtle,
      borderWidth: 1,
      borderColor: tc.border,
      padding: spacing.md,
      borderRadius: radii.md,
      alignItems: 'center',
    },
    secondaryButtonText: { color: tc.cardText, fontWeight: fontWeight.bold },
    textPrimary: { color: tc.cardText },
    textAccent: { color: tc.textAccent, fontWeight: fontWeight.bold },
    textMuted: { color: tc.mutedText },
    textSecondary: { color: tc.textAccent },
    avatarText: { color: tc.primary, fontWeight: fontWeight.bold },
    divider: { height: 1, backgroundColor: tc.border, marginVertical: spacing.sm },
    sectionContainer: { padding: spacing.base },
  });
}

/* -------------------------------------------------------------------------- */
/* commonStyles — live proxy keyed on themeVersion                             */
/* -------------------------------------------------------------------------- */

type CommonStyles = ReturnType<typeof buildCommonStyles>;

function buildCommonStyles(c: ThemeColors) {
  return StyleSheet.create({
    screenContainer: {
      flex: 1,
      backgroundColor: c.background,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: 16,
    },
    headerTitle: {
      color: c.text,
      fontSize: 18,
      fontWeight: 'bold',
    },
    content: {
      padding: 16,
      paddingBottom: 32,
      flexGrow: 1,
    },
    loader: {
      marginTop: 32,
    },
    empty: {
      color: c.textMuted,
      textAlign: 'center',
      padding: 24,
    },
    card: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      padding: 16,
      marginBottom: 12,
      ...shadows.sm,
    },
    label: {
      color: c.textSecondary,
      fontSize: 13,
      marginBottom: 6,
    },
    input: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      color: c.text,
      padding: 12,
      borderRadius: 8,
      marginBottom: 16,
    },
    primaryButton: {
      backgroundColor: c.accent,
      padding: 14,
      borderRadius: 8,
      alignItems: 'center',
    },
    primaryButtonText: {
      color: c.onPrimary,
      fontWeight: 'bold',
    },
    avatarText: {
      color: c.accent,
      fontWeight: 'bold',
    },
  });
}

let cachedVersion = -1;
let cachedStyles: CommonStyles = buildCommonStyles(colors);

/**
 * Shared legacy styles. Property access is intercepted so the returned style
 * object always reflects the *current* theme — screens can keep using
 * `commonStyles.card` / `commonStyles.headerTitle` etc. and still switch
 * themes correctly (the ThemeProvider remount forces a re-render that reads
 * through this proxy).
 */
export const commonStyles: CommonStyles = new Proxy({} as CommonStyles, {
  get(_target, prop: string | symbol) {
    const version = getThemeVersion();
    if (version !== cachedVersion) {
      cachedVersion = version;
      cachedStyles = buildCommonStyles(colors);
    }
    return Reflect.get(cachedStyles, prop);
  },
  has(_target, prop) {
    const version = getThemeVersion();
    if (version !== cachedVersion) {
      cachedVersion = version;
      cachedStyles = buildCommonStyles(colors);
    }
    return Reflect.has(cachedStyles, prop);
  },
  ownKeys() {
    const version = getThemeVersion();
    if (version !== cachedVersion) {
      cachedVersion = version;
      cachedStyles = buildCommonStyles(colors);
    }
    return Reflect.ownKeys(cachedStyles);
  },
  getOwnPropertyDescriptor(_target, prop) {
    const version = getThemeVersion();
    if (version !== cachedVersion) {
      cachedVersion = version;
      cachedStyles = buildCommonStyles(colors);
    }
    return Reflect.getOwnPropertyDescriptor(cachedStyles, prop);
  },
});
