import { useState, useEffect, useCallback, useRef } from 'react';

// In-memory store of active rate limit expirations by action key
const rateLimitExpirations = new Map<string, number>();

export interface RateLimitOptions {
  actionKey?: string;
  defaultCooldownSeconds?: number;
}

export interface RateLimitState {
  isRateLimited: boolean;
  remainingSeconds: number;
  triggerRateLimit: (cooldownSeconds?: number) => void;
  resetRateLimit: () => void;
  formatRemainingTime: () => string;
  checkAndHandleError: (error: unknown, fallbackCooldownSeconds?: number) => boolean;
}

/**
 * Hook to provide proactive UI feedback for rate-limited actions.
 * Tracks remaining cooldown time, updates every second, and automatically
 * activates when catching 429 / rate_limited errors.
 */
export function useRateLimit(options: RateLimitOptions = {}): RateLimitState {
  const { actionKey = 'default_action', defaultCooldownSeconds = 60 } = options;

  const getRemainingSeconds = useCallback(() => {
    const expiration = rateLimitExpirations.get(actionKey);
    if (!expiration) return 0;
    const diff = Math.ceil((expiration - Date.now()) / 1000);
    return diff > 0 ? diff : 0;
  }, [actionKey]);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(getRemainingSeconds);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const triggerRateLimit = useCallback(
    (cooldownSeconds: number = defaultCooldownSeconds) => {
      const expiration = Date.now() + cooldownSeconds * 1000;
      rateLimitExpirations.set(actionKey, expiration);
      setRemainingSeconds(cooldownSeconds);

      clearTimer();
      timerRef.current = setInterval(() => {
        const remaining = getRemainingSeconds();
        setRemainingSeconds(remaining);
        if (remaining <= 0) {
          rateLimitExpirations.delete(actionKey);
          clearTimer();
        }
      }, 1000);
    },
    [actionKey, defaultCooldownSeconds, getRemainingSeconds],
  );

  const resetRateLimit = useCallback(() => {
    rateLimitExpirations.delete(actionKey);
    clearTimer();
    setRemainingSeconds(0);
  }, [actionKey]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const current = getRemainingSeconds();
      setRemainingSeconds(current);

      if (current > 0) {
        clearTimer();
        timerRef.current = setInterval(() => {
          const rem = getRemainingSeconds();
          setRemainingSeconds(rem);
          if (rem <= 0) {
            rateLimitExpirations.delete(actionKey);
            clearTimer();
          }
        }, 1000);
      }
    });

    return () => {
      cancelled = true;
      clearTimer();
    };
  }, [actionKey, getRemainingSeconds]);

  const formatRemainingTime = useCallback(() => {
    if (remainingSeconds <= 0) return '';
    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds % 60;
    if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    }
    return `${seconds}s`;
  }, [remainingSeconds]);

  /**
   * Helper that checks if an error indicates rate limiting. If so, triggers
   * the cooldown and returns true.
   */
  const checkAndHandleError = useCallback(
    (error: unknown, fallbackCooldownSeconds?: number): boolean => {
      if (!error) return false;
      const str = (
        typeof error === 'string'
          ? error
          : typeof error === 'object' && error !== null
          ? ((error as Record<string, unknown>).message ||
              (error as Record<string, unknown>).error ||
              (error as Record<string, unknown>).code ||
              '')
          : ''
      ).toString().toLowerCase();

      const isRateLimited =
        str.includes('rate_limited') ||
        str.includes('rate limit') ||
        str.includes('too many attempts') ||
        str.includes('too many requests') ||
        str.includes('429');

      if (isRateLimited) {
        triggerRateLimit(fallbackCooldownSeconds ?? defaultCooldownSeconds);
        return true;
      }
      return false;
    },
    [triggerRateLimit, defaultCooldownSeconds],
  );

  return {
    isRateLimited: remainingSeconds > 0,
    remainingSeconds,
    triggerRateLimit,
    resetRateLimit,
    formatRemainingTime,
    checkAndHandleError,
  };
}
