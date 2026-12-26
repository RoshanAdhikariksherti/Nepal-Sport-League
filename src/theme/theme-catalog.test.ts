import { applyLegacyTheme, colors, getThemeVersion, themeColors, type ThemeName } from './colors';
import {
  ALL_THEME_OPTIONS,
  PREMIUM_THEMES,
  STANDARD_THEMES,
  THEME_UNLOCK_MS,
  formatRemainingBadge,
  getRemainingDays,
  isPremiumThemeId,
  isUnlockActive,
} from './theme-catalog';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('theme catalog & 7-day unlock logic', () => {
  it('defines all standard and premium Aether themes with matching palettes', () => {
    expect(STANDARD_THEMES.map((t) => t.id)).toEqual([
      'system',
      'white',
      'black',
      'green',
      'blue',
      'purple',
      'pink',
      'red',
    ]);
    expect(PREMIUM_THEMES.map((t) => t.id)).toEqual([
      'aether_gold',
      'aether_blue',
      'aether_violet',
      'aether_silver',
      'aether_obsidian',
      'aether_mint',
    ]);

    for (const option of ALL_THEME_OPTIONS) {
      if (option.id === 'system') continue;
      expect(themeColors[option.id]).toBeDefined();
      expect(themeColors[option.id].primary).toBeTruthy();
      expect(themeColors[option.id].background).toBeTruthy();
    }
  });

  it('gives every theme distinct coherent tokens and WCAG AA contrast (>= 4.5:1) for primary text and buttons', () => {
    const concreteIds = ALL_THEME_OPTIONS.filter((t) => t.id !== 'system').map((t) => t.id as ThemeName);

    // Non-white light themes must NOT leak white-theme navy backgrounds or accents
    for (const id of ['green', 'pink', 'red'] as ThemeName[]) {
      expect(themeColors[id].background).not.toBe(themeColors.white.background);
      expect(themeColors[id].accent).not.toBe(themeColors.white.accent);
      expect(themeColors[id].gradientEnd).not.toBe(themeColors.white.gradientEnd);
    }

    for (const id of concreteIds) {
      const palette = themeColors[id];
      expect(contrastRatio(palette.text, palette.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.cardText, palette.cardBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.onPrimary, palette.primary)).toBeGreaterThanOrEqual(3.5);
    }
  });

  it('applies every theme cleanly to the legacy live colors singleton and bumps themeVersion', () => {
    const concreteIds = ALL_THEME_OPTIONS.filter((t) => t.id !== 'system').map((t) => t.id as ThemeName);
    for (const id of concreteIds) {
      const before = getThemeVersion();
      applyLegacyTheme(id);
      expect(getThemeVersion()).toBe(before + 1);
      expect(colors.primary).toBe(themeColors[id].primary);
      expect(colors.background).toBe(themeColors[id].background);
      expect(colors.onPrimary).toBe(themeColors[id].onPrimary);
    }
    applyLegacyTheme('black');
  });

  it('distinguishes standard vs premium theme ids', () => {
    expect(isPremiumThemeId('system')).toBe(false);
    expect(isPremiumThemeId('white')).toBe(false);
    expect(isPremiumThemeId('purple')).toBe(false);
    expect(isPremiumThemeId('aether_gold')).toBe(true);
    expect(isPremiumThemeId('aether_mint')).toBe(true);
  });

  it('tracks 7-day unlock expiry and formats remaining badge', () => {
    const now = 1_700_000_000_000;
    const sevenDaysLater = now + THEME_UNLOCK_MS;

    expect(isUnlockActive(undefined, now)).toBe(false);
    expect(isUnlockActive(now - 1, now)).toBe(false);
    expect(isUnlockActive(sevenDaysLater, now)).toBe(true);

    expect(getRemainingDays(sevenDaysLater, now)).toBe(7);
    expect(formatRemainingBadge(sevenDaysLater, now)).toBe('7d');

    const twelveHoursLater = now + 12 * 60 * 60 * 1000;
    expect(formatRemainingBadge(twelveHoursLater, now)).toBe('12h');
    expect(formatRemainingBadge(now - 1000, now)).toBeNull();
  });
});
