# Foundation — Realtime (Agent-Realtime, Phase 1)

## Objective
Add a central, adoptable realtime manager + hook so future screens cannot regress the
exemplary Phase-0 lifecycle (20/20 channels paired, 4/4 AppState, 3/3 auth, 0 leaks) and so
same-table double-subscriptions (audit **R-01/02/03**: `challenges`, `spot_posts`, `messages`)
can be deduped. **Additive only** — no existing screen or service was forced to change.

## Files created
- `src/lib/realtime-manager.ts` — refcounted, transport-injected shared-channel registry.
  - `channelKey(parts)` — `src/lib/realtime-manager.ts:84`
  - `buildChannelName(parts, counter)` — `src/lib/realtime-manager.ts:99`
  - `createRealtimeManager(transport, opts)` — `src/lib/realtime-manager.ts:114`
    - `acquire()` — `src/lib/realtime-manager.ts:124` (creates channel on first consumer)
    - `release()` — `src/lib/realtime-manager.ts:166` (removes channel on last consumer, idempotent)
  - `realtimeManager` (process-wide singleton wired to the real `supabase`) — `src/lib/realtime-manager.ts:192`
- `src/hooks/use-realtime-channel.ts` — `useRealtimeChannel(opts)` — `src/hooks/use-realtime-channel.ts:45`
  - focus-gated via `useFocusEffect` — `:60`
  - acquires the shared lease — `:74`
  - AppState pause/resume (no polling) — `:94` / `:97`
  - guaranteed cleanup (`release` + debounce `cancel`) on blur/unmount — `:103`
- `src/lib/realtime-manager.test.ts` — 11 unit tests (refcount, dedup, fan-out, idempotent
  release, isolation of throwing handlers, inert-lease on connect failure, key/name helpers).

## Files changed
- **None.** `src/lib/realtime-service.ts` was intentionally **left intact** (see below).

## API

### `useRealtimeChannel(opts): { cancelPending: () => void }`
```ts
{
  name: string;                 // diagnostic label; physical channel name is managed internally
  table: string;
  event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE';   // default '*'
  filter?: string;              // e.g. `conversation_id=eq.${id}`
  onEvent: (payload?) => void;  // debounced refetch/invalidate signal
  debounceMs?: number;          // default 900
  enabled?: boolean;            // gate on isSupabaseConfigured + focus; no-op when false
}
```
Behavior: subscribes on mount/focus **and** foreground, releases on blur/unmount and background,
resumes on foreground. `onEvent` identity changes never re-subscribe (held in a ref). Debounce
coalesces a row-change burst into one callback. Never throws; subscribe errors are logged
(`[realtime-manager]` / `[useRealtimeChannel:<name>]`). Returns a handle exposing
`cancelPending()` to drop a pending debounced callback without unsubscribing.

### `createRealtimeManager(transport, opts)`
Pure, dependency-free factory. `transport` exposes `channel(name)` / `removeChannel(channel)`.
Two `acquire()` calls with the same `table+event+filter` share **one** underlying channel; the
channel is removed only when the last lease releases. `size()` / `refCount(parts)` are exposed for
diagnostics/tests.

## Copy-paste usage for squads (home tab + map tab share ONE `challenges` channel)
```ts
// src/app/hometab.tsx  and  src/app/maptab.tsx — identical table+event+filter => one channel.
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { isSupabaseConfigured } from '@/lib/supabase';
import { invalidateChallenges } from '@/lib/queries';

useRealtimeChannel({
  name: 'challenge-feed',
  table: 'challenges',
  event: '*',
  enabled: isSupabaseConfigured,
  onEvent: () => invalidateChallenges(), // merge/invalidate, never refetch-per-event
});
```
Per-row scoping (e.g. a single conversation): add `filter: \`conversation_id=eq.${id}\`` — a
*different* filter is a *different* key, so it never over-delivers to an unrelated consumer.

## Why `realtime-service.ts` was NOT refactored
The audit found its lifecycle exemplary with 0 leaks. Its channels use **fixed names**
(`challenge-feed`, `open-spot-feed`, …). Migrating them to the manager would change channel
naming/timing on a proven-green, 20/20-paired path with no functional benefit today (those
screens do not co-mount on the same table). Per the brief's "if a behavior-identical refactor
isn't provably safe, leave it and document Phase-3 adoption", it is left untouched. **Phase-3
squads adopt `useRealtimeChannel` directly** when they re-author these screens, gaining dedup +
AppState pause for free.

## Refinement vs. CONTRACTS §6
§6 proposes keying dedup on `table+filter`. This implementation keys on
`table+event+filter` so a consumer that only wants `INSERT` never receives `UPDATE`/`DELETE`
noise from a co-located `*` consumer. All three audit cases use `event: '*'`, so dedup still
applies while remaining strictly safer.

## Verification
- `npx tsc --noEmit` → **0 errors**
- `npx eslint src/hooks/use-realtime-channel.ts src/lib/realtime-manager.ts src/lib/realtime-manager.test.ts` → **0 errors / 0 warnings**
- `npx jest --runInBand` → **503 passed / 45 suites** (was 492 / 44; +11 new tests, no regressions)
- Existing realtime/network suites (`use-unread-counts`, `messaging`, `debounce`,
  `network-resilience-2g`, `use-network-status`) still pass — the 20/20 lifecycle is unchanged.

## Skipped / notes
- Hook-level (effect) tests skipped: `jest.config.js` uses `testEnvironment: 'node'` with no
  DOM/react-test-renderer harness, making `useFocusEffect`/`AppState` effect rendering unreliable.
  The pure `channelKey` / `buildChannelName` / manager refcount logic — which is what actually
  prevents the R-01/02/03 regression — is unit-tested directly.
- No backend/schema change; Supabase publication membership untouched (DB-side, out of scope).
- No new dependencies.
