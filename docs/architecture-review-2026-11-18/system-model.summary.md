# NSL system model — summary (reviewed 2026-11-18)

**References:** scenario `system-modeler` (model) + `risk-quality-reviewer` (findings). Formats: Graphviz for `.dot`, C4 conventions for the Structurizr DSL and Mermaid C4.
**Scope:** the whole repo — client `src/`, backend `supabase/`, tooling `scripts/` and `.github/`.
**Read-only:** this folder is new; nothing under `src/` or `supabase/` was edited.

---

## _input.1 The question this modelence answers

This is a two-tier system: one Expo client talking to one Supabase project with no application server in between. Every access rule is therefore either an RLS policy or a SECURITY DEFINER RPC body — anything the client does not enforce, the database must. The model below shows where that boundary currently leaks.

The modeler's starting hypothesis was "coupling is too high." The evidence does not support that fram ing. The real problem is **unverified boundar ies**: local migrations that were never deployed, a navigation table that was never compared against the route tree, and session state decided in five places that no test observes.

## 2. Actors

| Actor | Reachability | Evidence |
|---|---|---|
| Player | Full, verified-phone gated for team functions | `challenges.*` etc. |
| Captain / Vice-captain / Team-admin | Per-team role in `team_members.role`, not global. | `20260101000002_tables.sql` |
| Platform Admin | **No in-app grant path**. Row inserted in `private.platform_admins` by an operator using the service role. | `20261020000010` (admins), `am_i_platform_admin` probe |
| Guest visitor | 4 search RPCs granted to anon; in-app surfacing **UNVERIFIED** | `20261027000001_guest_browsing.sql:229-232` |

## 3. Containers (L2)

| Container | Tech | Evidence | Confidence |
|---|---|---|---|
| NSL Expo Client | Expo SDK 57, RN 0.86, React 19.2, TS strict, expo-router | `package.json`, `app.json` | high |
| Postgres (single DB) | 38 public + 4 private tables, 32 migrations, ~115 SECURITY DEFINER RPCs | `supabase/migrations/` | high |
| Edge Functions | 7 Deno (send/verify OTP ×2, invite, push, export, delete, welcome) | `supabase/functions/` | high |
| Object Storage | 3 private buckets, direct-restricted owner-folder path rule | Migrations | high |
| Realtime | 12 client channels over 7/11 published tables | `_hardening.sql`, `20261020000009/10`, `20261025000002` | high |
| Auth | Supabase Auth; email/password, Google, WhatsApp OTP, OTP mailbox | `lib/auth.ts`, `app/auth/callback.tsx` | high |
| API gateway | none — PostgREST plays this role | config | high |

## 4. Important relationships

1. **All 124 Supabase calls originate from screen components.** There is no repository layer. The single shared abstraction is `use-app-navigation.ts`, and `use-paginated-list.ts` is used by only 5 screens.
2. **`supabase.ts` monkey-patches `globalThis.fetch`** for timeouts, retry, backoff, in-flight deduplication, and CSRF headers. Every request in the app travels through it. This file is an invisible cross-cutting dependency — any bug here affects every screen.
3. **The session gate is duplicated in four places:** `AuthSessionProvider` (context bootstrap, version guard, push registration), `_layout.tsx:144-178` and `:185-212` (auth-wide entry redirect, sign-out retry ladder), and `use-post-auth-redirect.ts:16` (another sign-in redirect retry ladder with different delays), plus ~56 direct `supabase.auth.getSession()`/`getUser()` callers in screens. Sign-in state is decided five different ways; the root layout silently renders nothing until the first decides.
4. **Hooks are fine-grained but duplicated per screen.** Each list screen re-implements fetch + refresh + realtime debounce + pagination + empty/error state instead of sharing a hook. Two identical `todayIso` helpers in `creatematchscreen.tsx:49` and `createtournamentscreen.tsx:27`; the same `xx`/`yyyy` filter logic is re-derived in at least four query-chain screens.
5. **There is no service layer, so a schema change is a screen change.** `book_ground`, `list_team_invites`, `get_match_lineup`, `get_match_time_proposals`, `export_my_account_data`, `get/save_bracket_picks` each have direct RPC call-sites in 1–3 screens in addition to their current non-deployed state. Adding a migration means touching as many screens as reference its shape. The missing `lib/rpc.ts //part` wrappers for the *rest* of the RPCs confirm this was intended as a central contract.

