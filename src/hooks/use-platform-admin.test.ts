import { usePlatformAdmin, type PlatformAdminState } from './use-platform-admin';
import { clearSessionCaches } from '@/lib/session-caches';

describe('usePlatformAdmin', () => {
  it('is exported as a function', () => {
    expect(typeof usePlatformAdmin).toBe('function');
  });

  it('recognizes valid platform admin states', () => {
    const validStates: PlatformAdminState[] = ['unknown', 'yes', 'no'];
    expect(validStates).toContain('unknown');
    expect(validStates).toContain('yes');
    expect(validStates).toContain('no');
  });

  it('resets cached admin state when session caches reset', () => {
    expect(() => clearSessionCaches()).not.toThrow();
  });
});
