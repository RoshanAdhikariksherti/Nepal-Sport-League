import { translate } from './i18n';
import {
  coreStrings,
  homeStrings,
  exploreStrings,
  filterStrings,
  settingsStrings,
} from './i18n/strings';
import { leaguesStrings } from './i18n/leagues';
import { leaderboardStrings } from './i18n/leaderboard';
import { moderationStrings } from './i18n/moderation';
import { teamsStrings } from './i18n/teams';
import { matchesStrings } from './i18n/matches';
import { chatStrings } from './i18n/chat';
import { directoriesStrings } from './i18n/directories';
import { authStrings } from './i18n/auth';

describe('bilingual domain i18n dictionaries', () => {
  const modules = [
    ['core', coreStrings],
    ['home', homeStrings],
    ['explore', exploreStrings],
    ['filter', filterStrings],
    ['settings', settingsStrings],
    ['leagues', leaguesStrings],
    ['leaderboard', leaderboardStrings],
    ['moderation', moderationStrings],
    ['teams', teamsStrings],
    ['matches', matchesStrings],
    ['chat', chatStrings],
    ['directories', directoriesStrings],
    ['auth', authStrings],
  ] as const;

  it.each(modules)('%s has non-empty English and Nepali translations', (_name, dict) => {
    const keys = Object.keys(dict);
    expect(keys.length).toBeGreaterThan(5);
    for (const key of keys) {
      expect(dict[key].en.trim().length).toBeGreaterThan(0);
      expect(dict[key].ne.trim().length).toBeGreaterThan(0);
      expect(translate(key, 'en')).toBe(dict[key].en);
      expect(translate(key, 'ne')).toBe(dict[key].ne);
    }
  });

  it('has zero duplicate translation keys across all dictionaries', () => {
    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    for (const [name, dict] of modules) {
      for (const key of Object.keys(dict)) {
        if (seen.has(key)) {
          duplicates.push(`${key} (${seen.get(key)} vs ${name})`);
        } else {
          seen.set(key, name);
        }
      }
    }
    expect(duplicates).toEqual([]);
  });

  it('preserves English fallback and interpolates template placeholders', () => {
    expect(translate('auth.login.title', 'en')).toBe('Sign In');
    expect(translate('auth.login.title', 'ne')).toBe('साइन इन');
    expect(translate('auth.verifyEmail.resendIn', 'en', { seconds: 45 })).toBe('Resend in 45s');
    expect(translate('auth.verifyEmail.resendIn', 'ne', { seconds: 45 })).toBe(
      '45 सेकेन्डपछि पुनः पठाउनुहोस्',
    );
    expect(translate('nonexistent.key', 'ne')).toBe('nonexistent.key');
  });
});
