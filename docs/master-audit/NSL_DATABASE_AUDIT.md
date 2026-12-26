# NSL Database Audit

**Date:** 2026-12-26  
**Project Ref:** `hqpaaswzpgpaqgttacam`

## Schema & Security Posture
- **Canonical Migrations:** 104 forward-only SQL migrations in `supabase/migrations/`.
- **Static + Live Schema Contract (`npm run check:schema:live`):** **PASS** — 144 RPCs and 35 tables referenced by `src/` exist in migrations and resolve on production.
- **RLS & Anon Protection:** Verified via live REST probe — anonymous `SELECT` on `sports`, `grounds`, `teams`, `profiles`, `challenges`, `matches`, `team_posts` returns `401 / 42501 permission denied`.
- **Recent Local Hardening Migrations (pending controlled prod apply):**
  - `20261226000003_grant_team_post_comments_select.sql`
  - `20261226000004_phase1_security_db_hardening.sql` (step-up gated `delete_account_for_user` / `export_account_data_for_user`, `mark_message_read` / `get_unread_count` membership checks, `get_match_lineup` privacy/block filtering, `search_teams` gender allowlist, `get_referral_dashboard` VOLATILE fix, `leave_league` row lock, indexes)
  - `20261226000005_phase1_completion.sql` (welcome email idempotency/rate-limit, Cloudinary upload quota, 11-sport challenge/bracket support, privacy/block checks in follows/votes/search, public guest browsing RPCs)

## Production Database Safety Constraints
- Never run `supabase db reset` against production.
- Never run blanket `supabase db push` (out-of-order migration ledger on remote).
- Apply pending migrations individually with `supabase db query --remote --yes --file <migration.sql>` after provisioning `SUPABASE_ACCESS_TOKEN`.
