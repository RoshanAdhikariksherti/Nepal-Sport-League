import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Appearance, useColorScheme, type ColorSchemeName } from 'react-native';

import { writeDiagnosticLog } from '@/lib/diagnostics';
import {
  shadows,
  spacing,
  radii,
  fontSize,
  fontWeight,
  lineHeight,
  type ThemeColors,
  type ThemeName,
  themeColors,
  applyLegacyTheme,
} from './colors';
import {
  LIGHT_THEME_NAMES,
  THEME_UNLOCK_MS,
  VALID_THEME_PREFERENCES,
  isPremiumThemeId,
  isUnlockActive,
  type ThemePreference,
} from './theme-catalog';

export type { ThemePreference };

const THEME_STORAGE_KEY = 'nepal-sport-league:theme';
const THEME_UNLOCKS_STORAGE_KEY = 'nepal-sport-league:theme-unlocks';

export type ThemeUnlockMap = Partial<Record<ThemeName, number>>;

export type Theme = {
  name: ThemeName;
  preference: ThemePreference;
  colors: ThemeColors;
  spacing: typeof spacing;
  radii: typeof radii;
  shadows: typeof shadows;
  fontSize: typeof fontSize;
  fontWeight: typeof fontWeight;
  lineHeight: typeof lineHeight;
  isDark: boolean;
};

