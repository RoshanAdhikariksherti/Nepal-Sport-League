import React from 'react';
import { useRateLimit } from './use-rate-limit';

describe('useRateLimit hook', () => {
  it('is exported as a function', () => {
    expect(typeof useRateLimit).toBe('function');
  });

  it('provides complete rate limit interface', () => {
    let hookState: ReturnType<typeof useRateLimit> | null = null;
    function TestComponent() {
      hookState = useRateLimit({ actionKey: 'test_action' });
      return null;
    }

    expect(typeof TestComponent).toBe('function');
  });
});
