# Lists & Rendering Audit (Phase-0 baseline)

Auditor: **Auditor-Lists** · Read-only inspection · Repo: `nepal-sport-league` (Expo + expo-router, RN/TS)

## 1. Scope & method

- Enumerated every list surface under `src/app/**` and `src/components/**` via `rg` for `FlatList` / `SectionList` / `FlashList` / `ScrollView` + `.map`, then read the representative and highest-risk screens in full.
- Checked each virtualized list for: `keyExtractor` presence and stability, inline vs. `useCallback` `renderItem`, inline object/array style allocation inside items, `extraData`, windowing/`listPerfProps`, `React.memo` on row components, and `useMemo` on derived arrays.
- Distinguished **decorative/static** index keys (shimmer, star ratings, onboarding dots, floodlights) from **data-driven** index keys.
- Inspected the shared helper `src/lib/list-perf.ts` and the `Screen` wrapper (`src/components/ui/Screen.tsx`) — note `Screen` defaults to `scroll = true` (a `ScrollView`), so any `.map` inside `<Screen>` without `scroll={false}` is a ScrollView+map surface.
- **Baseline credit:** the codebase has clearly already had a list-perf pass. A shared `listPerfProps` (windowing + Android `removeClippedSubviews`) is applied on most `FlatList`s, `keyExtractor` is present on **all 40** `FlatList` instances, most screens use `useMemo` for filtered/derived arrays, and several screens use stable IDs + `useCallback` renderers + `extraData`. Findings below are the remaining gaps, not a from-scratch rewrite.

## 2. Findings

