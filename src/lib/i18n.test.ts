import { translate } from './i18n';
import { leaguesStrings } from './i18n/leagues';
import { leaderboardStrings } from './i18n/leaderboard';
import { moderationStrings } from './i18n/moderation';
import { teamsStrings } from './i18n/teams';
import { matchesStrings } from './i18n/matches';
import { chatStrings } from './i18n/chat';
import { directoriesStrings } from './i18n/directories';

describe('bilingual domain i18n dictionaries', () => {
  const modules = [
    ['leagues', leaguesStrings],
    ['leaderboard', leaderboardStrings],
    ['moderation', moderationStrings],
    ['teams', teamsStrings],
    ['matches', matchesStrings],
    ['chat', chatStrings],
    ['directories', directoriesStrings],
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
});
