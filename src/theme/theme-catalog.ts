import type { ThemeName } from './colors';

export type ThemePreference = 'system' | ThemeName;

export type ThemeCatalogItem = {
  id: ThemePreference;
  name: string;
  nameNe: string;
  shortName: string;
  shortNameNe: string;
  icon: string;
  /** Square icon badge background color matching the Appearance picker style. */
  iconBg: string;
  iconColor: string;
  /** Border color shown when selected. */
  accentBorder: string;
  isPremium: boolean;
  isLight: boolean;
  tagline: string;
  taglineNe: string;
};

export const THEME_UNLOCK_DAYS = 7;
export const THEME_UNLOCK_MS = THEME_UNLOCK_DAYS * 24 * 60 * 60 * 1000;

export const STANDARD_THEMES: ThemeCatalogItem[] = [
  {
    id: 'system',
    name: 'System',
    nameNe: 'सिस्टम',
    shortName: 'System',
    shortNameNe: 'सिस्टम',
    icon: 'phone-portrait-outline',
    iconBg: '#466153',
    iconColor: '#FFFFFF',
    accentBorder: '#334E41',
    isPremium: false,
    isLight: true,
    tagline: 'Match device theme',
    taglineNe: 'डिभाइस अनुसार',
  },
  {
    id: 'white',
    name: 'Light',
    nameNe: 'हल्का',
    shortName: 'Light',
    shortNameNe: 'हल्का',
    icon: 'sunny',
    iconBg: '#1D4140',
    iconColor: '#FFFFFF',
    accentBorder: '#0A3068',
    isPremium: false,
    isLight: true,
    tagline: 'Royal navy light',
    taglineNe: 'रोयल नेभी हल्का',
  },
  {
    id: 'black',
    name: 'Dark',
    nameNe: 'अँध्यारो',
    shortName: 'Dark',
    shortNameNe: 'अँध्यारो',
    icon: 'moon',
    iconBg: '#7C8A8B',
    iconColor: '#FFFFFF',
    accentBorder: '#475569',
    isPremium: false,
    isLight: false,
    tagline: 'Classic monochrome',
    taglineNe: 'क्लासिक मोनोक्रोम',
  },
  {
    id: 'green',
    name: 'Green',
    nameNe: 'हरियो',
    shortName: 'Green',
    shortNameNe: 'हरियो',
    icon: 'leaf',
    iconBg: '#10B981',
    iconColor: '#FFFFFF',
    accentBorder: '#059669',
    isPremium: false,
    isLight: true,
    tagline: 'Emerald pitch',
    taglineNe: 'हरियो मैदान',
  },
  {
    id: 'blue',
    name: 'Blue',
    nameNe: 'निलो',
    shortName: 'Blue',
    shortNameNe: 'निलो',
    icon: 'water',
    iconBg: '#1B4973',
    iconColor: '#FFFFFF',
    accentBorder: '#1D4ED8',
    isPremium: false,
    isLight: true,
    tagline: 'Ocean royal blue',
    taglineNe: 'ओसन रोयल निलो',
  },
  {
    id: 'purple',
    name: 'Purple',
    nameNe: 'बैजनी',
    shortName: 'Purple',
    shortNameNe: 'बैजनी',
    icon: 'sparkles',
    iconBg: '#7C3AED',
    iconColor: '#FFFFFF',
    accentBorder: '#713BEE',
    isPremium: false,
    isLight: false,
    tagline: 'Luxury royal dark',
    taglineNe: 'लक्जरी बैजनी डार्क',
  },
  {
    id: 'pink',
    name: 'Pink',
    nameNe: 'गुलाबी',
    shortName: 'Pink',
    shortNameNe: 'गुलाबी',
    icon: 'heart',
    iconBg: '#F472B6',
    iconColor: '#FFFFFF',
    accentBorder: '#DB2777',
    isPremium: false,
    isLight: true,
    tagline: 'Rose quartz energy',
    taglineNe: 'रोज क्वार्ट्ज',
  },
  {
    id: 'red',
    name: 'Red',
    nameNe: 'रातो',
    shortName: 'Red',
    shortNameNe: 'रातो',
    icon: 'flame',
    iconBg: '#EF4444',
    iconColor: '#FFFFFF',
    accentBorder: '#DC2626',
    isPremium: false,
    isLight: true,
    tagline: 'Crimson arena',
    taglineNe: 'क्रिमसन एरिना',
  },
];

