# NSL Security Audit

> **RECONCILED 2026-12-21 (commit `69e1589`):** DB-layer security re-verified and is strong
> (RLS everywhere, atomic booking via GiST exclusion + partial unique, admin-gated ownership,
> service-role payment confirmation, no self-elevation, no SQL injection, no committed secrets).
> **Open app/media items:** Cloudinary unsigned default + no `nsl/` namespace prefix; no step-up
> re-auth on `export-account-data`; CORS `*` and raw-error logging on 5 edge functions;
> `message_typing` open SELECT. See `docs/PROJECT_STATUS.md` §4–§5 for the current findings.
> Some "open" items in the body below (leagues RLS, RPC drift, phone auth) are now RESOLVED.

**Generated:** 2026-12-13
**Branch:** claude/focused-spence-2cc828
**Scope:** Application code, database, edge functions, infrastructure

---

## Security Posture Summary

NSL implements a defense-in-depth security model:
1. **Network/Transport** - HTTPS only, CORS restrictions on Edge Functions
2. **Authentication** - Supabase Auth with multiple providers, secure session storage
3. **Authorization** - RLS on all tables, RPC for mutations, helper functions for policy logic
4. **Data Protection** - PII isolation, hashed OTPs, no service-role in client
5. **Abuse Prevention** - Rate limiting at DB, Edge Function, and client levels
6. **Audit Trail** - Insert-only audit log, trigger-based logging

---

## Authentication Security

### Supabase Auth Configuration (`supabase/config.toml`)
| Setting | Value | Assessment |
|---------|-------|------------|
| enable_signup | true | ✅ Expected for public app |
| enable_anonymous_sign_ins | false | ✅ Good |
| minimum_password_length | 10 | ✅ Strong |
| password_requirements | lower_upper_letters_digits | ✅ Good |
| jwt_expiry | 3600 (1hr) | ✅ Standard |
| enable_refresh_token_rotation | true | ✅ Good |
| refresh_token_reuse_interval | 10s | ✅ Prevents replay |
| site_url | nepalsportleague://auth/callback | ✅ Custom scheme |

### Auth Flows Analyzed

#### Email/Password
- **Registration:** `signUpWithEmail` → email confirmation required
- **Login:** `signInWithPassword` → session stored in expo-secure-store
- **Recovery:** `resetPasswordForEmail` → deep link with token in fragment
- **Verification:** OTP via email (type: signup/email)

#### Google OAuth
- **Web:** Redirect flow with `prompt=select_account`
- **Native:** `WebBrowser.openAuthSessionAsync` → PKCE exchange
- **Callback:** `/auth/callback` handles code exchange

#### WhatsApp OTP (Custom)
- **Send:** `send-whatsapp-otp` Edge Function
  - Rate limited by IP (hashed) and phone
  - OTP hashed with pepper (SHA-256) before storage
  - 5-minute TTL, max 5 attempts
  - Delivery status tracked (sent/failed/unknown)
- **Verify:** `verify-whatsapp-otp` Edge Function
  - Consumes OTP atomically (`consume_phone_otp` RPC)
  - Provisions account via `resolve_whatsapp_account` RPC
  - Links to existing account if authenticated caller
  - Generates synthetic email (`+977XXXXXXXXXX@nsl.phone`) + random password

#### Phone OTP (Database-level)
- **Table:** `phone_otp_codes` (from migration 20261025000001)
- **RPCs:** `reserve_phone_otp_with_ip`, `consume_phone_otp`, `finish_phone_otp_delivery`
- **Rate limiting:** IP + phone, sliding window

### Session Management
- **Storage:** `expo-secure-store` (encrypted on device)
- **Auto-refresh:** Enabled (1hr access, rotating refresh)
- **Persistence:** `persistSession: true`
- **URL detection:** Disabled (custom deep link handling)
- **Sign-out:** `signOutAndRedirect` clears cache, navigates to login

### Vulnerabilities Identified
| ID | Issue | Severity | Location |
|----|-------|----------|----------|
| SEC-001 | Auto-confirm signup immediately signs out | P2 | `auth.ts:112-115` |
| SEC-002 | No brute-force protection on email login | P3 | Supabase Auth (default) |
| SEC-003 | WhatsApp OTP synthetic email predictable | P3 | `verify-whatsapp-otp:7` |
| SEC-004 | No device fingerprinting for suspicious login | P4 | Auth flow |

---

## Authorization Security

### Row Level Security (RLS)
**Principle:** Anon gets NOTHING. Authenticated gets column-limited SELECT + safe direct writes. Everything else via RPC.

#### Table Coverage
All 34 public tables have RLS enabled (migration 0004).

