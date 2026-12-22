# Auditor-Runtime — Realtime / Listeners / Timers / Images (Phase 0 baseline)

Point-in-time baseline of the current tree. READ-ONLY audit; no source modified.
Repo: Merokitab / Nepal Sport League (Expo + RN + Supabase).

---

## 1. Scope & method

Grep patterns run across `src/app/**`, `src/components/**`, `src/hooks/**`, `src/lib/**`:
`.channel(`, `removeChannel`, `.subscribe(`, `setInterval`/`clearInterval`,
`setTimeout`/`clearTimeout`, `addEventListener`, `.remove()`, `AppState`,
`onAuthStateChange`/`unsubscribe`, `Linking.`, `NetInfo`/`Network`, `Keyboard`,
`Image`, `uri`, `createSignedUrl`/`getPublicUrl`/`getImageUrl`, `useFocusEffect`, `useEffect`.

Method: for every resource-creating call I traced the enclosing `useEffect` /
`useFocusEffect` and confirmed the **same** return-cleanup removes it (channel →
`removeChannel`, interval → `clearInterval`, listener → `.remove()`, auth →
`unsubscribe`, debounce → `cancel`). For async loaders I checked for an
`active`/`cancelled`/`isActive()`/`mounted`/`requestId` guard before any
`setState` after `await`. Images were traced to `Avatar.tsx` / `CachedImage.tsx` /
`storage.ts`.

Caveat: PowerShell `src\**\*.tsx` did not recurse into `src/components/community/**`
on the first pass; a second targeted grep recovered `CommunityFeedScreen.tsx`. All
counts below include it.

---

## 2. Findings

Realtime / lifecycle hygiene is **strong**; the prior audit's conclusion still holds
against this tree (no regressions found). Details:

### Realtime channels — all paired
Every `.channel(...)` has a matching `supabase.removeChannel(...)` in the same
`useFocusEffect`/`useEffect` cleanup:
- `src/lib/realtime-service.ts:189` → cleanup `:192` (also `scheduled.cancel()`)
- `src/lib/realtime-service.ts:267` → cleanup `:270`
- `src/hooks/use-live-map-challenges.ts:76` → cleanup `:83` (+ `active=false`, `clearTimeout`)
- `src/hooks/use-unread-counts.ts:114` → cleanup `:144` (+ `cancelled`, AppState `.remove`, auth `unsubscribe`, `debouncedFetch.cancel`)
- `src/lib/messaging.ts:186` (typing) → unsubscribe return `:218` (+ clears all per-user timers `:216`)
- `src/components/community/CommunityFeedScreen.tsx:717` → cleanup `:723`
- `src/app/appnotificationscreen.tsx:73` → cleanup `:81` — channel is created inside
  an async `getSession().then(...)`, but guarded by `if (!active ...) return` at
  `:71`, so a cleanup that runs before resolution never leaks an orphan channel. OK.
- `src/app/challengedetailscreen.tsx:197` → `:204`
- `src/app/chatslistscreen.tsx:81` → `:94`
- `src/app/groundownerportalscreen.tsx:203` → `:208`
- `src/app/hirerequestsscreen.tsx:98` → `:103`
- `src/app/joinrequestsscreen.tsx:196` → `:204`
- `src/app/livescorescreen.tsx:133` → `:136`
- `src/app/managechallengesscreen.tsx:138` → `:145`
- `src/app/managematchscreen.tsx:134` → `:138`
- `src/app/matchchatscreen.tsx:408` → `:480`
- `src/app/myfollowingscreen.tsx:139` → `:145`
- `src/app/mymatcheslistscreen.tsx:191` → `:197`
- `src/app/teaminvitescreen.tsx:255` → `:274`; `:266` → `:275` (both channels removed)

### Timers — all cleared
- `setInterval` `use-rate-limit.ts:52` and `:79` share one `timerRef`; `clearTimer()`
  (`:38-43`) is called before each reassign and in effect cleanup (`:92`). Single
  interval at a time. OK.
- `matchchatscreen.tsx:461` (8s read-receipt poll) → cleared `:479`; also gated by
  `active` and `foreground` (`:462`) so it idles when backgrounded.
- `newchallengescreen.tsx:266` (60s clock) → cleared `:267`.
- Every `setTimeout` site in the grep has a matching `clearTimeout` or is guarded by
  a `cancelled`/`active` flag. Minor: `_layout.tsx:112` (100ms initial-URL delay) is
  not explicitly cleared, but is guarded by `if (active)` (`:113`) and `active=false`
  on cleanup (`:120`), so no setState-after-unmount. Severity: P3 (cosmetic).

