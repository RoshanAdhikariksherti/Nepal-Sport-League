# Deploy & test the referral system on the HOSTED Supabase project

Target: **Nepal Sport League** — `hqpaaswzpgpaqgttacam.supabase.co` (production, already `supabase link`-ed).

> Verified 2026-12-18 with `supabase migration list --remote`: the project is
> **8 migrations behind**. Everything up to `20261216000001` is applied; the
> referral **core** (`20261213000001`, `20261214000001`) **is live**. Pending:
>
> ```
> 20261216000002
> 20261217000001  harden invitation & referral system
> 20261217000002  revoke anon grant on referral_badge_definitions
> 20261217000003  fix export_my_account_data columns
> 20261217000004  push outbox exponential backoff
> 20261217000005  chat messaging privacy hardening
> 20261218000001  ground pricing type
> 20261218000002  referral dashboard team-badge progress (new)
> ```

---

## A. Deploy migrations to the server

**Option 1 — full push (recommended, applies all 8 in order):**
```bash
supabase db push          # targets the linked project (production)
```
It will connect with the stored login. If it asks for the DB password, use the
project's database password (Dashboard → Project Settings → Database).

**Option 2 — apply only the referral change, via SQL Editor (lowest blast radius):**
Paste and run just `supabase/migrations/20261218000002_referral_dashboard_team_badge_progress.sql`
in the dashboard SQL Editor. (Do the same for `20261217000001` if you want the
referral hardening too.) Use this if you don't want to push the unrelated
chat/export/ground migrations right now.

**After pushing**, confirm:
```bash
supabase migration list --remote   # the 8 should now show a remote timestamp
```

---

## B. Set up real WhatsApp delivery (Meta Cloud API)

Needed for the OTP + invitation **server** delivery. Get values from
[Meta for Developers](https://developers.facebook.com/) → your WhatsApp app:

```bash
supabase secrets set \
  WHATSAPP_ACCESS_TOKEN=<permanent token from the WhatsApp app> \
  WHATSAPP_PHONE_NUMBER_ID=<phone number id> \
  WHATSAPP_TEMPLATE_NAME=<approved template name, e.g. nsl_otp_verification> \
  WHATSAPP_TEMPLATE_LANG=en \
  OTP_HASH_SECRET=<random string, 32+ chars> \
  WHATSAPP_ALLOWED_ORIGINS=https://nepalsportleague.com,https://app.nepalsportleague.com
```

Notes:
- `OTP_HASH_SECRET` must be **≥ 32 chars** (the code rejects shorter) and must be
  the **same** value used by `send-whatsapp-otp` and `verify-whatsapp-otp`.
  Generate one: `openssl rand -hex 32`.
- A **template** is required by Meta for business-initiated OTP messages; free
  text only works inside a 24-hour user-initiated window.
- `SUPABASE_SERVICE_ROLE_KEY` is auto-available to functions; don't set it as a
  client secret.

Redeploy functions after changing secrets (secrets apply on next invocation, but
redeploy if code changed):
```bash
supabase functions deploy send-whatsapp-otp verify-whatsapp-otp send-invitation-code send-referral-invitation
```

---

## C. Test the flow WITHOUT WhatsApp creds (hosted)

Use `supabase/dev_no_creds_referral_test.sql`:
1. In the app: sign up an **inviter**, open **Invite & Earn**, copy the code.
2. Sign up an **invitee** entering that code → creates a `pending` attribution.
3. Open `supabase/dev_no_creds_referral_test.sql`, set the two emails, run it in
   the SQL Editor. It simulates the invitee's phone verification + onboarding and
   runs the real `private.try_credit_referral`, then prints the result.
4. Reload the inviter's dashboard → Verified Referrals +1, ledger entry, badges advance.

(The invitation "Send via WhatsApp" button will report "not configured" without
creds — use the **"Share Directly in WhatsApp"** deep link, which needs no server
creds, to actually message a friend.)

---

## D. Verify server state

Run `supabase/dev_verify_referral_state.sql` in the SQL Editor. It checks:
- the referral functions exist,
- `get_referral_dashboard` exposes `team_referral_progress` / `verified_team_progress`
  (true only after B/A deploys `20261218000002`),
- the core tables + 4 badge definitions exist,
- which referral migrations are recorded as applied.

---

## E. Teams phase — (a) directed challenges + (c) server-side gender filter

Both built forward-only, deployed to production (`hqpaaswzpgpaqgttacam`), and
verified live. Static gate for the whole phase: `tsc` 0 errors · `npm test`
454/454 · `check-schema` OK (117 RPCs) · `eslint` clean.

### (a) Directed challenges — "Challenge This Team"
Flow: A's captain posts a challenge targeting B (`challenges.target_team_id`) →
B's captain accepts → a real match is created (mirrors `decide_challenge_request`:
matches + conversation + lineups + notifications). B can also decline (un-directs).