export const PREMIUM_THEMES: ThemeCatalogItem[] = [
  {
    id: 'aether_gold',
    name: 'Aether Gold',
    nameNe: 'इथर गोल्ड',
    shortName: 'Aether Gold',
    shortNameNe: 'इथर गोल्ड',
    icon: 'star',
    iconBg: '#D4A72C',
    iconColor: '#FFFFFF',
    accentBorder: '#EAB308',
    isPremium: true,
    isLight: false,
    tagline: 'Championship gold dark',
    taglineNe: 'च्याम्पियनसिप गोल्ड',
  },
  {
    id: 'aether_blue',
    name: 'Aether Blue',
    nameNe: 'इथर ब्लु',
    shortName: 'Aether Blue',
    shortNameNe: 'इथर ब्लु',
    icon: 'rocket',
    iconBg: '#3B82F6',
    iconColor: '#FFFFFF',
    accentBorder: '#3B82F6',
    isPremium: true,
    isLight: false,
    tagline: 'Electric cobalt night',
    taglineNe: 'इलेक्ट्रिक कोबाल्ट',
  },
  {
    id: 'aether_violet',
    name: 'Aether Violet',
    nameNe: 'इथर भायोलेट',
    shortName: 'Aether Violet',
    shortNameNe: 'इथर भायोलेट',
    icon: 'flash',
    iconBg: '#A855F7',
    iconColor: '#FFFFFF',
    accentBorder: '#A855F7',
    isPremium: true,
    isLight: false,
    tagline: 'Neon amethyst glow',
    taglineNe: 'नियोन अमेथिस्ट',
  },
  {
    id: 'aether_silver',
    name: 'Aether Silver',
    nameNe: 'इथर सिल्भर',
    shortName: 'Aether Silver',
    shortNameNe: 'इथर सिल्भर',
    icon: 'diamond',
    iconBg: '#DDE3EB',
    iconColor: '#475569',
    accentBorder: '#64748B',
    isPremium: true,
    isLight: true,
    tagline: 'Platinum frost light',
    taglineNe: 'प्लाटिनम फ्रस्ट',
  },
  {
    id: 'aether_obsidian',
    name: 'Aether Obsidian',
    nameNe: 'इथर ओब्सिडियन',
    shortName: 'Aether Obsidian',
    shortNameNe: 'इथर ओब्सिडियन',
    icon: 'contrast',
    iconBg: '#18181B',
    iconColor: '#FFFFFF',
    accentBorder: '#52525B',
    isPremium: true,
    isLight: false,
    tagline: 'Stealth carbon OLED',
    taglineNe: 'स्टेल्थ कार्बन OLED',
  },
  {
    id: 'aether_mint',
    name: 'Aether Mint',
    nameNe: 'इथर मिन्ट',
    shortName: 'Aether Mint',
    shortNameNe: 'इथर मिन्ट',
    icon: 'leaf',
    iconBg: '#A7F3B4',
    iconColor: '#065F46',
    accentBorder: '#34D399',
    isPremium: true,
    isLight: false,
    tagline: 'Glacier emerald dark',
    taglineNe: 'ग्लेसियर इमराल्ड',
  },
];

export const ALL_THEME_OPTIONS: ThemeCatalogItem[] = [...STANDARD_THEMES, ...PREMIUM_THEMES];

export const VALID_THEME_PREFERENCES: ThemePreference[] = ALL_THEME_OPTIONS.map((t) => t.id);

export const LIGHT_THEME_NAMES = new Set<ThemeName>([
  'white',
  'green',
  'blue',
  'pink',
  'red',
  'aether_silver',
]);

export function getThemeCatalogItem(id: ThemePreference): ThemeCatalogItem | undefined {
  return ALL_THEME_OPTIONS.find((t) => t.id === id);
}

export function isPremiumThemeId(id: ThemePreference): id is ThemeName {
  return PREMIUM_THEMES.some((t) => t.id === id);
}

export function isUnlockActive(expiresAt: number | undefined, now: number = Date.now()): boolean {
  return typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > now;
}

export function getRemainingDays(expiresAt: number | undefined, now: number = Date.now()): number {
  if (!isUnlockActive(expiresAt, now) || !expiresAt) return 0;
  return Math.max(1, Math.ceil((expiresAt - now) / (24 * 60 * 60 * 1000)));
}

export function formatRemainingBadge(expiresAt: number | undefined, now: number = Date.now()): string | null {
  if (!isUnlockActive(expiresAt, now) || !expiresAt) return null;
  const remainingMs = expiresAt - now;
  const hours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (hours < 24) return `${Math.max(1, hours)}h`;
  return `${Math.ceil(remainingMs / (24 * 60 * 60 * 1000))}d`;
}
