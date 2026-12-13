export const NEPAL_TIMEZONE = 'Asia/Kathmandu';
const NEPAL_UTC_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

let cachedNepalDateFormatter: Intl.DateTimeFormat | null = null;
let cachedNepalLabelFormatter: Intl.DateTimeFormat | null = null;

function getNepalDateFormatter(): Intl.DateTimeFormat | null {
  if (cachedNepalDateFormatter) {
    return cachedNepalDateFormatter;
  }
  try {
    cachedNepalDateFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: NEPAL_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return cachedNepalDateFormatter;
  } catch {
    return null;
  }
}

function getNepalLabelFormatter(): Intl.DateTimeFormat | null {
  if (cachedNepalLabelFormatter) {
    return cachedNepalLabelFormatter;
  }
  try {
    cachedNepalLabelFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: NEPAL_TIMEZONE,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    return cachedNepalLabelFormatter;
  } catch {
    return null;
  }
}

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format.
 */
export function isValidNepalDate(value: string): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Formats a Date instant as YYYY-MM-DD in Asia/Kathmandu.
 */
export function getNepalDateString(date: Date = new Date()): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new Error('Invalid Date instance provided.');
  }

  const formatter = getNepalDateFormatter();
  if (formatter) {
    try {
      const parts = formatter.formatToParts(date);
      const year = parts.find((part) => part.type === 'year')?.value;
      const month = parts.find((part) => part.type === 'month')?.value;
      const day = parts.find((part) => part.type === 'day')?.value;

      if (year && month && day) {
        const formatted = `${year}-${month}-${day}`;
        if (isValidNepalDate(formatted)) {
          return formatted;
        }
      }
    } catch {
      // Fall through to fixed UTC+05:45 calculation.
    }
  }

  const nepalShifted = new Date(date.getTime() + NEPAL_UTC_OFFSET_MS);
  const year = nepalShifted.getUTCFullYear();
  const month = String(nepalShifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(nepalShifted.getUTCDate()).padStart(2, '0');
  const fallback = `${year}-${month}-${day}`;
  if (!isValidNepalDate(fallback)) {
    throw new Error(`Unable to format valid Nepal date from timestamp ${date.getTime()}.`);
  }
  return fallback;
}

/**
 * Returns today's calendar date in Asia/Kathmandu as YYYY-MM-DD.
 */
export function getNepalTodayDate(now: Date = new Date()): string {
  return getNepalDateString(now);
}

/**
 * Adds calendar days to a YYYY-MM-DD date without local timezone shifts.
 */
export function addNepalCalendarDays(dateStr: string, days: number): string {
  const trimmed = typeof dateStr === 'string' ? dateStr.trim() : '';
  if (!isValidNepalDate(trimmed)) {
    throw new Error(`Invalid YYYY-MM-DD date: "${dateStr}"`);
  }
  if (!Number.isInteger(days)) {
    throw new Error(`Calendar day offset must be an integer, received: ${days}`);
  }

  const [yearStr, monthStr, dayStr] = trimmed.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const outYear = shifted.getUTCFullYear();
  const outMonth = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const outDay = String(shifted.getUTCDate()).padStart(2, '0');
  return `${outYear}-${outMonth}-${outDay}`;
}

/**
 * Formats a YYYY-MM-DD Nepal calendar date as a short display label (e.g. "Tue, Dec 15").
 */
export function formatNepalDateLabel(dateStr: string): string {
  const trimmed = typeof dateStr === 'string' ? dateStr.trim() : '';
  if (!isValidNepalDate(trimmed)) {
    throw new Error(`Invalid YYYY-MM-DD date: "${dateStr}"`);
  }

  const [yearStr, monthStr, dayStr] = trimmed.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  // Noon UTC corresponds to 17:45 in Asia/Kathmandu, keeping the same calendar date in both.
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  const formatter = getNepalLabelFormatter();
  if (formatter) {
    try {
      const formatted = formatter.format(noonUtc);
      if (formatted) {
        return formatted;
      }
    } catch {
      // Fall through to deterministic UTC label formatting.
    }
  }

  const weekday = WEEKDAYS_SHORT[noonUtc.getUTCDay()];
  const monthLabel = MONTHS_SHORT[noonUtc.getUTCMonth()];
  return `${weekday}, ${monthLabel} ${noonUtc.getUTCDate()}`;
}

/**
 * Returns milliseconds remaining until the next midnight in Asia/Kathmandu.
 */
export function getMsUntilNextNepalMidnight(now: Date = new Date()): number {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error('Invalid Date instance provided.');
  }

  const todayNepal = getNepalTodayDate(now);
  const nextNepalDay = addNepalCalendarDays(todayNepal, 1);
  const [yearStr, monthStr, dayStr] = nextNepalDay.split('-');
  const nextMidnightUtcMs =
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr), 0, 0, 0, 0) -
    NEPAL_UTC_OFFSET_MS;
  return Math.max(0, nextMidnightUtcMs - now.getTime());
}
