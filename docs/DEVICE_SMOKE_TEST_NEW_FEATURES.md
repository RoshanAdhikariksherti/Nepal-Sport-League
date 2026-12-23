# Device Smoke-Test — New Features (Follow · Hire · Favorites · Upgrade · Ground Owner)

> Scope: the 5 feature groups whose backend migrations were just deployed to production
> (`20261221000001`, `20261221000002`, `20261221000003`, `20261220000002`).
> These verify the **app UI ↔ live Supabase** path end-to-end on a real device — something
> the automated gate (tsc / jest / check-schema) cannot cover.
>
> Build a **dev/preview** client pointed at `hqpaaswzpgpaqgttacam` (production) and run each
> block. Tick ✅ only when the *live* result matches expectation.

---

## 0. Prerequisites (set up once)

- [ ] Two physical/emulator devices (or two sessions) logged in as **different** users: `UserA` and `UserB`.
- [ ] `UserA` owns/creates a **Team A** (captain) and `UserB` owns **Team B** — same sport.
- [ ] `UserA` and `UserB` each have a **player profile** (Player Profile screen) and are `active`.
- [ ] At least one **verified ground** exists; ideally two:
      - **G-free** — `ownership_type = public`, `is_paid = false`
      - **G-paid** — `ownership_type = private`, `is_paid = true`, `owner_id` set, `hourly_rate_npr > 0`
- [ ] `UserA` has **≥ enough points** to test premium redeem (else note the "insufficient points" path).
- [ ] App language toggled to **नेपाली** once (Settings → Language) to confirm new strings translate (see §6).

> ⚠️ **Known blocker (must resolve before §5 admin steps):** there is **no in-app UI** that calls
> `admin_review_ground_ownership_claim`. Admin approve/reject of ownership claims currently has to be
> done via SQL/PostgREST. See §5.4 and "Gaps" at the bottom.

---

## 1. Team Follow

**Entry:** `teamprofiledetailscreen.tsx` (follow/unfollow button + count) → `myfollowingscreen.tsx` (list).
**RPCs:** `follow_team`, `unfollow_team`, `get_team_follow_stats`, `list_my_following`.

- [ ] 1.1 Open Team B's public profile as `UserA` → tap **Follow** → button flips to **Following**, follower count **+1** live.
- [ ] 1.2 Open **My Following** (`myfollowingscreen`) → Team B appears in the list.
- [ ] 1.3 Unfollow from Team B profile → count **−1**, Team B disappears from My Following.
- [ ] 1.4 Re-follow, then unfollow **from My Following screen** → both stay in sync (single source of truth).
- [ ] 1.5 **Cross-device:** `UserA` follows on device 1 → `UserA`'s My Following on device 2 shows it after refocus/refresh.
- [ ] 1.6 Self-follow guard: `UserA` cannot follow a team they already captain (expect graceful message / no-op).
- [ ] 1.7 Empty state: a user with no follows sees the "no following yet" empty state, not a spinner hang.

---

## 2. Player Hire

**Entry:** `singleplayerprofilescreen.tsx` (create request) → `hirerequestsscreen.tsx` (list / respond / cancel).
**RPCs:** `create_hire_request`, `list_hire_requests`, `respond_hire_request`, `cancel_hire_request`.

- [ ] 2.1 As `UserA`, open `UserB`'s player profile → **Hire / Invite** → fill message → submit → success toast.
- [ ] 2.2 `UserA` sees the request as **pending** in Hire Requests (`list_hire_requests`).
- [ ] 2.3 As `UserB`, open Hire Requests → sees the incoming request → **Accept** → status → accepted.
- [ ] 2.4 Re-test with **Decline** path on a second request → status → declined.
- [ ] 2.5 **Cancel:** `UserA` cancels their own pending request → it disappears / shows cancelled.
- [ ] 2.6 Message validation: empty or >500-char message rejected (server CHECK `is_clean_opt(message,1,500)` → validation error, not a crash).
- [ ] 2.7 Duplicate guard: second hire request to same player is blocked or deduped cleanly.
- [ ] 2.8 Cross-device live: `UserB` accepts on device 2 → `UserA`'s list reflects it on refocus.

---

## 3. Favorites (voting / rankings)

**Entry:** `singleplayerprofilescreen.tsx` + `teamprofiledetailscreen.tsx` (vote/remove/summary) → `leaderboardscreen.tsx` (rankings tab).
**RPCs:** `vote_favorite`, `remove_favorite_vote`, `get_favorite_vote_summary`, `list_favorite_rankings`.

- [ ] 3.1 Vote a **player** as favorite → button state + vote count update live.
- [ ] 3.2 Vote a **team** as favorite → same.
- [ ] 3.3 **Remove** vote → count −1, button resets.
- [ ] 3.4 Re-vote (toggle) works repeatedly without double-count.
- [ ] 3.5 `get_favorite_vote_summary` shows correct tally on the profile after voting.
- [ ] 3.6 Leaderboard → **Favorites/Rankings** tab lists top-voted players/teams, ordered by votes.
- [ ] 3.7 Filter by sport on leaderboard still works with rankings (uses `list_favorite_rankings`).
- [ ] 3.8 Self-favorite guard (if applicable) + one-vote-per-user enforced server-side.

---

## 4. Profile Upgrade (Premium)

**Entry:** `upgradeprofilescreen.tsx`.
**RPCs:** `get_my_profile_upgrade_status`, `redeem_points_for_premium`.

- [ ] 4.1 Open Upgrade Profile → shows current **points balance** + upgrade status + cost.
- [ ] 4.2 With enough points → **Redeem** → success, status → premium, points deducted.
- [ ] 4.3 With insufficient points → redeem blocked with clear message (no silent fail).
- [ ] 4.4 Premium badge/indicators appear on the user's own profile + public profile after upgrade.
- [ ] 4.5 Idempotency: tapping redeem twice rapidly does not double-deduct.
- [ ] 4.6 Re-open screen → status persisted (reads `get_my_profile_upgrade_status`).

