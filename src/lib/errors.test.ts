import { friendlyError } from '@/lib/errors';
import { getActiveLanguage, setActiveLanguage } from '@/lib/i18n';
import * as reporting from '@/lib/reporting';

describe('friendlyError', () => {
  it('maps known server messages to friendly text', () => {
    expect(friendlyError('forbidden: 403')).toBe('You do not have permission to do that.');
    expect(friendlyError('Invalid login credentials')).toBe(
      'Email or password is incorrect. Check your details and try again.',
    );
  });

  it('returns the friendly default for unknown errors instead of raw messages', () => {
    // Raw server/internal errors must not leak to users.
    expect(friendlyError(new Error('Test error message'))).toBe(
      'Something went wrong. Please try again.',
    );
  });

  it('returns string for known error codes', () => {
    expect(friendlyError('not_found')).toBe(
      'We could not find that. It may have changed or been removed.',
    );
  });

  it('returns default message for unknown errors', () => {
    expect(friendlyError(null)).toBe('Something went wrong. Please try again.');
    expect(friendlyError(undefined)).toBe('Something went wrong. Please try again.');
    expect(friendlyError({})).toBe('Something went wrong. Please try again.');
    expect(friendlyError(123)).toBe('Something went wrong. Please try again.');
  });

  it('localizes messages to Nepali', () => {
    expect(friendlyError('forbidden', 'ne')).toBe('तपाईंलाई यो गर्न अनुमति छैन।');
  });

  it('uses the active language changed by the Settings language flow', () => {
    const previous = getActiveLanguage();
    try {
      setActiveLanguage('ne');
      expect(friendlyError('forbidden')).toBe('तपाईंलाई यो गर्न अनुमति छैन।');
    } finally {
      setActiveLanguage(previous);
    }
  });

  it('does not report AbortError cancellations to ReportingService', () => {
    const spy = jest.spyOn(reporting, 'reportError').mockImplementation(() => {});
    try {
      const abortErr = new Error('signal is aborted without reason');
      abortErr.name = 'AbortError';
      expect(friendlyError(abortErr)).toBe(
        'We could not reach the server. Check your internet connection and try again.',
      );
      expect(friendlyError({ message: 'AbortError: signal is aborted without reason' })).toBe(
        'We could not reach the server. Check your internet connection and try again.',
      );
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
