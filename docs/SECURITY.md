# NSL — Security Guide

Honest summary: this backend is built so a normal user, a malicious user, or a stolen anon key cannot read or change anything they should not.
**No system is 100% hack-proof.** Before launch, get an independent penetration test and fix what it finds.

## 1. Threat model (what we defend against)
| Threat | Control |
|---|---|
| Anonymous internet user reading data | `anon` has zero table grants; only the 3 public share-card functions are callable |
| User reading/editing another user's data | RLS on every table + helper predicates (`can_see_profile`, `can_view_team`, `is_conv_member` …) |
| Direct table writes to cheat (stats, ratings, roles, scores) | Clients have **no** INSERT/UPDATE/DELETE on game tables; every change is a `SECURITY DEFINER` RPC that re-checks role & state |
| Privilege escalation (become captain, mark verified, fake admin) | Role columns not grantable; `platform_admins` private; verified flags set only by auth trigger |
| Race conditions (double accept, double rating) | `FOR UPDATE` row locks in fixed order; unique indexes; concurrent test included |
| Fake ratings / rating bombing | Only verified participants of a completed match, 7-day window, one per rater/ratee/match, no self-rating |
| Fake scores | Winner computed server-side; opponent must confirm; 3 attempts; auto-confirm after 48h |
| Spam / brute force | Per-user rate limits (`private.rate_limit`), invite codes stored hashed + throttled |
| Injection (SQL / unicode tricks) | Parameterised RPC only; `search_path = ''` on all definer functions; control & bidi characters rejected; LIKE wildcards escaped |
| Location leaks | Exact home only in private table, rounded to ~1 km, never returned to others |
| Stalking / harassment | Blocks hide both ways; chat only for captains in matches; report flow |
| Account deletion leaving data behind | Soft anonymisation, tokens/notifications/home deleted, teams handed over or closed |
| Stolen phone | Session stored in Keychain/Keystore (chunked SecureStore), `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` |
| Service key leak | Service key only in Edge Function env; app has anon key only |

## 2. Product decision you should know about
You originally wanted *anyone* to be able to rate. I restricted rating to **verified players who actually played that match** (within 7 days). Open rating is trivially abused (fake accounts boosting or bombing teams). If you want it looser, change `rate_player` / `rate_team` — but expect abuse.

## 3. Supabase dashboard checklist (must do — cannot be done from SQL)
- [ ] Auth → Email: **Confirm Email = OFF** only if intentionally allowing unverified inboxes to create usable accounts; Supabase will treat the address as confirmed and the profile trigger marks `email_verified = true`. Keep secure password change ON.
- [ ] Auth → Providers: enable only the social providers configured in the app; Google sign-in needs the Google OAuth client ID/secret and app redirect URL allow-listed
- [ ] Auth → Password: min length 10, require upper/lower/digits, **leaked password protection ON** (Pro plan)
- [ ] Auth → Keep Anonymous sign-ins disabled; the app uses verified email/password or configured OAuth providers
- [ ] Auth -> URL config: for installed native builds, allow `nepalsportleague://auth/callback` plus signup/recovery flow variants. For Expo Go development only, allow `exp://**/--/auth/callback**` because its callback host changes per session. For web, set Site URL to the canonical HTTPS origin, allow its exact `/auth/callback` URL, and set `EXPO_PUBLIC_WEB_URL` to that origin. Do not use a localhost URL for production.
- [ ] Auth -> Email Templates: no signup confirmation link is used when Confirm Email is off. Keep password recovery links on the app's configured redirect (`{{ .RedirectTo }}` in custom templates) so reset links return to the app.
- [ ] Edge Function secrets: set `RESEND_API_KEY` and `WELCOME_EMAIL_FROM` (a verified sender) and deploy `welcome-email`; never put either value in an `EXPO_PUBLIC_*` variable.
- [ ] Auth → Rate limits tightened; **CAPTCHA (hCaptcha/Turnstile) ON** for sign-up/sign-in/reset
- [ ] Auth → **Refresh token rotation ON**; JWT expiry 3600
- [ ] Auth → MFA (TOTP) enabled for admin accounts
- [ ] Phone provider (Twilio/MessageBird) with SMS rate limit & geo-allow-list (Nepal) to stop SMS pumping
- [ ] API settings: **do not expose the `private` schema**; exposed schemas = `public` only
- [ ] Database → SSL enforcement ON; network restrictions to your IPs for direct DB access
- [ ] Backups: enable PITR; test a restore
- [ ] Enable `pg_cron`, run `supabase/maintenance_cron.sql`
- [ ] Deploy `delete-account` function; confirm `verify_jwt = true`
- [ ] Insert yourself into `private.platform_admins` via SQL editor (service role) for moderation
- [ ] Set up log drain / alerts for spikes in 4xx/5xx and `private.audit_log` anomalies

## 4. App checklist (React Native)
- Keep Supabase client setup and shared backend helpers under `src/lib/`; never put service-role credentials in the app.
- The root layout is wrapped in `<ErrorBoundary>` (`src/components/ErrorBoundary.tsx`); add Sentry (strip PII) for crash reports.
- Never log tokens, messages or locations. Disable verbose logging in release builds.
- Deep links: validate every param with zod before use; never navigate to a URL from untrusted data.
- Certificate pinning is optional; if added, ship a backup pin.
- Release builds: Hermes, ProGuard/R8, no debuggable flag, disable screenshots on sensitive screens if desired.
- EAS: keep secrets in EAS secrets, never `EXPO_PUBLIC_*` for anything private.
- Handle offline/timeout and show friendly errors; `src/lib/errors.ts` maps raw Supabase errors to readable text.

## 5. Running the tests
```
supabase/tests/run_migrations.sh nsl_test     # builds a fresh local DB from stubs + migrations
runuser -u postgres -- env PGCLIENTENCODING=UTF8 python3 supabase/tests/test_security.py
```
134 checks: anon lockout, direct-DML blocking, tampering, privilege escalation, full match flow, rating fraud, races (real concurrent connections), blocks, rate limits, account deletion, and static audits (every definer function pins `search_path`, RLS on every table, anon grants).

## 6. Known limitations (be honest with yourself)
- Tests ran on plain PostgreSQL 16 with stubs for Supabase's `auth`/`storage`/`realtime`; run them once against a real Supabase project (supabase CLI `db reset`) before launch.
- Rate-limit counters roll back if the statement fails; so only *successful* actions are counted (invite guessing returns `null` instead of raising for this reason).
- Match results rely on both captains being honest; collusion between two real teams is possible (reports + admin review mitigate).
- Verified account = email OR phone confirmed. It proves an inbox/phone exists, not a real identity.
- Push notifications, image moderation, and DDoS protection are outside this repo (use provider features).
- Run `supabase db advisors` / `supabase inspect` and an external pen test.
