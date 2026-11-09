# Incomplete Features

Features that exist in some form but whose workflow, data model or business logic is unfinished.

### I-01 · Message attachments — P3
`sendMessage` accepts an `attachments` array and stores JSON, but no screen offers an upload control, no bucket exists for chat media, and no viewer renders attachments. **Remaining:** chat-media bucket + policies, picker/upload + progress, attachment bubble rendering, and a retention rule.

### I-02 · Achievements — P3
Badges are derived in the client from `player_stats` thresholds. There is no achievements table, no RPC, no persistence, and no notification when a badge is earned. **Remaining:** `achievements` + `user_achievements` tables, award logic in the existing result-confirmation transaction, and a list RPC. (Product decision required — see `NEW_FEATURE_RECOMMENDATIONS.md` N-11.)

### I-03 · Tournament dashboard — P2
Read-only counters and a team row. No fixtures, no bracket seeding, no scheduling, no standings actions, and it silently picks the earliest league when `id` is missing. **Remaining:** accept and require `id`, add fixture generation + seeding endpoint, and management actions (already exists as `admin_set_league_status`).

### I-04 · Admin moderation surfaces — P2
The database exposes `admin_list_reports`, `admin_resolve_report`, `admin_hide_rating`, `admin_delete_post` and `admin_verify_ground`; **no screen calls any of them.** Moderation today is limited to user-side reporting and blocking. **Remaining:** a reports queue screen, a ground-verification list, and hide/delete actions inside the existing admin console.

### I-05 · Ground availability — P2
Date is pinned to today and slots are a hardcoded 06:00–19:00 grid. **Remaining:** date selector, ground opening hours from data, and server-side overlap protection (no booking RPC exists).

### I-06 · Calendar — P3
Month view with no day detail, no create/delete, and a 10-event cap. **Remaining:** day drill-down, event CRUD, and a real paginated query.

### I-07 · Phone verification (SMS/WhatsApp) — P2
Client flows are complete; the backend pieces are not deployed (`phone_otp_codes`, `verified_phone_registry`) and no provider is configured. **Remaining:** apply migrations, configure Supabase phone auth or the WhatsApp edge functions, deploy with secrets.

### I-08 · Onboarding location data — P2
The picker hardcodes 11 districts for 7 provinces and 10 wards, and the saved label drops province/district. **Remaining:** complete the gazetteer (or load it from a table), save a structured address, and validate the ward against the municipality.