---

## 5. Ground Ownership + Hybrid Booking

**Entry:** `groundownerportalscreen.tsx` (portal) · `bookgroundscreen.tsx` / `calendarscreen.tsx` (booking) ·
`src/lib/ground-availability.ts` → `get_ground_available_slots`.
**RPCs:** `request_ground_ownership_claim`, `list_my_owned_grounds`, `owner_update_ground_pricing`,
`owner_request_ground_verification`, `list_owner_ground_bookings`, `owner_decide_ground_booking`,
`book_ground`, `get_ground_available_slots`, `get_booked_slots`, `verify_ground_booking_payment`.

### 5.1 Public / free ground booking
- [ ] 5.1.1 Open a **verified free** ground → available slots render from `get_ground_available_slots` (grid honors opening/closing + slot_duration).
- [ ] 5.1.2 Book a slot → **confirmed** immediately, `payment_status = not_required`, `amount_npr = 0`.
- [ ] 5.1.3 Slot now shows unavailable to others (`get_booked_slots`); overlap on same ground+date+slot blocked (`already_booked`).
- [ ] 5.1.4 Booking appears in player Calendar.

### 5.2 Private / paid ground booking (owner exists)
- [ ] 5.2.1 Book a **paid** ground slot → status `pending_owner_approval`, `payment_status = unpaid`, pricing snapshot captured (rate × duration).
- [ ] 5.2.2 As **owner** in portal → pending booking appears (`list_owner_ground_bookings`) → **Approve** → status `awaiting_payment`, `payment_status = pending`, 24h expiry set.
- [ ] 5.2.3 Payment verify path → `confirmed` / `paid` (via `verify_ground_booking_payment`).
- [ ] 5.2.4 **Reject** path → slot released immediately; `payment_status` → expired.
- [ ] 5.2.5 Cancel / expiry releases the slot (GiST exclusion + unique index both enforced — try a double-book).

### 5.3 Owner pricing / schedule config
- [ ] 5.3.1 Owner sets `is_paid` + `hourly_rate_npr` + `slot_duration_minutes` (30–240, step 15) + opening/closing → saved.
- [ ] 5.3.2 Invalid values (rate ≤ 0 for paid, duration not multiple of 15, close ≤ open) → rejected with message.
- [ ] 5.3.3 Changing pricing while **active bookings** exist → blocked (`pricing_change_with_active_bookings`).
- [ ] 5.3.4 Owner requests verification → `verification_requested_at` set.

### 5.4 Ownership claim (⚠️ partial — admin UI missing)
- [ ] 5.4.1 As `UserA`, open portal → list **unclaimed** grounds → submit claim with evidence → success toast (`request_ground_ownership_claim`).
- [ ] 5.4.2 Claim shows as **pending** in "my claims" (`list_my_ownership_claims`).
- [ ] 5.4.3 **Admin approve/reject:** ❌ **no in-app screen** calls `admin_review_ground_ownership_claim`.
      - Temporary workaround for testing: run it via SQL/PostgREST as a platform admin:
        `select public.admin_review_ground_ownership_claim('<claim-uuid>', 'approve', null);`
      - After approve → `grounds.owner_id` set → ground now appears in owner's `list_my_owned_grounds`.
- [ ] 5.4.4 Competing pending claims for the same ground auto-rejected on approve.
- [ ] 5.4.5 Claim on an already-owned ground → conflict (409), not a crash.

---

## 6. i18n spot-check (new screens)

- [ ] In **नेपाली**, open each new screen (`myfollowingscreen`, `hirerequestsscreen`, `upgradeprofilescreen`, `groundownerportalscreen`) → headings/buttons/toasts render Devanagari, no raw `tx(` leakage, no English-only key strings.
- [ ] Switch back to English → reverts cleanly.

---

## 7. Negative / resilience

- [ ] 7.1 Airplane-mode mid-action → handled error + retry, no stuck spinner, no partial write.
- [ ] 7.2 Not-logged-in / token-expired → redirect to auth, no crash.
- [ ] 7.3 RLS: `UserA` cannot list/respond to `UserB`'s hire requests or bookings (forbidden/empty).
- [ ] 7.4 Rate limits: rapid repeated claim/booking submissions → throttled gracefully (`private.rate_limit`).

---

## Gaps found while preparing this checklist (honest)

1. **Admin ownership review UI missing** — `admin_review_ground_ownership_claim` has **no caller** in `src/`.
   Users can *submit* ground-ownership claims but an admin **cannot approve/reject them from the app**.
   → Needs a screen/section (e.g. inside `managegroundsscreen` / admin console) wired to that RPC.
2. **Payments are provider-independent ledger only** — `verify_ground_booking_payment` records a reference;
   no real gateway (eSewa/Khalti) is integrated. On-device "payment" is a manual/admin verify step.
3. **Delivery creds still pending** (unchanged): WhatsApp OTP/invite + push need their secrets/FCM;
   not part of these 5 features but affects signup→hire flows that require a verified phone.

---

## Result log

| # | Feature | Pass | Fail | Notes |
|---|---------|------|------|-------|
| 1 | Team Follow | ☐ | ☐ | |
| 2 | Player Hire | ☐ | ☐ | |
| 3 | Favorites | ☐ | ☐ | |
| 4 | Profile Upgrade | ☐ | ☐ | |
| 5 | Ground Owner + Booking | ☐ | ☐ | 5.4 admin step blocked |
| 6 | i18n | ☐ | ☐ | |
| 7 | Negative | ☐ | ☐ | |
