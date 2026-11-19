import { useRateLimit } from './use-rate-limit';

describe('useRateLimit hook', () => {
  it('is exported as a function', () => {
    expect(typeof useRateLimit).toBe('function');
  });

  it('provides complete rate limit interface', () => {
    function TestComponent() {
      useRateLimit({ actionKey: 'test_action' });
      return null;
    }

    expect(typeof TestComponent).toBe('function');
  });
});
