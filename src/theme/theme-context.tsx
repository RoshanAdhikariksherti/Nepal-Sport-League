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
import { useColorScheme } from 'react-native';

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

const THEME_STORAGE_KEY = 'nepal-sport-league:theme';

export type ThemePreference = ThemeName | 'system';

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
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const DEFAULT_THEME: ThemeName = 'nsl';
const VALID_PREFERENCES: ThemePreference[] = ['nsl', 'purple', 'red', 'blue', 'white', 'orange', 'black', 'system'];

/**
 * Cache the last known persisted preference so the first synchronous render
 * can already use the user's theme instead of flashing purple.
 */
let cachedPreference: ThemePreference | null = null;
let cacheLoaded = false;

function resolveName(preference: ThemePreference, systemScheme: string | null | undefined): ThemeName {
  if (preference !== 'system') return preference;
  return systemScheme === 'light' ? 'white' : 'purple';
}

function buildTheme(name: ThemeName, preference: ThemePreference, systemScheme: string | null | undefined): Theme {
  return {
    name,
    preference,
    colors: themeColors[name],
    spacing,
    radii,
    shadows,
    fontSize,
    fontWeight,
    lineHeight,
    isDark: name !== 'white',
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();

  // Lazy init: if we already cached a stored preference (e.g. hot reload or
  // a second ThemeProvider mount), use it immediately. Otherwise start with
  // the default and correct it in the layout effect below before paint.
  const [preference, setPreferenceState] = useState<ThemePreference>(
    () => cachedPreference ?? DEFAULT_THEME,
  );

  const name = resolveName(preference, systemScheme);

  // Apply the shared `colors` singleton BEFORE paint so module-scope inline
  // reads in the freshly (re)mounted subtree see the right values.
  useLayoutEffect(() => {
    applyLegacyTheme(name);
  }, [name]);

  // Load persisted preference once on mount.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (!active) return;
        cacheLoaded = true;
        if (stored && VALID_PREFERENCES.includes(stored as ThemePreference)) {
          const next = stored as ThemePreference;
          cachedPreference = next;
          setPreferenceState(next);
        }
      } catch (error) {
        void writeDiagnosticLog('theme.read', error);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Track system scheme changes when preference is 'system'.
  useEffect(() => {
    if (preference === 'system') {
      applyLegacyTheme(resolveName('system', systemScheme));
    }
  }, [preference, systemScheme]);

  const setPreference = useCallback((next: ThemePreference) => {
    cachedPreference = next;
    const resolved = resolveName(next, systemScheme);
    applyLegacyTheme(resolved);
    setPreferenceState(next);
    void AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch((error) => {
      void writeDiagnosticLog('theme.write', error);
    });
  }, [systemScheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ ...buildTheme(name, preference, systemScheme), setPreference }),
    [name, preference, systemScheme, setPreference],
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
  return { ...buildTheme(DEFAULT_THEME, DEFAULT_THEME, null), setPreference: () => undefined };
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