| ID | file:line | category | severity | finding | why |
|----|-----------|----------|----------|---------|-----|
| L-01 | `src/app/appnotificationscreen.tsx:192` | re-render / virtualization | P2 | Paginated (infinite `loadMore`) list uses an **inline `renderItem={({ item }) => …}`** arrow with a non-memo row. | This is the one *unbounded* growable list (paging). A new `renderItem` identity each render + non-memo row forces every visible notification to re-render on every state change (filter toggle, unread badge, loadingMore spinner). Highest-value memoization target. |
| L-02 | `src/app/teamplayerscreen.tsx:233` | key stability | P2 | `keyExtractor={(player, index) => (player.user_id ? \`${player.user_id}-${index}\` : \`private-${index}\`)}`. | Appending `index` makes the key change when the list is filtered/reordered (search box present), defeating cell reconciliation; `private-${index}` is fully index-based. Prefer `player.user_id` alone (or `player.id`). |
| L-03 | `src/app/lineupscreen.tsx:460`, `src/app/teamprofiledetailscreen.tsx:642` | key stability | P2 | `key={\`${member.user_id ?? 'private'}-${index}\`}` in `squad.map`. | Same index-in-key issue as L-02 on squad lists; reorders (e.g. selection changes) re-key rows. |
| L-04 | `src/app/reviewsscreen.tsx:226` | key stability + derived array | P2 | `visible.map((review, index) => <View key={\`${review.rater}-${index}\`}>`; `visible` computed without `useMemo` (121); filter-chip counts call `reviews.filter(...).length` inline (204-210). | Index in key; plus three full array scans re-run on every render inside the chip labels. Reviews grow with matches played. |
| L-05 | `src/app/singleplayerprofilescreen.tsx:372` | key stability | P2 | `profile.reviews.map((review, index) => <View key={\`${review.created_at}-${index}\`}>`. | Index in key on a data list; `created_at` alone (or a review id) would be stable. |
| L-06 | `src/components/community/CommunityFeedScreen.tsx:144,220,264,313` + `812-858` | memoization / inline allocation | P2 | Feed card components (`PostCard`, `ChallengeCard`, `SpotCard`, `RecruitmentCard`) are **not** `React.memo`'d, and `renderItem` passes inline arrow handlers (`onOpenTeam={() => …}`, `onLike={() => …}`, `onComment={() => …}`). | Any parent state change (e.g. `toggleLike` rebuilding `posts` at 733) re-renders every visible card; new handler closures allocated per render. `renderItem`/`keyExtractor`/`listHeader`/`listEmpty` are already `useCallback`/`useMemo` — only the row components and their handlers remain. |
| L-07 | `src/app/leaderboardscreen.tsx:338,384,430` | inline renderItem | P2 | Three `FlatList`s use inline `renderItem={({ item, index }) => …}` (non-`useCallback`). | New function identity per render. Data is capped at 50 and windowed via `listPerfProps`, so impact is bounded, but a `useCallback` renderer + memo row would match the quality of `chatslistscreen`. (`index` here is used for rank display, which is legitimate — not a key issue.) |
| L-08 | `src/app/myfollowingscreen.tsx:275,328`; `src/app/hirerequestsscreen.tsx:196`; `src/app/teampostsfeedscreen.tsx:383`; `src/app/findmatch.tsx:252` | inline renderItem | P2 | `renderItem={({ item }) => …}` inline (not `useCallback`), rows not memoized. | Same allocation/reconciliation cost as L-07; several of these lists are follow/request/feed data that can grow. `findmatch.tsx:360` already uses a `useCallback` `renderListingCard` for its main list — the pattern exists and should be applied to the secondary list too. |
| L-09 | `src/app/matchhistoryscreen.tsx:360`; `src/app/postopenspotsscreen.tsx:394,470`; `src/app/resultsscreen.tsx:322`; `src/app/openchallengesscreen.tsx:242`; `src/app/reviewsscreen.tsx:226` | ScrollView + `.map` (no virtualization) | P2 | Growable data lists rendered as `.map` inside a `Screen`/`ScrollView` responsive grid instead of a virtualized `FlatList` (`numColumns`). | All are bounded by API `p_limit` (~40-50) and use stable keys + `useMemo` filtering, so this is **not** P1 — but rows mount eagerly (no windowing). If any of these limits are raised or made infinite-scroll, they should move to `FlatList` with `listPerfProps`. |
| L-10 | `src/components/community/CommunityFeedScreen.tsx:162,188,340`; `src/app/appnotificationscreen.tsx:178` | inline style objects | P2 | Inline object styles inside item renderers, e.g. `[styles.card, { borderLeftColor: colors.accent }]`, `{ flexDirection: 'row', … }` (188), `{ fontWeight: '600', marginTop: 4 }` (340), footer `{ paddingVertical: 16 }` (178). | New style objects allocated per render per row; combined with non-memo rows (L-06) this is wasted work. Minor individually, additive across a feed. |
| L-11 | repo-wide | memoization coverage | P2 | Only **1** file uses `React.memo` (`src/app/matchchatscreen.tsx:78` `MessageRow`). No shared memoized list-row primitive exists in `src/components/ui/**`. | Directories/feeds/notifications all re-render rows on unrelated state. A memoized row + stable `useCallback` handlers is the recurring fix; a shared `ListRow`/card primitive would centralize it. |

### Notes on already-good patterns (no action needed)
- `src/lib/list-perf.ts` — shared windowing (`initialNumToRender`, `maxToRenderPerBatch`, `windowSize`, Android-only `removeClippedSubviews`) applied on most `FlatList`s.
- `src/app/chatslistscreen.tsx:224,236` — `useCallback` `renderChat`, `extraData={chatFor}`, `keyExtractor`, paginated via `usePaginatedList`.
- `src/app/matchchatscreen.tsx:78,715,819,828` — memoized `MessageRow`, `useCallback` `renderMessage`, `keyExtractor`, `maintainVisibleContentPosition`, windowing. Exemplary.
- `src/app/playersdirectoryscreen.tsx:193,313` — `useCallback` `renderPlayer`, `extraData={chatFor}`, `key={\`players-${columns}\`}` on the responsive grid.
- `src/components/community/CommunityFeedScreen.tsx:758,787,860,862` — `useMemo` on derived arrays and `listHeader`/`listEmpty`, `useCallback` `keyExtractor`, debounced realtime.

