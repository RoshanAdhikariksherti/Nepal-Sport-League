import fs from 'fs';
import path from 'path';
import {
  addNepalCalendarDays,
  formatNepalDateLabel,
  getMsUntilNextNepalMidnight,
  getNepalDateString,
  getNepalTodayDate,
  isValidNepalDate,
} from './nepal-date';

describe('nepal-date', () => {
  describe('module independence', () => {
    it('does not depend on ground-availability or React/React Native', () => {
      const source = fs.readFileSync(path.join(__dirname, 'nepal-date.ts'), 'utf8');
      expect(source).not.toContain('ground-availability');
      expect(source).not.toContain("from 'react");
    });
  });

  describe('getNepalDateString / getNepalTodayDate', () => {
    it('returns the Asia/Kathmandu date when UTC date differs near midnight', () => {
      // 2026-12-12T18:30:00Z is 2026-12-13 00:15:00 in Asia/Kathmandu (UTC+05:45)
      const utcPrevDay = new Date('2026-12-12T18:30:00.000Z');
      expect(getNepalDateString(utcPrevDay)).toBe('2026-12-13');
      expect(getNepalTodayDate(utcPrevDay)).toBe('2026-12-13');

      // 2026-12-12T23:59:59Z is 2026-12-13 05:44:59 in Asia/Kathmandu
      const lateUtc = new Date('2026-12-12T23:59:59.000Z');
      expect(getNepalDateString(lateUtc)).toBe('2026-12-13');
    });

    it('handles exact Nepal midnight rollover at 18:15:00Z', () => {
      // 18:14:59Z -> 23:59:59 NST (same date)
      expect(getNepalDateString(new Date('2026-12-12T18:14:59.000Z'))).toBe('2026-12-12');
      // 18:15:00Z -> 00:00:00 NST (next date)
      expect(getNepalDateString(new Date('2026-12-12T18:15:00.000Z'))).toBe('2026-12-13');

      // Year-end rollover in Nepal while UTC is still Dec 31
      expect(getNepalDateString(new Date('2026-12-31T18:14:59.000Z'))).toBe('2026-12-31');
      expect(getNepalDateString(new Date('2026-12-31T18:15:00.000Z'))).toBe('2027-01-01');
    });

    it('always outputs zero-padded YYYY-MM-DD format', () => {
      const janFive = new Date('2026-01-05T04:00:00.000Z');
      const result = getNepalDateString(janFive);
      expect(result).toBe('2026-01-05');
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('throws for an invalid Date instance', () => {
      expect(() => getNepalDateString(new Date('invalid'))).toThrow();
      expect(() => getNepalDateString(null as unknown as Date)).toThrow();
    });
  });

  describe('Intl fallback behavior', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('falls back to UTC+05:45 and deterministic labels when Intl.DateTimeFormat constructor throws', () => {
      jest.isolateModules(() => {
        jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
          throw new RangeError('Invalid time zone specified: Asia/Kathmandu');
        });

        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('./nepal-date') as typeof import('./nepal-date');
        expect(mod.getNepalDateString(new Date('2026-12-12T18:30:00.000Z'))).toBe('2026-12-13');
        expect(mod.getNepalDateString(new Date('2026-12-12T18:14:59.000Z'))).toBe('2026-12-12');
        expect(mod.formatNepalDateLabel('2026-12-15')).toBe('Tue, Dec 15');
      });
    });

    it('falls back when formatToParts or format throws at runtime', () => {
      jest.isolateModules(() => {
        jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(
          () =>
            ({
              formatToParts: () => {
                throw new Error('formatToParts failure');
              },
              format: () => {
                throw new Error('format failure');
              },
            }) as unknown as Intl.DateTimeFormat,
        );

        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('./nepal-date') as typeof import('./nepal-date');
        expect(mod.getNepalDateString(new Date('2026-12-31T18:15:00.000Z'))).toBe('2027-01-01');
        expect(mod.formatNepalDateLabel('2026-12-15')).toBe('Tue, Dec 15');
      });
    });
  });

  describe('addNepalCalendarDays', () => {
    it('adds 1 to 4 calendar days accurately', () => {
      const base = '2026-12-13';
      expect(addNepalCalendarDays(base, 0)).toBe('2026-12-13');
      expect(addNepalCalendarDays(base, 1)).toBe('2026-12-14');
      expect(addNepalCalendarDays(base, 2)).toBe('2026-12-15');
      expect(addNepalCalendarDays(base, 3)).toBe('2026-12-16');
      expect(addNepalCalendarDays(base, 4)).toBe('2026-12-17');
    });

    it('handles month and year boundaries without timezone shifts', () => {
      expect(addNepalCalendarDays('2026-01-31', 1)).toBe('2026-02-01');
      expect(addNepalCalendarDays('2026-04-30', 1)).toBe('2026-05-01');
      expect(addNepalCalendarDays('2026-12-30', 1)).toBe('2026-12-31');
      expect(addNepalCalendarDays('2026-12-30', 2)).toBe('2027-01-01');
      expect(addNepalCalendarDays('2026-12-30', 3)).toBe('2027-01-02');
      expect(addNepalCalendarDays('2026-12-30', 4)).toBe('2027-01-03');
    });

    it('handles leap-year and non-leap-year February boundaries', () => {
      expect(addNepalCalendarDays('2024-02-28', 1)).toBe('2024-02-29');
      expect(addNepalCalendarDays('2024-02-29', 1)).toBe('2024-03-01');
      expect(addNepalCalendarDays('2026-02-28', 1)).toBe('2026-03-01');
    });

    it('validates input date and integer day offset', () => {
      expect(() => addNepalCalendarDays('2026-02-29', 1)).toThrow();
      expect(() => addNepalCalendarDays('2026-04-31', 1)).toThrow();
      expect(() => addNepalCalendarDays('not-a-date', 1)).toThrow();
      expect(() => addNepalCalendarDays('2026-12-13', 1.5)).toThrow();
    });
  });

  describe('getMsUntilNextNepalMidnight', () => {
    it('computes exact milliseconds remaining until Nepal midnight rollover', () => {
      // 1 second before Nepal midnight (2026-12-12 23:59:59 NST)
      expect(getMsUntilNextNepalMidnight(new Date('2026-12-12T18:14:59.000Z'))).toBe(1000);
      // Exactly Nepal midnight (2026-12-13 00:00:00 NST) -> 24 hours until next midnight
      expect(getMsUntilNextNepalMidnight(new Date('2026-12-12T18:15:00.000Z'))).toBe(24 * 60 * 60 * 1000);
    });

    it('throws for an invalid Date instance', () => {
      expect(() => getMsUntilNextNepalMidnight(new Date('invalid'))).toThrow();
    });
  });

  describe('isValidNepalDate & formatNepalDateLabel', () => {
    it('validates YYYY-MM-DD calendar dates', () => {
      expect(isValidNepalDate('2024-02-29')).toBe(true);
      expect(isValidNepalDate('2026-02-29')).toBe(false);
      expect(isValidNepalDate('2026-13-01')).toBe(false);
      expect(isValidNepalDate('2026-00-10')).toBe(false);
      expect(isValidNepalDate('2026-12-00')).toBe(false);
    });

    it('formats a valid Nepal date into a short weekday/month/day label', () => {
      expect(formatNepalDateLabel('2026-12-15')).toBe('Tue, Dec 15');
      expect(() => formatNepalDateLabel('2026-02-29')).toThrow();
    });
  });
});
