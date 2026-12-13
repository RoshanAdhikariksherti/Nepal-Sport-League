# NSL Security Audit Checkpoint

**Scope:** static source, migration and config review. No hosted Supabase, Cloudinary, identity provider, or production account was accessed. See `docs/qa/NSL_SECURITY_AUDIT.md` for the prior detailed static findings and evidence.

## Current controls observed

- Supabase client contains no service-role client; comments explicitly reserve privileged operations for Edge Functions.
- PostgreSQL foundation migration revokes broad default grants, uses explicit grants, centralizes private helpers, and standardizes pinned `search_path` for definer functions.
- Most sensitive application changes are implemented via restricted `SECURITY DEFINER` RPCs with RLS and role checks.
- WhatsApp OTP code includes input/origin/rate-limit hardening; existing Edge Function mocks cover abuse and failure branches.
- Referral invitation uses durable quota and atomic claim migrations in the working tree.
- New outbox claim function revokes execution from public/anon/authenticated and grants only `service_role`; scheduled worker additionally checks a configured secret or service-role bearer using constant-time equality.

## Findings / outstanding risks

- **SEC-PUSH-001 (P1, repair locally tested):** push worker table mismatch was corrected to use actual `device_tokens`. Does not establish Expo delivery or hosted permissions.
- **SEC-PUSH-002 (P1, deployment unverified):** worker runs with service-role access. `verify_jwt=false` is required for secret-based cron invocation; secret setup and invocation source have not been verified. Protect the secret as a server-only Edge Function secret and restrict scheduler access.
- **SEC-CLOUDINARY-001 (Medium, configuration externally blocked):** app uses unsigned client uploads and client-supplied paths; verify upload-preset restrictions, content types, file size, moderation and quotas in Cloudinary. Consider signed uploads if preset permissions are broad. Existing evidence: `docs/qa/NSL_SECURITY_AUDIT.md`.
- Hosted Supabase RLS/function grants/schema parity are not verified. Local migrations are not proof of deployment.
- **SEC-DEP-001 (P1, unresolved):** `npm audit --omit=dev --audit-level=high --ignore-scripts` exits nonzero with critical `cross-spawn` and high `node-forge` advisories, in addition to moderate transitive `glob`/`minimatch` findings. Force-upgrade was avoided because npm proposed breaking Expo/React Native changes; investigate dependency paths and SDK-compatible targeted remediation before release.
- **SEC-PUSH-003 (Medium, inherent delivery semantics):** push processing is at-least-once. Provider acceptance followed by an ambiguous timeout or expired lease can result in duplicate user-visible notifications; claim fencing prevents stale database writes but cannot establish exactly-once external delivery.
- Native credentials, redirect allowlists, provider secrets, push credentials and rate-limit settings are not verified from provider dashboards.
- Do not run `scripts/check-schema.mjs --live` or any hosted action without an explicit approved scope; no live check was attempted in this audit.

## Security regression checks

- Existing isolated SQL suite (prior checkpoint): 147 checks passed against local scratch PostgreSQL with Supabase stubs; local server unavailable in current session.
- Existing mock tests plus new outbox tests run without credentials or live network side effects.
- No secrets or environment values are copied into this report. Never include `.env` or `supabase/functions/.env` contents in logs/reports.