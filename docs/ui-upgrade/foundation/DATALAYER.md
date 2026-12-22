# Phase-1 Foundation — Agent-DataLayer

Transport-only data-layer upgrades. **No RPC names/args/return shapes, table schemas, or RLS were changed.** All work is additive; existing `queryWithCache` / `cachedRpc` public signatures, the 45s default TTL, and in-flight-dedup / SWR / offline semantics are untouched.

## Gates (verified)
- `npx tsc --noEmit` → **0 errors**
- `npx eslint src/lib src/hooks` → **0 errors** (no new warnings)
- `npx jest --runInBand` → **486 passed / 43 suites** (was 475/43; **+11 new tests**)

## Files created
- `src/hooks/use-network-status.ts` — `useNetworkStatus()` (hook:64)
- `src/lib/prefetch.ts` — `prefetchRpc` (31), `prefetchKeys` (65), `prefetchScreen` (104), `registerPrefetch`/`unregisterPrefetch` (49/53)
- `src/lib/optimistic.ts` — `optimisticCall` (50), `optimisticFromCache` (97)
- `src/lib/optimistic.test.ts`, `src/lib/prefetch.test.ts`, `src/lib/query-cache.persist.test.ts`, `src/hooks/use-network-status.test.ts`

## Files changed (additive only)
- `src/lib/query-cache.ts` — added **opt-in persistence** (default OFF): `configureCachePersistence` (48), `isPersistenceEnabled` (56), `initQueryCache` (102). `setCached` (161) now snapshots matching keys only when persistence is enabled; `clearAllCaches` (123) also drops the persisted snapshot when enabled. Inert otherwise.
- `src/lib/queries.ts` — added `rpcCacheKey(fn, params?, keyOverride?)` (39), a public mirror of the internal key scheme so prefetch/optimistic patch the **exact** entry `cachedRpc` reads.

## Helper APIs

### useNetworkStatus(): NetworkStatus
`{ isOnline: boolean; hasInternetAccess: boolean; refresh: () => void }`
Reads once on mount via `expo-network.getNetworkStateAsync()`, re-checks on `AppState → active` (no polling), subscribes to `addNetworkStateListener` when present, and cleans up every subscription on unmount. Web-guarded: falls back to `navigator.onLine` if the native module is unavailable; never throws.
```ts
const { isOnline, hasInternetAccess, refresh } = useNetworkStatus();
```

### prefetchRpc(fn, params?, ttlMs?, keyOverride?): void
Fire-and-forget `cachedRpc` warm; never rejects the caller (logs on failure).
```ts
prefetchRpc('get_squad_detail', { p_squad_id: squad.id });
```

### prefetchScreen(spec: PrefetchSpec): void
Batch-warm an upcoming route: `{ screen?, rpcs?: RpcPrefetch[], keys?: string[] }`.
```ts
prefetchScreen({ screen: 'squad-detail', rpcs: [
  { fn: 'get_squad_detail', params: { p_squad_id: id } },
  { fn: 'list_squad_members', params: { p_squad_id: id } },
]});
```

### prefetchKeys(keys: string[]): void / registerPrefetch(key, fetcher, ttlMs?)
Warm arbitrary cache keys that were registered with a fetcher (unregistered keys are skipped + logged).
```ts
registerPrefetch('nearby:grounds', () => computeNearbyGrounds());
prefetchKeys(['nearby:grounds']);
```

### optimisticCall<T>({ cacheKey, optimisticValue, run, ttlMs?, onRollback? }): Promise<OptimisticResult<T>>
Writes the optimistic value into the shared cache, awaits `run()`, then on success caches the authoritative result (or invalidates if `run()` returns `undefined`); on failure restores the prior value, calls `onRollback`, and `console.error`s. Returns `{ ok: true, data } | { ok: false, error }` — never throws.
```ts
const key = rpcCacheKey('get_post', { p_id: postId });
await optimisticCall({ cacheKey: key, optimisticValue: next, run: () => toggleLike(postId), onRollback: () => toast('Failed') });
```

### rpcCacheKey(fn, params?, keyOverride?): string
Builds the same key `cachedRpc` uses — pair with `optimisticCall` / `prefetchKeys`.

### Persistence (opt-in, default OFF)
`configureCachePersistence({ keys, ttlMs? })` enables debounced AsyncStorage snapshots for matching key prefixes; `initQueryCache()` restores fresh entries on app start. `isPersistenceEnabled()` for diagnostics.

## How squads use this
- **cachedRpc adoption**: keep calling `cachedRpc(fn, params, ttlMs, keyOverride)` — unchanged. Use `rpcCacheKey(...)` whenever you need the key for prefetch/optimistic.
- **Prefetch on navigate**: in list-row `onPress` (before `router.push`) or a focus handler, call `prefetchRpc`/`prefetchScreen` so the destination renders from cache. Best for detail screens keyed by an id already known on the list.
- **Optimistic for like/follow/join**: snapshot the cached row via `rpcCacheKey`, `optimisticCall` with the patched value, and pass `onRollback` to surface a toast + let the next read refetch. Remember to still `invalidateRpc(fn)`/named invalidator at the mutation site for the broader dataset.
- **Network awareness**: use `useNetworkStatus()` to gate writes or show offline UI; it complements (does not replace) the existing `OfflineGate` and `queryWithCache` offline fallbacks.
- **Persistence**: opt in per-app only if a cold-start cache is wanted. Call `configureCachePersistence({ keys: ['rpc:list_leagues:'] })` then `await initQueryCache()` at startup. **Not wired globally** — default behavior is unchanged.

## What I did NOT do (and why)
- Did not change `queryWithCache`/`cachedRpc` signatures, the 45s TTL, dedup/SWR/offline semantics, or any RPC/schema/RLS — hard transport-only + additive constraints.
- Did not add a global persistence call or wire `initQueryCache()` into app bootstrap — it's opt-in and inert by default; wiring lives in `src/app/**` (read-only to me). If squads want it on, that's a one-line call in the root layout.
- Did not add react-query/swr/apollo or any dependency — reused `expo-network` + AsyncStorage already installed.
- Did not add a heavy hook render test — `testEnvironment: 'node'` + react-native mocked to a bare `Platform` stub (no `AppState`) makes rendering unreliable without new test infra; kept the hook test a light contract check (mocked `expo-network`) and noted this in the test file.

## Open requests
None. No changes were needed in read-only files.