### Listeners — all removed
- `AppState` × 4 all removed: `use-nepal-today-date.ts:27`→`:33`;
  `use-unread-counts.ts:90`→`:101`/`:141`; `chatslistscreen.tsx:88`→`:92`;
  `matchchatscreen.tsx:288`→`:477`.
- `Linking.addEventListener('url')` × 2 removed: `auth.ts:242`→`:238`/`:249`
  (+ 5s `linkTimer` fallback `:245`, cleared `:239`/`:250`); `_layout.tsx:103`→`:121`.
- `Network.addNetworkStateListener` `offline-gate.tsx:84`→`:89` (+ `active` guard).
- `push-notifications.ts:132`/`:229` `sub.remove()`.
- `reporting.ts:163`/`:170` `window.addEventListener('error'/'unhandledrejection')`
  are global app-lifetime handlers (registered once in `reporting.init()`);
  intentionally never removed. Severity: P3 (informational — verify `init()` is
  idempotent so HMR/fast-refresh can't stack duplicate handlers).
- `supabase.ts:125` `callerSignal.addEventListener('abort', ..., { once: true })` —
  `once:true`; `:120` timer cleared at `:145`. OK.

### Auth subscriptions — all unsubscribed
- `use-unread-counts.ts:105` → `:142`
- `setnewpasswordscreen.tsx:99` → `:113` (+ `active=false`)
- `auth-session.tsx:33` → `:78` (+ `unsubscribeTokenRefresh()` `:79`)

### setState-after-unmount guards — present
Async loaders consistently guard before `setState`: `use-live-map-challenges.ts:33`,
`matchchatscreen.tsx:336/359/372/382/401/404/413/464/469/472`,
`teamprofiledetailscreen.tsx:226/243/249` (`isActive()`),
`use-paginated-list.ts:121/155` (`state.mounted` + `requestId` race guard),
`use-rate-limit.ts:71-73` (`cancelled` + `queueMicrotask`). No unguarded
post-await setState found in the audited set.

### Image handling — strong
- `src/components/ui/CachedImage.tsx` wraps `expo-image` with `cachePolicy='memory-disk'`
  (`:34`), blurhash placeholder (`:18`/`:36`), `transition` (`:33`), `recyclingKey`
  (`:78`), and an `onError` fallback to an icon (`:52-66`, `:83`). Accepts caller
  `style` for fixed dimensions.
- `src/components/ui/Avatar.tsx:43-60` uses `expo-image` with explicit width/height
  from `SIZE_MAP` (`:18-23`), `cachePolicy='memory-disk'`, blurhash placeholder,
  `recyclingKey`. **Gap:** no `onError` handler — if the URI 404s it shows blank
  instead of falling back to initials. Severity: P2.
- `src/components/brand-logo.tsx:30-33` uses raw RN `Image` for a **local** bundled
  asset (`require(...)`) with fixed `width/height` and `resizeMode='contain'`. Sized,
  no network. OK.
- Only **1** raw `<Image ...>` JSX exists in the whole tree (brand-logo, local asset).
  All network images route through `CachedImage`/`Avatar`. Unsized network images: 0.

### Signed URLs / storage — no refetch-per-render risk
- `src/lib/storage.ts:244` `getImageUrl()` is a **pure string builder** returning a
  stable public Cloudinary delivery URL (`f_auto,q_auto`, `:248`) — it is NOT a
  Supabase `createSignedUrl` and does NOT expire. No `createSignedUrl` call sites exist.
  Therefore the classic "signed URL refetched every render / expires mid-session"
  anti-pattern is **not present**.
- ~30 `getImageUrl` call sites all invoke it once inside async loaders and store the
  result in state (e.g. `leaderboardscreen.tsx:168-186`, `userprofilescreen.tsx:292`,
  `teamprofiledetailscreen.tsx:224`), so URLs are not rebuilt per render.
- **Note/inaccuracy:** `Avatar.tsx:52-53` comment says "Signed URLs are stable for an
  hour" — misleading; URLs are unsigned and permanent. Behavior is fine; only the
  comment is wrong. Severity: P3.
- Upload path (`storage.ts:165`) does client-side resize+compress before upload
  (`compressImage` `:74`, bucket max dims `:41-45`) — good for memory + 2G.

### Mount-gated vs focus-gated subscriptions
- Realtime channels are **focus-gated** via `useFocusEffect` (correct — they stop on
  blur): realtime-service, live-map, community-feed, match-chat, notifications, etc.
- `use-unread-counts.ts` badge channel is **mount-gated** (`useEffect` `:71`) and is a
  single global hook (badge lives in the tab layout). Intentional; foreground-gated
  via `AppState` (`:90-95`). Acceptable.

---

## 3. Counts / metrics (current tree)

| Resource | Created | Cleaned | Paired |
|---|---|---|---|
| Realtime channels (`.channel(`) | 20 | 20 `removeChannel` | ✅ 20/20 |
| `.subscribe(` (non-test) | 20 | — | matches 20 channels |
| `setInterval` | 4 | 4 cleared (3 refs) | ✅ |
| `setTimeout` (non-test) | ~22 | matched clear or `active`/`cancelled` guard | ✅ (1 P3 uncleared-but-guarded `_layout.tsx:112`) |
| `AppState` listeners | 4 | 4 removed | ✅ 4/4 |
| `Linking` url listeners | 2 | 2 removed | ✅ |
| Network/other listeners | `offline-gate` 1 | 1 removed | ✅ |
| `onAuthStateChange` | 3 | 3 unsubscribed | ✅ 3/3 |
| `createSignedUrl` call sites | 0 | n/a (uses stable public URLs) | — |
| `getImageUrl` call sites | ~30 | all cached in state | — |
| Raw `<Image>` JSX | 1 (local asset, sized) | — | 0 unsized network images |
| `<CachedImage>` / `<Avatar>` | 6 / many | sized + cached | ✅ |

Prior audit reported 22/22 channels, 5/5 intervals, 4/4 AppState, 3/3 auth.
**Current tree: 20/20 channels, 4/4 intervals, 4/4 AppState, 3/3 auth.** Counts
dropped (tree edited between audits) but pairing remains complete — **no regressions**.

---

## 4. Quick wins

1. **P2 — Avatar has no error fallback.** Add `onError` to `Avatar.tsx:43` to render
   the initials `View` (already built at `:64-89`) when the image fails, matching
   `CachedImage.tsx:52`. Currently a broken avatar URI shows a blank tile.
2. **P3 — Misleading comment.** Fix `Avatar.tsx:52-53` ("stable for an hour") — URLs
   from `storage.ts:244` are unsigned/permanent. Comment only; behavior correct.
3. **P3 — Uncleared (but guarded) timer.** `_layout.tsx:112` initial-URL `setTimeout`
   could be captured and cleared in the cleanup at `:119` for exactness; currently
   harmless due to the `active` guard.
4. **P3 — Global error handlers.** Confirm `reporting.init()` (`reporting.ts:163/170`)
   is idempotent so Fast-Refresh in dev cannot stack duplicate `window` handlers.
5. **P3 — Channel-name uniqueness.** `use-unread-counts.ts:114` already uses a unique
   channel name for StrictMode/fast-refresh overlap. Consider the same for the static
   names (`challenge-feed`, `open-spot-feed`, `community-feed`, `live-score-screen`) if
   two screens ever mount the same feed concurrently.

---

## 5. Open questions / shared-change requests

- **Central realtime manager + cleanup hook (request to orchestrator).** There are 20
  hand-rolled `useFocusEffect` + `supabase.channel(...)` + `removeChannel` blocks with
  near-identical debounce/`realtimeStatusLogger`/active-guard scaffolding. Propose a
  shared `useRealtimeChannel(name, handlers, { debounceMs })` hook (or a small realtime
  manager) that owns subscribe + guaranteed cleanup, so future screens can't reintroduce
  a leak by forgetting `removeChannel`/`cancel`. This would collapse
  realtime-service.ts, CommunityFeedScreen.tsx, livescorescreen.tsx, managechallenges*,
  myfollowing*, hirerequests*, groundowner* and the per-screen feed blocks to one line each.
- **Shared image primitive decision.** Two image wrappers exist (`CachedImage`, `Avatar`)
  both correctly on `expo-image`. Should `Avatar` reuse `CachedImage` internally (and gain
  its `onError` fallback) to avoid drift? Orchestrator call.
- **Storage abstraction naming.** `getImageUrl` is a stable public URL builder, not a
  signed-URL fetcher. If a future requirement needs genuinely expiring/private assets,
  this is where signed-URL caching would need to be introduced — flagging so the
  architecture owner is aware the current "no refetch" property depends on assets being
  public.
- **UNVERIFIED:** Whether any of the 20 realtime tables are in the Supabase publication
  is a DB-side concern outside this runtime audit; channel creation/cleanup is correct
  regardless.
