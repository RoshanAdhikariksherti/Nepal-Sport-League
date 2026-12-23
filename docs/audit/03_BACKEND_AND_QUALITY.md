# Phase 3 — Backend Cross-Check & Quality

> **Remediation update (2026-12-22):** **G-05 ✅ FIXED** — `src/lib/storage.ts` now defaults to signed Cloudinary uploads (`USE_SIGNED_UPLOAD = env !== 'false'`); unsigned requires an explicit opt-out. **G-03 ✅ APPLIED** — the idempotent DO-block from `supabase/drafts/20261222000002_realtime_conversation_members.draft.sql` was run on remote `hqpaaswzpgpaqgttacam`; verified `conversation_members` now appears in `pg_publication_tables` for `supabase_realtime` (1 row). The Realtime/Storage findings below describe the pre-fix state.

## Verification gates (run this turn, real output)

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **PASS** exit 0 |
| Lint | `npx eslint .` | **0 errors, 67 warnings** (all `react-hooks/exhaustive-deps` on i18n `tx`) |
| Unit tests | `npx jest --silent` | **PASS** — 38 suites, **467/467** |
| Schema contract | `node scripts/check-schema.mjs` | **PASS** — 143 RPCs + 32 tables resolve |

## Code-quality greps (src/)

| Signal | Count | Verdict |
|---|---|---|
| TODO / FIXME / "coming soon" | **0** | clean |
| Empty catch blocks | **0** | clean |
| `mock`/`dummy`/`hardcoded`/`sample data` | 51, but **~all in `*.test.ts`** (mock Supabase clients); 1 real (`whatsapp-auth-client.ts`) | no mock data in screens |
| `: any` / `as any` casts | **94** | mostly route-params & Supabase error shapes; tech-debt, not blocking |
| `Alert.alert` call sites | **235** | many are legit confirm dialogs; a few are error-only surfacing (see gaps) |
| `setTimeout` | **44** | legit (debounce, cooldown, splash); no fake-latency stubs found |

## RPC resolution

- **Unresolved client RPCs: 0.** 150 distinct client RPC names (incl. `cachedRpc`/`invalidateRpc` and ternary `follow_user/unfollow_user`, `follow_team/unfollow_team`) all resolve to SQL in migrations.
- **Dead backend: 24 genuinely orphaned public functions** (defined, never called by client/edge/SQL):
  `set_home_location`, `set_vice_captain`, `set_member_position`, `cancel_join_request`, `withdraw_challenge_request`, `leave_match`, `close_spot_post`, `withdraw_spot_request`, `unregister_device_token`, `public_team_card`, `public_player_card`, `public_team_card_by_slug`, `accept_terms`, `admin_create_league`, `leave_league`, `list_my_leagues`, `list_my_spot_posts`, `update_typing_indicator`, `cleanup_old_typing`, `get_unread_count`, `record_phone_otp_failure`, `close_team_recruitment`, `list_my_ownership_claims`, `mark_invitation_code_as_used`.
  → Some are superseded by other paths (e.g. `get_my_home` used instead of `set_home_location`); several are **unused scaffolding** the user's "no dead code" rule dislikes. (12 more are intentionally server-side/cron — not counted as dead.)

## RLS

- **No table missing RLS.** Blanket enable (`20260101000004_rls.sql:10-12`) + explicit `ENABLE RLS` on later tables. 39 `ENABLE ROW LEVEL SECURITY` statements.
- 3 tables intentionally **deny-all** (RLS on, no policy, service-role/RPC only): `direct_conversation_pairs`, `phone_otp_codes`, `notification_outbox`.

## Realtime

- 20 tables in publication. **3 published but never subscribed:** `favorite_votes`, `ground_ownership_claims`, `ground_payment_transactions`.
- **Reverse gap (real bug):** `conversation_members` is subscribed (`src/hooks/use-unread-counts.ts:131`) but **not in the publication** → live unread-count updates won't fire; UI falls back to poll/refresh.

## Edge functions (11) — security posture

| Function | verify_jwt | Rate limit in-fn | Note |
|---|---|---|---|
| send-whatsapp-otp | **false** | yes | origin allowlist |
| verify-whatsapp-otp | **false** | no | origin allowlist |
| process-push-outbox | **false** | no | internal worker |
| verify-ground-payment | **false** | no | HMAC webhook (generic adapter only) |
| delete-account | true | no | CORS `*` |
| export-account-data | true | no | CORS `*`; **no step-up re-auth** |
| send-push-notification | true | no | CORS `*` |
| sign-cloudinary-upload | true | no | CORS `*` |
| welcome-email | true | no | CORS `*` |
| send-invitation-code | true | yes | — |
| send-referral-invitation | true | yes | — |

- **Deployment of each fn to the hosted project was NOT re-confirmed this cycle** (needs `supabase functions list`).

## Storage

- Buckets: **avatars, team-logos, post-images** (all `public=false`), policies gated by `private.is_team_captain`/`is_team_admin` + filename regex.
- Cloudinary ships **unsigned by default** (`EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD=false`); `nsl/` namespace isolation added 2026-12-21.

## Secrets / env

- No committed secrets (`.env` gitignored, only publishable key). Env vars referenced but requiring ops setup: `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD`, Cloudinary/WhatsApp provider creds, Google OAuth provider config, Google Maps SDK key (map view).
