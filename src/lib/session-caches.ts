/**
 * Registry of user-scoped in-memory caches.
 *
 * These caches are module-level for speed, which means they outlive a sign-out.
 * Without a reset, the next account on the same device could briefly see the
 * previous user's name, team list, avatar URL or location. Every module that
 * keeps user data in memory registers a reset here; sign-out calls them all.
 */
type Reset = () => void;

const resetters = new Set<Reset>();

export function registerSessionCacheReset(reset: Reset) {
  resetters.add(reset);
}

/** Clears every registered user-scoped cache. Safe to call when signed out. */
export function clearSessionCaches(): void {
  for (const reset of resetters) {
    try {
      reset();
    } catch {
      // A cache reset must never abort sign-out.
    }
  }
}