type ThemeContextValue = Theme & {
  setPreference: (next: ThemePreference) => void;
  unlockedThemes: ThemeUnlockMap;
  unlockTheme: (themeId: ThemeName, durationMs?: number) => number;
  isThemeUnlocked: (themeId: ThemePreference) => boolean;
  getThemeUnlockExpiry: (themeId: ThemeName) => number | undefined;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const DEFAULT_THEME: ThemeName = 'black';

/**
 * Cache the last known persisted preference & unlocks so the first synchronous
 * render can already use the user's theme instead of flashing.
 */
let cachedPreference: ThemePreference | null = null;
let cachedUnlocks: ThemeUnlockMap = {};
let cacheLoaded = false;

function resolveThemeName(
  preference: ThemePreference,
  systemScheme: ColorSchemeName,
  unlocks: ThemeUnlockMap,
): ThemeName {
  if (preference === 'system') {
    const scheme = systemScheme ?? Appearance.getColorScheme?.() ?? 'dark';
    return scheme === 'light' ? 'white' : 'black';
  }
  if (isPremiumThemeId(preference) && !isUnlockActive(unlocks[preference])) {
    return DEFAULT_THEME;
  }
  return preference;
}

function buildTheme(name: ThemeName, preference: ThemePreference): Theme {
  return {
    name,
    preference,
    colors: themeColors[name] ?? themeColors[DEFAULT_THEME],
    spacing,
    radii,
    shadows,
    fontSize,
    fontWeight,
    lineHeight,
    isDark: !LIGHT_THEME_NAMES.has(name),
  };
}

function pruneExpiredUnlocks(raw: unknown, now: number = Date.now()): ThemeUnlockMap {
  if (!raw || typeof raw !== 'object') return {};
  const cleaned: ThemeUnlockMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value > now &&
      VALID_THEME_PREFERENCES.includes(key as ThemePreference)
    ) {
      cleaned[key as ThemeName] = value;
    }
  }
  return cleaned;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>(
    () => cachedPreference ?? DEFAULT_THEME,
  );
  const [unlockedThemes, setUnlockedThemes] = useState<ThemeUnlockMap>(
    () => pruneExpiredUnlocks(cachedUnlocks),
  );

  const name = resolveThemeName(preference, systemScheme, unlockedThemes);

  // Sync the shared `colors` singleton synchronously before children render so
  // screens reading module-scope `colors`/`commonStyles` never flash stale colors.
  useMemo(() => {
    applyLegacyTheme(name);
  }, [name]);

  // Keep layout effect for strict/concurrent re-sync after commit.
  useLayoutEffect(() => {
    applyLegacyTheme(name);
  }, [name]);

  // Load persisted theme preference and 7-day premium unlock timestamps once on mount.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [storedTheme, storedUnlocks] = await Promise.all([
          AsyncStorage.getItem(THEME_STORAGE_KEY),
          AsyncStorage.getItem(THEME_UNLOCKS_STORAGE_KEY),
        ]);
        if (!active) return;

        let nextUnlocks: ThemeUnlockMap = {};
        if (storedUnlocks) {
          try {
            const parsed = JSON.parse(storedUnlocks) as unknown;
            nextUnlocks = pruneExpiredUnlocks(parsed);
            // Persist back only active unlocks if any expired entries were removed.
            if (Object.keys(nextUnlocks).length !== Object.keys((parsed as object) ?? {}).length) {
              void AsyncStorage.setItem(THEME_UNLOCKS_STORAGE_KEY, JSON.stringify(nextUnlocks)).catch(() => undefined);
            }
          } catch {
            nextUnlocks = {};
          }
        }
        cachedUnlocks = nextUnlocks;
        setUnlockedThemes(nextUnlocks);
        cacheLoaded = true;

        if (storedTheme && VALID_THEME_PREFERENCES.includes(storedTheme as ThemePreference)) {
          const candidate = storedTheme as ThemePreference;
          if (isPremiumThemeId(candidate) && !isUnlockActive(nextUnlocks[candidate])) {
            // Premium unlock expired after 7 days: revert to default standard theme.
            cachedPreference = DEFAULT_THEME;
            setPreferenceState(DEFAULT_THEME);
            void AsyncStorage.setItem(THEME_STORAGE_KEY, DEFAULT_THEME).catch((error) => {
              void writeDiagnosticLog('theme.write', error);
            });
          } else {
            cachedPreference = candidate;
            setPreferenceState(candidate);
          }
        } else if (storedTheme) {
          cachedPreference = DEFAULT_THEME;
          setPreferenceState(DEFAULT_THEME);
          void AsyncStorage.setItem(THEME_STORAGE_KEY, DEFAULT_THEME).catch((error) => {
            void writeDiagnosticLog('theme.write', error);
          });
        }
      } catch (error) {
        void writeDiagnosticLog('theme.read', error);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Re-check expiration periodically while the app stays open so a 7-day unlock
  // locks back up cleanly as soon as it expires.
  useEffect(() => {
    const timer = setInterval(() => {
      setUnlockedThemes((current) => {
        const now = Date.now();
        const pruned = pruneExpiredUnlocks(current, now);
        if (Object.keys(pruned).length === Object.keys(current).length) return current;
        cachedUnlocks = pruned;
        void AsyncStorage.setItem(THEME_UNLOCKS_STORAGE_KEY, JSON.stringify(pruned)).catch(() => undefined);
        if (isPremiumThemeId(preference) && !isUnlockActive(pruned[preference], now)) {
          cachedPreference = DEFAULT_THEME;
          setPreferenceState(DEFAULT_THEME);
          void AsyncStorage.setItem(THEME_STORAGE_KEY, DEFAULT_THEME).catch(() => undefined);
        }
        return pruned;
      });
    }, 60_000);
    return () => clearInterval(timer);
  }, [preference]);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      if (isPremiumThemeId(next) && !isUnlockActive(cachedUnlocks[next])) {
        // Guard against applying a locked premium theme directly.
        return;
      }
      cachedPreference = next;
      const resolved = resolveThemeName(next, systemScheme, cachedUnlocks);
      applyLegacyTheme(resolved);
      setPreferenceState(next);
      void AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch((error) => {
        void writeDiagnosticLog('theme.write', error);
      });
    },
    [systemScheme],
  );

  const unlockTheme = useCallback((themeId: ThemeName, durationMs: number = THEME_UNLOCK_MS): number => {
    const expiresAt = Date.now() + durationMs;
    const nextUnlocks: ThemeUnlockMap = {
      ...cachedUnlocks,
      [themeId]: expiresAt,
    };
    cachedUnlocks = nextUnlocks;
    setUnlockedThemes(nextUnlocks);
    void AsyncStorage.setItem(THEME_UNLOCKS_STORAGE_KEY, JSON.stringify(nextUnlocks)).catch((error) => {
      void writeDiagnosticLog('theme.unlock_write', error);
    });
    return expiresAt;
  }, []);

  const isThemeUnlocked = useCallback(
    (themeId: ThemePreference): boolean => {
      if (!isPremiumThemeId(themeId)) return true;
      return isUnlockActive(unlockedThemes[themeId]);
    },
    [unlockedThemes],
  );

  const getThemeUnlockExpiry = useCallback(
    (themeId: ThemeName): number | undefined => {
      const expiry = unlockedThemes[themeId];
      return isUnlockActive(expiry) ? expiry : undefined;
    },
    [unlockedThemes],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      ...buildTheme(name, preference),
      setPreference,
      unlockedThemes,
      unlockTheme,
      isThemeUnlocked,
      getThemeUnlockExpiry,
    }),
    [name, preference, setPreference, unlockedThemes, unlockTheme, isThemeUnlocked, getThemeUnlockExpiry],
  );

  // Note: do NOT remount the subtree on theme change (no `key` hack). Every
  // screen consumes this context, so a value change re-renders the whole tree
  // and each `useMemo(..., [colors])` style factory recomputes. Remounting
  // would also remount the Expo Router navigator and replay the splash.
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context) return context;
  // Safe fallback for components rendered outside the provider (tests, etc).
  return {
    ...buildTheme(DEFAULT_THEME, DEFAULT_THEME),
    setPreference: () => undefined,
    unlockedThemes: {},
    unlockTheme: () => Date.now() + THEME_UNLOCK_MS,
    isThemeUnlocked: (id) => !isPremiumThemeId(id),
    getThemeUnlockExpiry: () => undefined,
  };
}

export function useThemeColors(): ThemeColors {
  return useTheme().colors;
}

/** Whether the persisted preference has been read from storage at least once. */
export function isThemeCacheLoaded(): boolean {
  return cacheLoaded;
}

/** Synchronously read the cached preference (null if not loaded yet). */
export function getCachedThemePreference(): ThemePreference | null {
  return cachedPreference;
}
