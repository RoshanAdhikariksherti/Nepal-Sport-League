# NSL Backend & Database Audit

**Date:** 2026-12-26  
**Supabase Target:** `https://hqpaaswzpgpaqgttacam.supabase.co`

## Live Connectivity & Schema Verification (Read-Only)
1. **GoTrue Auth Health:** `GET /auth/v1/health` → `200 OK` (`GoTrue v2.200.0`).
2. **REST / RLS Posture:** Anonymous `GET` against `sports`, `grounds`, `teams`, `profiles`, `challenges`, `matches`, `team_posts` returns `401 permission denied` (`42501`), confirming zero direct anon table read exposure.
3. **Live Schema Contract (`npm run check:schema:live`):** **PASS** — all **144 RPCs and 35 tables** referenced by `src/` resolve against the hosted production database.
4. **Local Edge Function Unit/Mock Suite (`npm run test:supabase-mocks`):** **PASS** — 205 pass, 1 skipped (requires local PG), 0 fail.

## Live Production Deployment Drift Discovered (Action Required with `SUPABASE_ACCESS_TOKEN`)

Probing `OPTIONS /functions/v1/<name>` against `hqpaaswzpgpaqgttacam.supabase.co` revealed live deployment drift relative to the hardened local repository:

| Edge Function | Live Prod Status | Local Repo Status | Required Action |
|---------------|------------------|-------------------|-----------------|
| `send-whatsapp-otp` | Deployed (403 on localhost origin — allowlist active) | Hardened | Up to date |
| `verify-whatsapp-otp` | Deployed (403 on localhost origin — allowlist active) | Hardened | Up to date |
| `send-invitation-code` | Deployed (403 on localhost origin) | Hardened | Up to date |
| `send-referral-invitation` | Deployed (403 on localhost origin) | Hardened | Up to date |
| `process-push-outbox` | Deployed (405 on OPTIONS — POST secret gated) | Hardened | Up to date |
| `sign-cloudinary-upload` | Deployed with **old `allow-origin: *`** | Hardened locally (origin allowlist + rate limit) | Redeploy function |
| `delete-account` | Deployed with **old `allow-origin: *`** | Hardened locally (step-up re-auth + origin allowlist) | Redeploy function |
| `welcome-email` | Deployed with **old `allow-origin: *`** | Hardened locally (idempotency + origin allowlist) | Redeploy function |
| `verify-ground-payment` | **404 NOT DEPLOYED** | Hardened locally (fail-closed `PAYMENTS_ENABLED`) | Deploy function |
| `export-account-data` | **404 NOT DEPLOYED** | Hardened locally (step-up re-auth + origin allowlist) | Deploy function |
| `send-push-notification` | **404 NOT DEPLOYED** | Hardened locally (origin allowlist) | Deploy function |

## Database Migrations Pending Controlled Production Application
104 canonical migrations exist locally (including `20261226000003_grant_team_post_comments_select.sql`, `20261226000004_phase1_security_db_hardening.sql`, `20261226000005_phase1_completion.sql`).  
**Safety rule:** Production has an out-of-order migration ledger — NEVER run `supabase db reset` or blanket `supabase db push`. Apply pending idempotent migrations individually via `supabase db query --remote --yes --file <migration.sql>` after provisioning `SUPABASE_ACCESS_TOKEN` and reviewing each file.