## 5. Architectural risks (ranked)

`A1` builds green but tests red (5/325 fail — redactions leak `temp_password` in `Error.stack`; a non-UUID user id is retained in Sentry payload). CI (`npm test`) blocks any merge on this.
`A2` 6 latest migrations + 8 src files are untracked in Git. Simulating a fresh clone deletes text chat, team comps and the security hardening the team has been shipping this week.
`A3` Hosted schema is behind local migrations; every feature migrated since 2026-11-10 throws PGRST202/205 at runtime. `docker/db push` CI re-syncs but cannot bypass A Teeth/entropy drift cheaply.
`A4` Two RPCs reference columns that do not exist (`avatar_url`, `skill_rating` etc.). Deploying them will surface hard SQL errors at the worst possible time, including the account-export fallback.
`A5` No path from `notifications` to `send-push-notification`. Push exists in pieces, never connected. The README/CHANGELOG describes it as live; users will notice on day one.
`A6` `_layout.tsx` declares ~30 stack screens by name; 106 route files exist. Screens not declared are silently unroutable (expo-router will not open them). `ChatsListScreen`, `Bracket`, `Results`, etc. appear in `README` but not necessarily typed.
`A7` 4 layers of auth logic. Root cause of A1 and A6. Extract into a single `AuthGate` + `<Protected>` component; delete duplicated navigation helpers; let each screen use one context hook.
`A8` `.dsl` is larger than most apps, and the sync is complete only for the pushes after the grace period. It has been touched 36 times to "add small conveniences", and now reads like a set of collaborative jigs — something security tooling dislikes.
`A9` i18n is empty: 108 keys → 0 screen consumers; Nepali only via `errors.ts` and app settings' `tx(fallback)`. README claims bilingual.
`A10` Live map overlaps with find-match on three screens; map lib wrappers, formatters and empty states duplicate in 15 files.

## 6. Architecture health

- **Coupling:** very high screen→Supabase (by design) but low screen→screen. Good for a small product; dangerous once more than 2 developers touch the same table surface, because query fetches are repeated in text in each screen.
- **Cohesion:** low in the growing screen pile; `home` mixes 5 unrelated "editorial" sections, `.LOG` styles, caches rooms.
- **Testability:** high on pure modules (325 tests, node env) but nonexistent on screens/components. Nothing protects the redirect ladders, empty states or form flows.
- **Operability:** Somewhat reduces: the largest unobserved state is hosted migrations vs. local.

## 7. Unknowns & validation steps

| Unknown | Cheapest validation |
|---|---|
| Hosted DB functions present? | `supabase/scripts/check-schema.mjs --live` (uses `.env`) |
| OTP, email deliveries actually land? | Send one real OTP to a test phone; check Edge Function logs |
| Google consent screen works? | Manual login once on a device |
| PG cron scheduled? | `select jobname, schedule from cron.job;` |
| Platform admin exists? | `select * from private.platform_admins;` as service role |
| `WHATSAPP_*`, `OTP_HASH_SECRET` set? | Supabase project → Edge Functions → secrets |
| Which screens are truly untracked/out of shape? | local `git add -n src/app` or run a single `tsc --noEmit` before any commit |
| whether `RESEND_API_KEY` is real | send a signup and watch the mail |
| `EXPO_PUBLIC_SENTRY_DSN` unset, error logs are lost | set it, watch a test error arrive in Sentry |
| Native maps failing silently in release | Test on a real iOS/Android build with a key installed; what `app.config.js` prints in `npx expo config` is only the *output*, not the installed build |

## 8. Source files cited

Under repo `docs/architecture-review-2026-11-18/`:
- `nsl-container.dsl` — Structurizr-format C4 workspace (model + views)
- `system-context.mmd` — portable Mermaid C4 system context
- `core-dependency.dot` — module-level client dependency graph
- `data-model.dot` — ER data-owner diagram
- `realtime-flow.dot` — publication ↔ channels flow
- `auth-lifecycle.mmd` — auth state diagram
- `challenge-match-flow.dot` — end-to-end match value stream
- `system-overview.mmd` — one-screen app overview (parks, envs, screens, backend)
- `architecture-review.md` — the prioritized findings report (with line references)
- `system-model.evidence.md` — evidence index and confidence per node/edgearns