- Migration: `supabase/migrations/20261218000004_directed_challenges.sql`
  - `challenges.target_team_id uuid` (+ partial index)
  - `create_challenge(..., p_target_team_id uuid default null)` — validated (active, ≠host, same sport), notifies B's admins
  - `list_directed_challenges()` — open challenges aimed at teams I manage
  - `respond_directed_challenge(p_challenge_id, p_accept)` — B accepts/declines
- UI: `realtime-service.ts` (addChallenge param), `newchallengescreen.tsx` (target
  banner + pass), `teamprofiledetailscreen.tsx` ("Challenge This Team" → target),
  `challengedetailscreen.tsx` (invited-team Accept/Decline), `openchallengesscreen.tsx`
  ("For your team" filter).

Production verification (`supabase db query --remote`, read-only):
```
target_team_id column present : 1
create_challenge overloads    : 1   sig ends: ..., p_league_id uuid, p_target_team_id uuid
list_directed_challenges + respond_directed_challenge exist : 2
grants on both new fns        : authenticated=X
schema_migrations recorded    : 20261218000004 = 1
```

End-to-end test (`supabase/dev_directed_challenge_test.sql`, self-cleaning, run on prod):
```
result: PASS
setup: A_team=fbb220b5… B_team=c89cb762… sport=1
A creates directed challenge: ok — 5dc9d94a…
B accepts -> match: ok — 14e5f221…
verify: challenge.status=confirmed target_ok=t match_ok=t lineups=6 chat=t notifications=4
cleanup: test rows + outbox removed
```
Post-run residue: `challenges=0, matches=0, notification_outbox=0` (production untouched).

### (c) Server-side gender/division filter (Team Directory)
Division is a `[Category: Men|Women|Co-ed]` tag inside `teams.about` (parsed by
`parseTeamGender`), NOT a column — so the filter was added to `search_teams`, not a
new column.

- Migration: `supabase/migrations/20261218000003_search_teams_gender_filter.sql`
  - `search_teams(..., p_gender text default null)` filters on the same tag.
- UI: `teamdirectoryscreen.tsx` now sends `p_gender` and refetches on filter change
  (was client-side over loaded pages only).

Production verification:
```
search_teams overloads : 1
signature              : ..., p_entity_type text, p_gender text
grants                 : authenticated / anon / service_role / postgres
schema_migrations recorded : 20261218000003 = 1
```

### Changed files (this phase)
```
NEW  supabase/migrations/20261218000003_search_teams_gender_filter.sql   (deployed)
NEW  supabase/migrations/20261218000004_directed_challenges.sql          (deployed)
NEW  supabase/dev_directed_challenge_test.sql                            (self-cleaning E2E test)
MOD  src/app/teamdirectoryscreen.tsx        (c: p_gender + refetch)
MOD  src/lib/realtime-service.ts            (a: targetTeamId)
MOD  src/app/newchallengescreen.tsx         (a: target banner + pass)
MOD  src/app/teamprofiledetailscreen.tsx    (a: pass target)
MOD  src/app/challengedetailscreen.tsx      (a: invited-team accept/decline)
MOD  src/app/openchallengesscreen.tsx       (a: "For your team" filter)
MOD  supabase/migration-ledger.json + supabase/sync_schema_migrations.sql (db:ledger)
```

### Honest status
- **DB layer: deployed + verified live** (RPCs/columns/grants confirmed) and the
  (a) flow **passed an actual end-to-end run on production** (self-cleaned).
- **App UI not device-clicked** — the screens are wired and typecheck, but a real
  tap-through on a device (post `npx expo start`) is still recommended.
- Re-run the E2E check anytime: paste `supabase/dev_directed_challenge_test.sql`
  into the SQL Editor of **hqpaaswzpgpaqgttacam** (NOT a local/empty project — that
  throws `relation "public.teams" does not exist`).