#### Policy Patterns
| Pattern | Tables | Example |
|---------|--------|---------|
| Owner-only | profiles, user_settings, profile_areas | `id = auth.uid()` |
| Team membership | teams, team_members, team_stats | `private.can_view_team(team_id)` |
| Match participation | matches, match_players, match_results | `private.in_match(match_id)` |
| Conversation membership | conversations, messages | `private.is_conv_member(conversation_id)` |
| Self-only write | blocks, reports, device_tokens | `blocker_id = auth.uid()` |
| Admin-only | team_invites, challenge_requests | `private.is_team_admin(team_id)` |

#### Helper Functions (SECURITY DEFINER)
All access logic centralized in `private` schema:
- `can_see_profile`, `can_view_team`, `in_match`, `is_conv_member`
- `is_team_admin`, `is_team_captain`, `is_match_admin`
- `is_blocked_between`, `shares_team`, `shares_match`
- `is_verified_user`, `is_active_user`, `is_platform_admin`

**Grants:** Only to `authenticated, service_role` (not anon/public)

### RPC Security
All mutation RPCs are `SECURITY DEFINER` with `search_path = ''`:
- Input validation via `private.v_text`, `private.v_opt_text`
- Authorization checks via helper functions
- Row locking with `FOR UPDATE` where needed
- Advisory locks for serialization (`pg_advisory_xact_lock`)
- Audit logging via `private.audit`
- Rate limiting via `private.rate_limit`

### Function Privileges (Migration 0008)
- All public functions: REVOKE from public, anon, authenticated
- GRANT EXECUTE to service_role
- GRANT EXECUTE to authenticated (except maintenance, public cards)
- Public cards (`public_team_card`, `public_player_card`) → anon + authenticated

### Vulnerabilities Identified
| ID | Issue | Severity | Location |
|----|-------|----------|----------|
| SEC-005 | `can_post_in` blocks unverified users from all chat | P2 | `helpers_triggers.sql:1000` |
| SEC-006 | `search_*` RPCs are SECURITY INVOKER but use `private.like_escape` | P3 | `rpc_part3.sql:323` |
| SEC-007 | No RLS on `private` schema tables (by design) | INFO | Schema design |
| SEC-008 | `team_member_invites` referenced but not in schema | P0 | `anonymize_user` trigger |

---

## Data Protection

### PII Handling
| Data | Storage | Access |
|------|---------|--------|
| Email | `auth.users` (Supabase managed) | Auth only |
| Phone | `auth.users.phone` + `user_verified_phones` | Verified user + service role |
| Precise location | `private.user_home` (rounded to ~1km) | User only, no policy |
| Coarse area | `profile_areas.area_label` | User + discoverable profiles |
| Display name | `profiles.display_name` | Per `can_see_profile` policy |
| Avatar | Storage: `avatars/{user_id}/` | Per `can_see_profile` policy |

### OTP Security
- **Generation:** CSPRNG (`crypto.getRandomValues`), uniform distribution
- **Storage:** Hashed with pepper (SHA-256), never plaintext
- **Pepper:** `OTP_HASH_SECRET` env var (32+ chars required)
- **IP Hashing:** Separate pepper (`OTP_TRUSTED_PROXY_SECRET`)
- **Delivery Confirmation:** Tracked via `finish_phone_otp_delivery`

### File Upload Security
- **Buckets:** `avatars`, `team-logos` (both private)
- **Size Limit:** 2MB
- **MIME Types:** image/jpeg, image/png, image/webp
- **Path Validation:** Regex enforces `{id}/{filename}.{ext}` pattern
- **Policies:** 
  - Avatars: User owns folder, readable per `can_see_profile`
  - Logos: Captain only write, readable per `can_view_team`

