import { clearSessionCaches, registerSessionCacheReset } from './session-caches';

describe('session cache registry', () => {
  it('runs every registered reset', () => {
    const first = jest.fn();
    const second = jest.fn();
    registerSessionCacheReset(first);
    registerSessionCacheReset(second);
    clearSessionCaches();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('keeps going when one reset throws', () => {
    const after = jest.fn();
    registerSessionCacheReset(() => { throw new Error('boom'); });
    registerSessionCacheReset(after);
    expect(() => clearSessionCaches()).not.toThrow();
    expect(after).toHaveBeenCalled();
  });
});