## 3. Counts / metrics

- `FlatList` instances: **40** across **32** files. `SectionList`: **0**. `FlashList`: **0**.
- `keyExtractor` present: **40/40** → **missing-keyExtractor count = 0**.
- `index` used in keys (data-driven lists, excluding decorative): **5** → `teamplayerscreen.tsx:233`, `lineupscreen.tsx:460`, `teamprofiledetailscreen.tsx:642`, `singleplayerprofilescreen.tsx:372`, `reviewsscreen.tsx:226`.
- `renderItem` as inline arrow (not `useCallback`): **32 files** flagged; `useCallback`/named renderers used in only ~4 (`chatslistscreen`, `matchchatscreen`, `CommunityFeedScreen`, `playersdirectoryscreen`, + `findmatch` main list).
- Memoized row components: **1** (`MessageRow`). Non-memo item renderers: effectively **all other** list rows (~39 `FlatList`s + every ScrollView+map grid).
- `extraData` used: **2** (`chatslistscreen.tsx:236`, `playersdirectoryscreen.tsx:313`).
- Growable lists on ScrollView+`.map` (no virtualization): **5** confirmed (L-09); all currently bounded by API limit.

## 4. Quick wins

1. **L-01** `appnotificationscreen.tsx:192` — wrap the notification row in `React.memo` and hoist `renderItem` into a `useCallback` (add `extraData` for the read/unread + filter state). Single unbounded list; biggest scroll cost.
2. **L-02/L-03/L-04/L-05** — drop the `-${index}` suffix from data keys; use the entity id (`user_id`, `id`, `request_id`, `created_at`) alone. 5 one-line edits.
3. **L-06** `CommunityFeedScreen` — add `React.memo` to the four card components and stabilize handlers (or pass `item` + a single dispatch handler) so a like-toggle re-renders one card, not the feed.
4. **L-07/L-08** — convert remaining inline `renderItem` arrows to `useCallback` (pattern already in `chatslistscreen`/`playersdirectory`).
5. **L-04** — `useMemo` the `visible` array and the three chip counts in `reviewsscreen`.

## 5. Open questions / shared-change requests

- **Shared memoized list-row primitive (propose, do not change):** there is no `src/components/ui` list-row/card primitive that is memoized. A shared `MemoListRow`/card wrapper (props: stable `item`, `onPress` via `useCallback`, style from theme) would let L-01/L-06/L-07/L-08/L-11 be fixed once instead of per-screen. Owned by the UI-kit team — I have not modified it.
- **`listPerfProps` adoption gap:** not every `FlatList` spreads `listPerfProps` (e.g. some admin/report screens). Confirm whether the remaining lists intentionally omit it (short fixed lists) or were missed. *To confirm: grep each `<FlatList` for `listPerfProps` vs. defaults.*
- **L-09 virtualization threshold:** ScrollView+map is acceptable while lists stay ≤50. Confirm the API `p_limit` for `matchhistory`, `postopenspots`, `results`, `openchallenges` is a hard cap and not a first page of an infinite feed. If any becomes paginated, they must move to `FlatList` (P1). *UNVERIFIED: server-side pagination behavior for these RPCs.*
- **`index` for rank display vs. key:** `leaderboardscreen.tsx:338/384/430` uses `index` for rank fallback (`item.rank ?? index + 1`) which is correct; only the *key* usage is the concern. No change needed to rank logic.
- **`UNVERIFIED`:** runtime re-render cost of L-06/L-01 is inferred from code structure (non-memo + inline closures on state that changes), not measured. Recommend a `why-did-you-render` / Flipper React commit profile on a populated feed/notifications screen before prioritizing L-06/L-11 effort.