### Secrets Management
- **Client:** Only publishable key (`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
- **Server:** Service role key in Edge Function env vars only
- **WhatsApp:** `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` in Edge Functions
- **OTP Pepper:** `OTP_HASH_SECRET`, `OTP_TRUSTED_PROXY_SECRET` in Edge Functions
- **Proxy Auth:** `OTP_TRUSTED_PROXY_SECRET` for IP trust

### Vulnerabilities Identified
| ID | Issue | Severity | Location |
|----|-------|----------|----------|
| SEC-009 | `private.user_home` has no RLS policy (no grants) | INFO | By design - not exposed |
| SEC-010 | Device tokens stored in plaintext | P3 | `device_tokens.token` |
| SEC-011 | Notification data JSONB not encrypted | P4 | `notifications.data` |

---

## Edge Function Security

### Common Patterns
All 7 Edge Functions:
- CORS with origin allowlist (`WHATSAPP_ALLOWED_ORIGINS`)
- JWT verification (except `send-whatsapp-otp`, `verify-whatsapp-otp`)
- Service-role client for DB operations
- Input validation + normalization
- Rate limiting (in-memory Map, per-user)

### Function-Specific Analysis

#### send-whatsapp-otp (Pre-auth)
- **Auth:** None (pre-session)
- **Rate Limits:** IP (hashed) + phone via `reserve_phone_otp_with_ip`
- **Validation:** Nepali mobile format, IP trust via proxy secret
- **Delivery:** Meta WhatsApp Cloud API, template or text
- **Mock Mode:** Only in local development (`MOCK_WHATSAPP=true`)

#### verify-whatsapp-otp (Pre-auth)
- **Auth:** None
- **Rate Limits:** Max 5 attempts per OTP (`consume_phone_otp`)
- **Account Provisioning:** `resolve_whatsapp_account` RPC
- **Existing User Link:** Verifies caller JWT, updates phone on their account

#### send-invitation-code (Authenticated)
- **Auth:** User JWT required (verified via `asUser.auth.getUser()`)
- **Ownership:** Checks `created_by` or legacy `sender_phone` match
- **Rate Limit:** 10/hour per user (in-memory)
- **Idempotency:** `delivered_at` conditional update

#### send-referral-invitation (Authenticated)
- **Auth:** User JWT required
- **Rate Limit:** 10/hour per user
- **Code Generation:** Via `create_referral_invitation` RPC
- **Delivery:** WhatsApp with referral code

#### send-push-notification (Authenticated)
- **Auth:** User JWT required
- **Purpose:** Server-initiated push delivery

#### welcome-email (Authenticated)
- **Auth:** User JWT required
- **Purpose:** Post-signup welcome

#### delete-account (Authenticated)
- **Auth:** User JWT required
- **Action:** Calls `delete_my_account` RPC → anonymizes

#### export-account-data (Authenticated)
- **Auth:** User JWT required
- **Action:** GDPR data export

### Vulnerabilities Identified
| ID | Issue | Severity | Location |
|----|-------|----------|----------|
| SEC-012 | In-memory rate limiting (not distributed) | P3 | All Edge Functions |
| SEC-013 | `send-invitation-code` legacy sender_phone fallback | P3 | Line 136-139 |
| SEC-014 | No request signing/webhook verification for WhatsApp callbacks | P4 | Not implemented |
| SEC-015 | Mock mode check only in local dev | P4 | `isLocalDevelopment()` |

---

## Network & Transport Security

### Client-Side
- **Fetch Wrapper:** Custom `globalThis.fetch` override
  - Timeout: 22s (read), 60s (upload)
  - Retry: 3 attempts with exponential backoff (idempotent reads)
  - Deduplication: Concurrent identical read requests coalesced
  - CSRF: Anti-forgery tokens on state-changing requests
- **TLS:** Enforced by Expo/OS
- **Certificate Pinning:** Not configured

### Server-Side (Supabase)
- **Database:** Managed PostgreSQL with SSL
- **Realtime:** WebSocket over WSS
- **Edge Functions:** HTTPS only, Deno Deploy
- **Storage:** HTTPS, signed URLs for private files

### Vulnerabilities Identified
| ID | Issue | Severity | Location |
|----|-------|----------|----------|
| SEC-016 | No certificate pinning | P4 | Network config |
| SEC-017 | CSRF token generation not reviewed | P3 | `src/lib/csrf.ts` |

---

## Abuse & Rate Limiting

### Database-Level (private.rate_limit)
| Action | Limit | Window |
|--------|-------|--------|
| create_team | 3 | 1 day |
| update_team | 30 | 1 day |
| join_request | 20 | 1 day |
| create_challenge | 20 | 1 day |
| challenge_request | 30 | 1 day |
| spot_post | 10 | 1 day |
| spot_request | 30 | 1 day |
| team_post | 20 | 1 day |
| post_like | 200 | 1 day |
| send_message | 30 | 1 min |
| send_message_day | 1500 | 1 day |
| block_user | 50 | 1 day |
| report | 10 | 1 day |
| rate_player | 60 | 1 day |
| rate_team | 30 | 1 day |
| propose_time | 20 | 1 day |
| submit_result | 20 | 1 day |
| set_home | 30 | 1 day |
| create_invite | 20 | 1 day |
| accept_invite | 10 | 1 hour |
| referral_invite | 25 | 1 day |
| device_token | 30 | 1 day |
| add_ground | 5 | 1 day |
| report | 20 | 1 day |

### Edge Function-Level
| Function | Limit | Window |
|----------|-------|--------|
| send-whatsapp-otp | IP + phone | 5 min cooldown, daily limits |
| verify-whatsapp-otp | 5 attempts | Per OTP |
| send-invitation-code | 10 | 1 hour |
| send-referral-invitation | 10 | 1 hour |

### Client-Level (use-rate-limit hook)
- Local debouncing for UI actions
- Prevents double-submission

### Vulnerabilities Identified
| ID | Issue | Severity | Location |
|----|-------|----------|----------|
| SEC-018 | In-memory rate limiting in Edge Functions (not shared across instances) | P3 | Edge Functions |
| SEC-019 | No global IP-based rate limiting at ingress | P4 | Infrastructure |
| SEC-020 | No CAPTCHA on auth endpoints | P4 | Auth flows |

---

## Audit Logging

### Private Audit Log
- **Table:** `private.audit_log` (insert-only, no client access)
- **Function:** `private.audit(action, entity, entity_id, meta)`
- **Logged Actions:** team_create, team_update, team_delete, captain_transfer, vice_set, member_remove, team_leave, join_decide, match_create, match_cancel, result_respond, account_delete, etc.
- **Retention:** Not configured (cleanup needed)

### Vulnerabilities Identified
| ID | Issue | Severity | Location |
|----|-------|----------|----------|
| SEC-021 | No audit log retention policy | P3 | `private.audit_log` |
| SEC-022 | Audit log not queryable by admins | P4 | No RPC for reading |

---

## Security Testing Checklist

### Completed (Code Review)
- [x] RLS policies reviewed for all tables
- [x] RPC authorization logic reviewed
- [x] Edge Function auth flows reviewed
- [x] OTP generation/storage reviewed
- [x] File upload policies reviewed
- [x] Rate limiting implementation reviewed
- [x] Secrets management reviewed

### Pending (Runtime Testing)
- [ ] RLS bypass attempts (SQL injection in policies)
- [ ] RPC privilege escalation (calling with other user's context)
- [ ] OTP brute force (rate limit effectiveness)
- [ ] Invitation code enumeration
- [ ] File upload bypass (path traversal, mime confusion)
- [ ] Realtime subscription authorization
- [ ] Deep link handling (open redirect)
- [ ] Session fixation/hijacking
- [ ] CSRF token validation
- [ ] CORS configuration on Edge Functions

---

## Compliance Considerations

### GDPR
- **Data Export:** `export-account-data` Edge Function
- **Data Deletion:** `delete-account` Edge Function → anonymization
- **Consent:** `terms_accepted_at`, `terms_version` on profiles
- **Privacy by Design:** Coarse location, minimal PII

### Data Retention
| Data | Retention | Cleanup |
|------|-----------|---------|
| Notifications | 90 days | `run_maintenance` |
| Device tokens | 180 days inactive | `run_maintenance` |
| Team invites | 7 days expired | `run_maintenance` |
| Rate events | 3 days | `cleanup_rate_events` |
| Audit log | None | Missing |
| OTP codes | 5 min + delivery | Auto-expire |

### Vulnerabilities Identified
| ID | Issue | Severity | Location |
|----|-------|----------|----------|
| SEC-023 | No audit log retention | P3 | `private.audit_log` |
| SEC-024 | No automated `run_maintenance` scheduling | P3 | pg_cron not configured |

---

## Recommended Security Improvements

### Immediate (P0-P1)
1. Fix `private.norm_phone` missing function (blocks phone verification)
2. Fix `team_member_invites` ghost table reference
3. Align RPCs with current schema (BUG-005 through BUG-010)
4. Fix `can_post_in` to allow unverified users in match chat

### Short-term (P2-P3)
1. Add distributed rate limiting (Redis) for Edge Functions
2. Implement `run_maintenance` via pg_cron
3. Add audit log retention + admin query RPC
4. Add certificate pinning for API calls
5. Review CSRF token implementation
6. Add request signing for WhatsApp webhooks

### Long-term (P4)
1. Security headers review (CSP, HSTS)
2. Penetration testing
3. Dependency scanning (npm audit)
4. Secrets rotation policy
5. Incident response plan

---

## Security Audit Status

| Area | Status | Notes |
|------|--------|-------|
| Authentication | ⚠️ Issues found | Phone verification broken, auto-confirm logic |
| Authorization | ✅ Strong | RLS + RPC model well implemented |
| Data Protection | ✅ Good | PII minimized, OTPs hashed |
| Edge Functions | ⚠️ Issues found | In-memory rate limits, mock mode |
| Network | ✅ Standard | HTTPS, timeouts, retries |
| Abuse Prevention | ✅ Good | Multi-layer rate limiting |
| Audit Logging | ⚠️ Partial | No retention, no admin access |
| Compliance | ✅ Basic | GDPR endpoints exist |

**Overall:** Strong foundation with specific bugs blocking phone auth and referral rewards. Authorization model is well-designed.