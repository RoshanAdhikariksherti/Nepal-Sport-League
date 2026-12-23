# Phase 2 — Feature-by-Feature Completion

Feature% weighs: UI (Phase 1) 20 · DB objects 15 · backend logic 20 · client wiring 15 · security 10 · edge cases 5 · realtime/push 5 · test/runtime evidence 10. **Runtime evidence = 0 for all (no device run)**, and cash-payment features lose the backend-logic layer (no real gateway). Only 5 sports seeded.

## A. Newer features (explicit Phase 2 list)

| # | Feature | Backend evidence | Feature% | Status | What is missing |
|---|---|---|---|---|---|
| F01 | Hybrid ground booking | `book_ground` atomic `FOR SHARE` + rate_limit 30/day + unique-slot guard, mig 20261221000003:343/516/541 | 85 | PARTIAL | No real cash gateway (HMAC stub only); no device run |
| F02 | Ground ownership claim + admin review | `request_ground_ownership_claim` / `admin_review_ground_ownership_claim` 20261221000003:640/676, 000004/5, `require_admin()` | 88 | PARTIAL | claim→review→flip untested on device |
| F03 | Ground owner portal | `list_my_owned_grounds`/`owner_update_ground_pricing`/`owner_request_ground_verification`/`owner_decide_ground_booking` 20261221000003:822-1109 | 88 | PARTIAL | owner decision flow live-unverified |
| F04 | Points + premium | `redeem_points_for_premium` 20261221000001:648; badges `get_my_badges`/`evaluate_my_badges` 20261214000001, 20261218000002 | 85 | PARTIAL | points-only, no cash premium; device untested |
| F05 | Upgrade profile (screen) | upgradeprofilescreen.tsx:123 → redeem_points_for_premium | 78 | PARTIAL | no plan/cash capture; purchase flow unverified |
| F06 | Community clubs | `set_team_club_profile` 20261212000001:121 | 85 | PARTIAL | club read-back device-unverified |
| F07 | Directed challenges | `list_directed_challenges`/`respond_directed_challenge` 20261218000004:107/145 | 88 | PARTIAL | accept→match path untested live |
| F08 | Expanded tournaments | `create_tournament` 20261218000009, `generate_league_fixtures` 000011, `advance_knockout_round` 000013 | 85 | PARTIAL | knockout auto-advance (trigger) unproven on device |
| F09 | Hire requests | `create/list/respond/cancel_hire_request` 20261221000001:191-318, rate_limit 20/day | 88 | PARTIAL | negotiation flow live-untested |
| F10 | Follow / my following | `follow_user/team`, `unfollow_*`, `get_follow_stats`, `list_my_following` 20261212000002 / 20261221000001/2 | 90 | DONE | only on-device run missing |
| F11 | Calendar | `calendar_events` table+RLS 20261025000002:139, fed by book_ground | 80 | PARTIAL | raw table writes, no dedicated RPC; booking-derived only |
| F12 | Live score | `set_live_score` 20261020000010:531, `match_live` realtime | 88 | PARTIAL | realtime push end-to-end untested |
| F13 | Map view | react-native-maps live-map.native.tsx:1, web fallback | **55** | **STARTED** | **needs Google Maps SDK key/provider config** + dev build; runtime unverified |
| F14 | Notifications + push | `register_device_token`, outbox+trigger 20261212000002:256, backoff 20261217000004; 2 edge fns | 78 | PARTIAL | fns deploy unconfirmed; needs google-services.json/APNs; no device run |
| F15 | Referral / invitation + rewards | `create_referral_invitation`/`verify_referral_code`/`get_referral_dashboard` 20261119000001, hardening 20261213000001 | 85 | PARTIAL | invite→signup→reward credit device-untested |
| F16 | WhatsApp OTP | send/verify-whatsapp-otp fns, atomic consume 20261116000004 | 68 | PARTIAL | needs live WhatsApp provider creds; fn deploy unconfirmed; no OTP round-trip |
| F17 | Google OAuth | `signInWithOAuth({google})` auth.ts:153/168, callback route | 62 | PARTIAL | needs Supabase Google provider config; token exchange unproven |
| F18 | Account deletion | `delete_my_account` rpc_part1:100 + delete-account fn 20261217000005 | 85 | PARTIAL | fn deploy unconfirmed; no device run |
| F19 | Data export | `export_my_account_data` 20261217000003 + export-account-data fn | 85 | PARTIAL | no step-up re-auth (PII risk); deploy unconfirmed |
| F20 | Block / report | `block_user`/`unblock_user`/`report_content` rpc_part3:233-264, rate_limit 50/day | 88 | PARTIAL | live-untested |
| F21 | Privacy settings | `is_public`/`discoverable` columns; toggles appsettingsscreen.tsx:189/276 | 82 | PARTIAL | enforcement in search not device-verified |

**Newer-features average = 81.7%.**

## B. Core features (FEATURE_INVENTORY §A–L)

| Feature | Feature% | Status | Evidence / note |
|---|---|---|---|
| Email signup + verify | 88 | PARTIAL | signUp/verify real; device-unverified |
| Email login | 90 | DONE | signInWithPassword wired |
| Password reset | 90 | DONE | forgot/reset screens |
| Invitation gate | 90 | DONE | verify_invitation_code |
| Onboarding wizard | 90 | DONE | complete_onboarding |
| Teams CRUD/roles/transfer/invites/join | 92 | DONE | create_team, transfer_captain, decide_join_request |
| Player directory/recruitment/open-spots/ratings | 90 | DONE | search_players, request_spot, rate_player |
| Matches create/lineup/time/result/ratings | 90 | DONE | create_challenge, set_match_lineup, submit_result |
| Challenges browse/request/decide/cancel | 92 | DONE | create_challenge, decide_challenge_request |
| Social posts/feed/likes/comments | 92 | DONE | create_team_post, toggle_post_like, add_post_comment |
| Messaging direct/match/team/realtime/read/mute | 86 | PARTIAL | **conversation_members not in realtime publication** → live unread gap |
| Notifications in-app | 90 | DONE | notifications table + mark_all_read |
| Admin dashboard/reports/moderation | 84 | PARTIAL | dashboard/stats via raw table count, not admin_* RPC |
| Media upload (Cloudinary) | 80 | PARTIAL | ships UNSIGNED by default; namespace `nsl/` added |

**Overall feature average (core + newer) ≈ 86%.**

## Sports coverage defect
Only **Cricket, Futsal, Football, Basketball, Volleyball** seeded (`20260101000002_tables.sql:17-22`). **Badminton** = 1 dangling SQL reference (fixtures CASE, no row) → defect. Tennis/Table Tennis/Athletics/Esports/Kabaddi/Swimming/Hockey/Boxing = entirely absent.
