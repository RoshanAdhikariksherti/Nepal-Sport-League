import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { coreStrings, homeStrings, exploreStrings, filterStrings, settingsStrings, type StringDict, type Language } from './i18n/strings';
import { leaguesStrings } from './i18n/leagues';
import { leaderboardStrings } from './i18n/leaderboard';
import { moderationStrings } from './i18n/moderation';
import { teamsStrings } from './i18n/teams';
import { matchesStrings } from './i18n/matches';
import { chatStrings } from './i18n/chat';
import { directoriesStrings } from './i18n/directories';

export type { Language } from './i18n/strings';

const dictionaries: StringDict[] = [
  coreStrings,
  homeStrings,
  exploreStrings,
  filterStrings,
  settingsStrings,
  leaguesStrings,
  leaderboardStrings,
  moderationStrings,
  teamsStrings,
  matchesStrings,
  chatStrings,
  directoriesStrings,
];

const merged: StringDict = Object.assign({}, ...dictionaries);

type LanguageContextValue = {
  language: Language;
  isReady: boolean;
  t: (key: string, vars?: Record<string, string | number>) => string;
  setLanguage: (language: Language) => Promise<void>;
};

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  isReady: false,
  t: (key) => merged[key]?.en ?? key,
  setLanguage: async () => {},
});

let currentAppLanguage: Language = 'en';

export function getActiveLanguage(): Language {
  return currentAppLanguage;
}

export function setActiveLanguage(language: Language): void {
  currentAppLanguage = language;
}

export function translate(key: string, language: Language, vars?: Record<string, string | number>): string {
  const entry = merged[key];
  const template = entry ? entry[language] : undefined;
  if (!template) return key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('en');
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data } = await supabase.auth.getUser();
      if (!active) return;
      if (!data.user) {
        setIsReady(true);
        return;
      }
      const { data: settings } = await supabase
        .from('user_settings')
        .select('language')
        .eq('user_id', data.user.id)
        .maybeSingle();
      if (!active) return;
      if (settings?.language === 'ne' || settings?.language === 'en') {
        setActiveLanguage(settings.language);
        setLanguageState(settings.language);
      }
      setIsReady(true);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const setLanguage = useCallback(async (next: Language) => {
    const previous = currentAppLanguage;
    setActiveLanguage(next);
    setLanguageState(next);
    try {
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!data.user) return;
      const { error } = await supabase.rpc('set_user_settings', { p_language: next });
      if (error) throw error;
    } catch (error) {
      setActiveLanguage(previous);
      setLanguageState(previous);
      throw error;
    }
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      isReady,
      t: (key: string, vars?: Record<string, string | number>) => translate(key, language, vars),
      setLanguage,
    }),
    [language, isReady, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
