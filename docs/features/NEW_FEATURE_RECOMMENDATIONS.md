# New Feature Recommendations

Grouped by the brief's categories. Each entry gives purpose, behaviour, required UI/backend, dependencies, complexity and priority. **Nothing here was implemented** — these are proposals, kept separate from required work.

Complexity: S (<1 day), M (1–3 days), L (>3 days).

## 1. Essential for product completeness
Already captured in `MISSING_ESSENTIAL_FEATURES.md` (M-01 … M-07). No additional essential items were found.

## 2. Important usability features

### N-01 · One-tap "Rematch" from a completed match — P2 · S
*Purpose:* most amateur teams play the same opponent again; re-creating a challenge is currently 8 fields.
*How:* prefill `create_challenge` with the previous match's teams, ground, skill and format, one week later.
*UI:* button on Match Details. *Backend:* reuse `create_challenge`. *Deps:* none.

### N-02 · Saved filters for discovery — P3 · S
*Purpose:* players search the same radius/sport every week.
*How:* persist the last filter set per user (`user_settings` jsonb) and restore it on the discovery screens.
*UI:* none new. *Backend:* extend `set_user_settings`. *Deps:* none.

### N-03 · Availability calendar ("I'm free Saturday") — P3 · M
*Purpose:* captains currently guess who is available before posting a challenge.
*How:* players mark weekly availability; squad view aggregates it.
*UI:* availability grid in profile; badge in team squad. *Backend:* `player_availability` table + RLS. *Deps:* TM-11.

## 3. Advanced features

### N-04 · Match verification codes — P2 · M
*Purpose:* dispute prevention — both captains enter a short code at the ground to confirm the match happened.
*How:* generate a code per match, show it to both admins, require it before result submission.
*UI:* code card on Match Details. *Backend:* `matches.verification_code` + check inside `submit_result`. *Deps:* MT-07.

### N-05 · Referee / scorer role — P3 · L
*Purpose:* group 4 of `rolesselectscreen` hints at officials, but the schema has no concept. A trusted third party could record live scores.
*How:* per-match officiants with write access to `match_live` only.
*UI:* assign-official sheet. *Backend:* `match_officials` table + helper. *Deps:* MT-13.

## 4. Automation & productivity

### N-06 · Auto-generated team sheet image — P3 · M
*Purpose:* teams share lineups on WhatsApp/Viber; text export is weak.
*How:* render the squad + formation to a PNG (server-side or with `expo-sharing`) and share.
*UI:* "Export image" on the share screen. *Deps:* TM-17, MT-15.

### N-07 · Recurring bookings — P3 · M
*Purpose:* teams book the same turf weekly.
*How:* a booking series with skip/cancel-one.
*UI:* "repeat weekly" in booking. *Backend:* depends on M-02.

## 5. Security & privacy

### N-08 · Session/device management screen — P2 · S
*Purpose:* let users see and revoke active sessions (`auth.admin.listUserSessions` equivalent via `getUser` + tokens).
*UI:* list with revoke. *Backend:* `device_tokens` already tracked.

### N-09 · Safety check-in for away matches — P3 · M
*Purpose:* travel to unfamiliar grounds is a real concern; a "I arrived / I'm home" prompt with an optional contact could matter.
*UI:* start/stop on Match Details. *Backend:* `match_checkins`. *Deps:* MT-06.

## 6. Performance & scalability

### N-10 · Paginated + cached discovery — P3 · M
*Purpose:* `search_* limit 50` with client filtering will not scale past a few thousand rows.
*How:* cursor pagination on `starts_at`/`id`, plus a lightweight client cache layer.
*Deps:* none, but do this before growth.

## 7. Analytics & reporting

### N-11 · Team performance report — P3 · M
*Purpose:* captains want trends, not totals: form over last 5, home/away split, scoring rate.
*How:* aggregate from `matches` + `match_results`; render charts.
*Deps:* none. (Charts would need a dependency — flagged, not added.)

### N-12 · Admin platform health panel — P3 · S
*Purpose:* admins currently see only row counts.
*How:* add new-users-7d, matches-7d, open reports, suspended accounts.
*Deps:* M-01.

## 8. Administrative

### N-13 · Bulk ground import/verification — P3 · M
*Purpose:* seeding grounds is currently manual SQL.
*How:* CSV upload in the admin console + `admin_verify_ground`.
*Deps:* M-01.

## 9. Accessibility & UX

### N-14 · Accessibility pass on the primary flows — P2 · M
*Purpose:* many touchables lack `accessibilityLabel`; contrast in the dark theme is uneven; dynamic type is not honoured everywhere.
*How:* audit with the RN accessibility inspector, add labels/roles, test at 200% font size, fix contrast tokens.
*Deps:* none. Recommended before any store submission.

### N-15 · Skeleton/empty/error state consistency — P3 · S
*Purpose:* ~10 screens still show a bare string on error with no retry.
*How:* adopt `EmptyState`/`ErrorState` uniformly.
*Deps:* none.

## 10. Future expansion

### N-16 · Payments for ground booking — P3 · L
*Purpose:* monetise turf bookings. **Requires** a Nepali PSP (eSewa/Khalti/IME Pay) and merchant onboarding — an owner decision, not a coding task.
*Complexity:* L. *Priority:* only after M-02 and a merchant account exist.

### N-17 · Public web presence for teams — P3 · L
*Purpose:* shareable team pages indexed by search engines would drive installs.
*How:* server-rendered team page reading public data.
*Deps:* none technical; product decision.

### N-18 · Nepali-first content — P3 · M
*Purpose:* i18n covers UI strings, but seeded content and user-generated categories stay English.
*How:* translate sports/skills labels, add Nepali date formatting, review transliterations.
*Deps:* UI-02.
