# Phase 2B: Feature-by-Feature Audit (Sections 1–20 / Features 1–248 + Technical Capabilities)

**Audit Date:** 2026-12-24 (Updated after **Phase 3 — Batch 5** local execution)  
**Important Input Note:** `docs/FEATURE_MASTER_LIST.md` does **not exist** in the repository (verified via filesystem search). Therefore, the author's original claim banners (`COMPLETE`, `NEED TO VERIFY`, `IMPLEMENT LATER`) could not be read verbatim from that file. Feature groupings and numbering below are reconciled from `docs/FEATURE_INVENTORY.md`, `docs/FEATURE_BY_FEATURE_RESULTS.md`, user-supplied feature lists (e.g., 24–26, 43–67, 68–80, 214–231), and full source/SQL inspection.

---

## Feature Scoring Formula (Max 100%)

Each feature is scored across 8 weighted layers (skipping N/A layers and renormalizing to 100%):

| Layer | Weight | Scoring Rule Applied in This Audit |
| --- | --- | --- |
| 1. UI complete | 20 | Screen/controls implemented, accessible, no placeholders |
| 2. DB objects | 15 | Tables, columns, constraints, indexes exist in `supabase/migrations/` (**unapplied `supabase/drafts/` = 0**) |
| 3. Backend RPC / Edge logic | 20 | Resolves with exact argument match, no overload conflict, correct business rules |
| 4. Client wiring | 15 | Client calls the matching RPC/table/edge function and updates state/caches |
| 5. Security & RLS | 10 | RLS enabled, `SECURITY DEFINER` + `SET search_path = ''`, role/ownership/block checks |
| 6. Edge cases & states | 10 | Loading, empty, error, rate-limit, concurrency/idempotency handling |
| 7. Realtime / Push | 5 | Live updates in `supabase_realtime` + push outbox where relevant (N/A renormalized if not live) |
| 8. Tests / Runtime evidence | 5 | **Strict Rule:** On-device runtime was NOT executed (scores `0/2` for runtime). Executed passing Jest (`790/790`) or Supabase mock (`198/198`) tests covering the domain earn `3/5`; untested features earn `0/5`. |

---

## Section-by-Section Feature Audit (20 Sections)

### Section 1: Authentication & Onboarding (Features 1–16)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-01 | Email Sign Up | 96% | COMPLETE | `src/app/auth/signup.tsx`, `20260101000003_helpers_triggers.sql` (auto-profile trigger); **Batch 5 (P2-05):** bilingual EN/NE UI + live language toggle; Jest passing (`3/5` test layer, 0 runtime). |
| F-02 | Email Login | 96% | COMPLETE | `src/app/auth/login.tsx`, `src/lib/auth-session.tsx`; **Batch 5 (P2-05):** bilingual EN/NE UI + live language toggle. |
| F-03 | Email Verification (OTP / Link) | 96% | COMPLETE | `src/app/auth/verify-email.tsx`, `src/app/auth/callback.tsx`; **Batch 5 (P2-05):** bilingual EN/NE UI without altering PKCE/OTP effect behavior. |
| F-04 | Password Reset / Forgot Password | 96% | COMPLETE | `src/app/auth/forgot-password.tsx`, `auth/reset-password.tsx`, `setnewpasswordscreen.tsx` (**Batch 3 P2-03:** `showToast.success`; **Batch 5 P2-05:** bilingual EN/NE UI). |
| F-05 | Google OAuth Sign-In | 75% | BLOCKED | `src/app/auth/login.tsx`, `src/app/auth/callback.tsx`, `src/lib/oauth-callback.ts` (`WebBrowser.maybeCompleteAuthSession()` in `_layout.tsx:37`). Blocked externally on verifying Supabase Auth Google OAuth client IDs + live device redirect test. |
| F-06 | WhatsApp / Phone OTP Auth | 70% | BLOCKED | `src/app/auth/verify-whatsapp.tsx`, `src/lib/whatsapp-auth-client.ts`, `supabase/functions/send-whatsapp-otp/index.ts`, `verify-whatsapp-otp/index.ts`, `phone_otp_codes` table. Blocked externally on live Meta/Twilio WhatsApp provider credentials. |
| F-07 | Phone Number Verification (In-App) | 70% | BLOCKED | `src/app/verifyaccountscreen.tsx`, `src/app/verificationcodescreen.tsx`. Blocked externally on WhatsApp OTP provider credentials. |
| F-08 | Session Persistence & Auto-Refresh | 96% | COMPLETE | `src/lib/supabase.ts` (`SecureStore` native / localStorage web), `src/lib/auth-session.tsx`. |
| F-09 | Sign Out & Cache/Token Cleanup | 96% | COMPLETE | `src/lib/sign-out.ts`, `unregisterDeviceTokensAsync()` (`src/lib/push-notifications.ts:110`), `resetSessionCaches()`. |
| F-10 | Splash & Boot Routing | 96% | COMPLETE | `src/app/splashscreen.tsx`, `src/app/_layout.tsx:130-290`. |
| F-11 | Onboarding Walkthrough | 96% | COMPLETE | `src/app/onboardingscreen.tsx` (bilingual EN/NE). |
| F-12 | Sport Selection Onboarding | 94% | COMPLETE | `src/app/sportsselectscreen.tsx`, `20261225000005_eleven_sports_catalog_and_sizes.sql` (all 11 launch sports seeded locally, pending DB push). |
| F-13 | Role / Position Setup | 94% | COMPLETE | `src/app/setupprofilescreen.tsx`, `src/app/rolesselectscreen.tsx`. |
| F-14 | Home Location Onboarding | 96% | COMPLETE | `src/app/locationselectscreen.tsx`, `complete_onboarding()` (`20261213000001:747`, rate-limited in `20261225000006`). |
| F-15 | Terms & Conditions Acceptance Gate | 96% | COMPLETE | `src/components/auth/TermsAcceptanceGate.tsx` mounted globally in `_layout.tsx:405`, calls `accept_terms` RPC (`TERMS_VERSION = '2026-12'`). |
| F-16 | Deep Link Auth Callback Handling | 95% | COMPLETE | `src/app/_layout.tsx:72-128`, `src/lib/oauth-callback.ts` (duplicate-consumption guard). |

### Section 2: User Profile & Account (Features 17–32)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-17 | View Own Profile | 96% | COMPLETE | **Batch 1 (P0-01 resolved locally):** `20261225000001_profile_cover_image_canonical.sql` adds `profiles.cover_path`, `cover_updated_at`, and exposes `cover_path` in `get_player_profile` (pending remote DB push). |
| F-18 | Edit User Profile | 96% | COMPLETE | **Batch 1 (P0-01 resolved locally):** `20261225000001` drops old 7/8-arg overloads and creates ONE canonical 10-arg `save_profile(..., p_cover_path, p_clear_cover)` with trailing `DEFAULT`s (pending remote DB push). |
| F-19 | Profile Avatar Upload (Cloudinary) | 94% | COMPLETE | `src/lib/storage.ts`, `supabase/functions/sign-cloudinary-upload/index.ts`, 90-day lock trigger in migrations. |
| F-20 | Profile Cover Photo | 96% | COMPLETE | **Batch 1 (P0-01 resolved locally):** `20261225000001` adds `profiles.cover_path`, owner-folder CHECK, 90-day lock trigger, `private.anonymize_user` cleanup, and canonical `save_profile`; tested in `batch1-canonical-fixes.test.ts` (pending DB push). |
| F-21 | Profile Bio, Area & Sports | 92% | COMPLETE | `edituserprofilescreen.tsx`, `save_profile` (`20260101000005_rpc_part1.sql`, updated in later migrations). |
| F-22 | Profile Privacy Controls (`is_public`, `discoverable`) | 96% | COMPLETE | `appsettingsscreen.tsx`, `private.can_see_profile` (`20260101000003:142`). |
| F-23 | Player Availability Toggle | 96% | COMPLETE | `userprofilescreen.tsx`, `20261223000004_player_features_complete.sql`. |
| F-24 | Player Statistics | 96% | COMPLETE | `player_stats` table, `userprofilescreen.tsx`, `singleplayerprofilescreen.tsx`, `20261223000004`. |
| F-25 | Player Achievements & Badges | 95% | COMPLETE | `achievementsscreen.tsx`, `evaluate_my_badges` (`20261223000002_fix_evaluate_my_badges_array_append.sql`), `20261214000001`. |
| F-26 | Player Verification Badge | 82% | PARTIAL | `profiles.verified` / phone verification badge displayed in profile & player cards (`20261223000004`); phone OTP verification blocked externally on WhatsApp provider creds. |
| F-27 | Share Player Profile Link | 95% | COMPLETE | `src/lib/share-links.ts`, `userprofilescreen.tsx`, `singleplayerprofilescreen.tsx`. |
| F-28 | Account Data Export (GDPR) | 95% | COMPLETE | **Batch 4 (P1-07 resolved locally):** `export-account-data/index.ts` enforces strict CORS allowlist + server-side step-up re-auth (`verifyStepUpAuth`); `appsettingsscreen.tsx` adds `'export-reauth'` password/OTP modal and blocks 401/403 RPC bypass (pending Edge Function deploy). |
| F-29 | Account Deletion & Anonymization | 95% | COMPLETE | **Batch 4 (P1-07 resolved locally):** `delete-account/index.ts` enforces strict CORS allowlist + server-side step-up re-auth (`verifyStepUpAuth`) before `delete_my_account()` + `admin.deleteUser` (pending Edge Function deploy). |
| F-30 | App Language (English / Nepali) | 96% | COMPLETE | `src/lib/i18n.tsx`, `src/lib/i18n/auth.ts`, `appsettingsscreen.tsx`; **Batch 5 (P2-05):** all **99/99** routed inventory screens (all 94 user-facing screens incl. all 10 auth/recovery/referral screens + 3 bilingual tab wrappers + 2 pure redirects) are bilingual EN/NE with English fallback and instant signed-out switching verified by Jest. |
| F-31 | App Settings & Notification Preferences | 96% | COMPLETE | `appsettingsscreen.tsx`, `notification_preferences` table + RPCs. |
| F-32 | Online / Offline Graceful Handling | 95% | COMPLETE | `src/components/offline-gate.tsx`, `src/hooks/use-network-status.ts`, `src/lib/query-cache.ts` offline fallback. |

### Section 3: Home, Discover & Navigation Shell (Features 33–42)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-33 | 5-Tab Navigation Shell | 96% | COMPLETE | `src/app/(tabs)/_layout.tsx` (Home, Discover, Community, Messages, Profile) + live unread badge. |
| F-34 | Home Dashboard (Upcoming, Nearby, Quick Actions) | 96% | COMPLETE | `src/app/(tabs)/home.tsx`, `20261223000003_tabs_home_community_discover_chat_fixes.sql`. **Batch 3 (P1-06):** `<Screen scroll={false}>` fixed nested `<FlatList>`. |
| F-35 | Discover Hub (Matches, Players, Teams, Grounds, Tournaments) | 96% | COMPLETE | `src/app/(tabs)/explore.tsx`. |
| F-36 | Global Search & Multi-Filter Modal | 95% | COMPLETE | `src/app/searchfiltersmodalscreen.tsx`. |
| F-37 | Calendar / Personal Schedule | 96% | COMPLETE | `src/app/calendarscreen.tsx` (combines matches + confirmed ground bookings); **Batch 4 (P2-06):** explicit `calendar_events` columns replace `.select('*')`. |
| F-38 | Sports Catalog & Filtering | 96% | COMPLETE | **Batch 1 (P1-09 resolved locally):** `20261225000005_eleven_sports_catalog_and_sizes.sql` keeps existing 5 sports untouched, idempotently seeds 6 missing launch sports (11 total incl. Badminton ID 6), widens team/match size CHECK & Zod schemas to `1..30`, and updates `generate_league_fixtures(UUID)` to read `sports.default_team_size` dynamically (pending DB push). |
| F-39 | Hardware Back Guard (Android) | 95% | COMPLETE | `src/components/hardware-back-guard.tsx` mounted in `_layout.tsx:402`. |
| F-40 | Global Error Boundary | 96% | COMPLETE | `src/components/GlobalErrorBoundary.tsx` wrapping root layout (`_layout.tsx:469`). |
| F-41 | Pull-to-Refresh & Shimmer Skeletons | 95% | COMPLETE | `src/components/shimmer.tsx`, `RefreshControl` across data screens. |
| F-42 | Toast, ConfirmDialog & ActionSheet System | 96% | COMPLETE | `ToastProvider`, `ConfirmProvider`, `ActionSheetProvider` in `_layout.tsx`. **Batch 3 (P2-03):** 0 raw `Alert.alert` calls remain in `src/app/`. |

### Section 4: Team Management (Features 43–67)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-43 | Create Team | 96% | COMPLETE | **Batch 1 (P0-03 resolved locally):** `20261225000003_create_team_canonical_admin_role.sql` drops BOTH 8-arg & 10-arg overloads, creates ONE canonical 10-arg `create_team` assigning `'admin'`, enforces 5-team cap across `role IN ('admin', 'captain')`, and validates sport-specific `min_team_size..max_team_size`; `src/lib/rpc.ts` & `createteamscreen.tsx` aligned (pending DB push). |
| F-44 | Edit Team | 96% | COMPLETE | **Batch 1 (P0-02 resolved locally):** `20261225000002_team_cover_image_canonical.sql` drops all old 9/11/12-arg overloads and creates ONE canonical 13-arg `update_team(..., p_cover_path, p_clear_cover)` with `src/lib/rpc.ts` & `manageteamdetailsscreen.tsx` wired (pending DB push). |
| F-45 | Delete Team | 96% | COMPLETE | `manageteamdetailsscreen.tsx:709-727`, `delete_team` RPC (blocks deletion if active matches exist), plus `admin_delete_team` (`20261224000011`). |
| F-46 | Team Profile (incl. Official Club Info) | 96% | COMPLETE | `teamprofiledetailscreen.tsx`, `get_team_profile` (now exposes `cover_path` in `20261225000002` while preserving all club/squad/stats fields from `20261212000001`), `set_team_club_profile`. |
| F-47 | Team Logo (90-Day Lock) | 95% | COMPLETE | `manageteamdetailsscreen.tsx:437-487`, Cloudinary `team-logos`, 90-day lock enforced. |
| F-48 | Team Cover Image | 96% | COMPLETE | **Batch 1 (P0-02 resolved locally):** `20261225000002` adds `teams.cover_path` + owner-folder CHECK + canonical `update_team(..., p_cover_path, p_clear_cover)` + `get_team_profile`; "Remove cover image" wired in `manageteamdetailsscreen.tsx` (pending DB push). |
| F-49 | Team Directory | 96% | COMPLETE | `teamdirectoryscreen.tsx`, `search_teams`. |
| F-50 | Team Search | 96% | COMPLETE | `teamdirectoryscreen.tsx`, `search_teams` (sport, skill, area, club filters). |
| F-51 | Join Team (Request + Cancel) | 96% | COMPLETE | **Batch 2 (P1-05 resolved):** `request_to_join_team` & `cancelJoinRequestRpc` (`public.cancel_join_request`) both wired on `teamprofiledetailscreen.tsx` with confirmation dialog, pending request lookup, cache invalidation, and unit tests (`rpc.test.ts`, `batch2-team-media-fixes.test.ts`). |
| F-52 | Team Join Requests Queue | 96% | COMPLETE | `joinrequestsscreen.tsx`, `team_join_requests` in `supabase_realtime` (`20261218000012:14`). |
| F-53 | Accept Join Requests | 96% | COMPLETE | `joinrequestsscreen.tsx`, `respond_join_request` RPC (atomic capacity check). |
| F-54 | Reject Join Requests | 96% | COMPLETE | `joinrequestsscreen.tsx`, `respond_join_request` RPC. |
| F-55 | Invite Team Members | 96% | COMPLETE | `teaminvitescreen.tsx`, `invite_to_team`, `respond_team_invite`, `team_member_invites` in `supabase_realtime`. |
| F-56 | Manage Team Members | 96% | COMPLETE | **Batch 2 (P1-01 resolved locally):** `manageteamdetailsscreen.tsx`, `teamplayerscreen.tsx`; `public.team_members` added idempotently to `supabase_realtime` in `20261226000001_team_members_realtime.sql` (pending DB push). |
| F-57 | Assign Team Roles (`admin`, `coach`, `vice_captain`, `player`) | 94% | COMPLETE | `manageteamdetailsscreen.tsx:622-679`, `set_member_role` RPC. |
| F-58 | Remove Team Members | 96% | COMPLETE | `manageteamdetailsscreen.tsx:590-620`, `remove_member` RPC. |
| F-59 | Leave Team | 96% | COMPLETE | `manageteamdetailsscreen.tsx:681-707`, `leave_team` RPC (prevents leaving as sole admin/captain). |
| F-60 | Team Captain Management (Transfer Captaincy) | 96% | COMPLETE | **Batch 2 (P1-03 resolved locally):** `20261226000002_fix_transfer_captain_unique_index.sql` locks the team row and demotes any existing `role = 'captain'` row plus caller before promoting `p_new_captain`, eliminating unique-index `23505` crashes when an `'admin'` transfers captaincy (pending DB push). |
| F-61 | Vice-Captain Management | 94% | COMPLETE | `manageteamdetailsscreen.tsx:624-673` via `set_member_role` (demotes existing VC cleanly); standalone `set_vice_captain` RPC is unused legacy. |
| F-62 | Member Position Management | 96% | COMPLETE | **Batch 2 (P1-04 resolved):** `manageteamdetailsscreen.tsx` `savePosition(overridePosition?: string | null)` now receives `null` directly from "Clear position", eliminating the stale `positionDraft` closure bug. |
| F-63 | Team Statistics | 96% | COMPLETE | `teamstatsscreen.tsx`, `team_stats` table + `teamprofiledetailscreen.tsx`. |
| F-64 | Team Posts | 96% | COMPLETE | **Batch 2 (P1-02 resolved locally):** `teampostsfeedscreen.tsx`, `create_team_post`, `team_posts` + `team_post_comments` in realtime; `'coach'` now permitted for `team-post` uploads in `src/lib/storage-permissions.ts:16` and `supabase/functions/sign-cloudinary-upload/index.ts:32` (pending Edge Function deploy). |
| F-65 | Team Chat | 96% | COMPLETE | `teamprofiledetailscreen.tsx:336-367`, `matchchatscreen.tsx`, `conversations` (`kind='team'`). |
| F-66 | Team Recruitment | 96% | COMPLETE | `postopenspotsscreen.tsx`, `playersneededscreen.tsx`, `team_recruitments` in realtime (`20261223000003:239`). |
| F-67 | Team Recruitment Closing | 96% | COMPLETE | `playersneededscreen.tsx`, `close_team_recruitment` / `close_spot_post` RPCs. |

### Section 5: Player Management & Discovery (Features 68–80)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-68 | Player Directory | 96% | COMPLETE | `playersdirectoryscreen.tsx`, `search_players` RPC. |
| F-69 | Player Search (Sport, Skill, Area, Radius) | 96% | COMPLETE | `playersdirectoryscreen.tsx`, `search_players` (`20261223000004`). |
| F-70 | Player Profiles | 96% | COMPLETE | `singleplayerprofilescreen.tsx`, `playerprofilescreen.tsx`, `get_player_profile`. |
| F-71 | Player Skills & Positions | 96% | COMPLETE | `singleplayerprofilescreen.tsx`, `player_sports` table. |
| F-72 | Player Ratings | 96% | COMPLETE | `rateindividualplayersscreen.tsx`, `rate_player` (`20261223000004:337`), 7-day window + participant check. |
| F-73 | Player Statistics | 96% | COMPLETE | `singleplayerprofilescreen.tsx`, `player_stats` table. |
| F-74 | Player Availability | 96% | COMPLETE | `playersdirectoryscreen.tsx`, `userprofilescreen.tsx`, `20261223000004`. |
| F-75 | Players Needed Feed | 96% | COMPLETE | `playersneededscreen.tsx`, `spot_posts` in `supabase_realtime` (`20261218000012:14`). |
| F-76 | Open Team Spots | 96% | COMPLETE | `postopenspotsscreen.tsx`, `create_spot_post`. |
| F-77 | Player Recruitment / Ask to Play (Hire) | 96% | COMPLETE | `asktoplayscreen.tsx`, `hirerequestsscreen.tsx`, `player_hire_requests` in realtime (`20261221000001`). |
| F-78 | Spot Requests | 96% | COMPLETE | `playersneededscreen.tsx`, `request_spot`, `spot_requests` in realtime (`20261218000012:14`). |
| F-79 | Accept / Reject Spot Requests | 96% | COMPLETE | `joinrequestsscreen.tsx`, `playersneededscreen.tsx`, `respond_spot_request`. |
| F-80 | Withdraw Spot Requests | 96% | COMPLETE | `playersneededscreen.tsx`, `withdraw_spot_request` (`20261223000004`). |

### Section 6: Challenges & Matches (Features 81–104)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-81–88 | Open Challenges, Create, Edit/Reschedule, Cancel, Request, Accept, Decline, Withdraw | 96% | COMPLETE | `openchallengesscreen.tsx`, `newchallengescreen.tsx`, `challengedetailscreen.tsx`, `create_challenge`, `update_challenge` (`20261224000004`), `request_challenge`, `respond_challenge_request`, `cancel_challenge`. `challenges` & `challenge_requests` in realtime. |
| F-89–96 | Direct Match Creation, My Matches, Match Details, Lineups/RSVP, Live Score, Cancel Match, Share Team Sheet, Match History | 96% | COMPLETE | `creatematchscreen.tsx`, `mymatcheslistscreen.tsx`, `matchdetailsscreen.tsx`, `lineupscreen.tsx`, `livescorescreen.tsx`, `shareteamsheetscreen.tsx`, `matchhistoryscreen.tsx`. `matches`, `match_results`, `match_live` in realtime. |
| F-97–104 | Submit Result, Confirm by Other Team, Dispute (max 3 attempts), Auto Stats/Ratings/Leaderboard Rollup, Recent Results Feed | 96% | COMPLETE | `matchresultsubmitscreen.tsx`, `resultsscreen.tsx`, `submit_result` & `respond_result` (`20260101000006:405-479`) enforce opponent confirmation (`v_team = r.submitted_by_team` forbidden) and call `private.apply_result(p_match_id)` to update team/player stats & leaderboard. |

### Section 7: Grounds, Venues & Hybrid Booking (Features 105–122)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-105–110 | Find Venues, Ground Locations, Add Ground, Pricing Badges, Live Tracking/Directions/Share, Server Availability Grid | 95% | COMPLETE | `findvenuescreen.tsx`, `groundlocationsscreen.tsx`, `groundavailabilitiescreen.tsx`, `get_ground_available_slots` (`20261221000003:540-635`). |
| F-111–114 | Free/Public Atomic Ground Booking, Overlap Protection (GiST + Unique), Slot Duration (30–240m step 15, 06:00–21:00, Asia/Kathmandu), Cancel Booking | 96% | COMPLETE | `bookgroundscreen.tsx`, `20261221000003_hybrid_ground_booking_and_ownership.sql:29-247, 260-635`. **Batch 4 (P2-02):** UI date picker extended from 14 days to full 90-day `Asia/Kathmandu` window (`today..today+90`) matching SQL. |
| F-115–117 | Ground Ownership Claims, Admin Claim Review, Ground Owner Portal (Pricing, Hours, Approve/Reject) | 94% | COMPLETE | `groundownerportalscreen.tsx`, `adminownershipclaimsscreen.tsx`, `request_ground_ownership_claim`, `admin_review_ground_ownership_claim` (`20261221000004` deadlock-safe lock order), `owner_update_ground_pricing`, `owner_decide_ground_booking`. |
| F-118–122 | Paid Ground Booking Checkout, eSewa/Khalti Gateway, Payment Webhook Verification, Payment Ledger, Auto-Expire Unpaid Bookings (24h) | 62% | BLOCKED | **Batch 1 (P0-04 launch guard resolved locally):** Server-side fail-closed guards enforced on `ground_bookings`, `ground_payment_transactions`, `verify_ground_booking_payment` (`20261225000004`), `verify-ground-payment/index.ts` (`503 payments_disabled` unless `PAYMENTS_ENABLED=true`), `groundownerportalscreen.tsx`, and `errors.ts` (`paid_booking_disabled`). Free/public bookings stay open and historical paid schema/rows remain intact. Full eSewa/Khalti gateway & `expire_unpaid_ground_bookings()` cron remain blocked for future payment phase (pending DB push & Edge Function deploy). |

### Section 8: Ratings, Reviews & Leaderboards (Features 123–134)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-123–134 | Post-Match Team Rating, Individual Player Rating (7-day window, verified participants), Detailed Team Ratings, Received Reviews, Favorite Voting (Team/Player), Team/Player/Favorite Leaderboards | 96% | COMPLETE | `matchratingscreen.tsx`, `rateindividualplayersscreen.tsx`, `teamdetailedratingscreen.tsx`, `reviewsscreen.tsx`, `leaderboardscreen.tsx`, `rate_opponent`, `rate_player`, `vote_favorite`, `team_leaderboard`, `player_leaderboard` (`20261218000015`), `favorite_votes` in realtime. |

### Section 9: Tournaments & Leagues (Features 135–152)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-135–152 | League Directory, Find Tournaments, Create Tournament (Round-Robin / Knockout / Group, Max Teams), Invite Code Join, Join & Leave League (Blocked Post-Fixtures), Organizer Fixture Generation, Knockout Auto-Advance Bracket, Standings Table (Pts → GD → GF → Name) & Share | 96% | COMPLETE | `leaguescreen.tsx`, `findtournscreen.tsx`, `createtournamentscreen.tsx`, `tournamentdashboardscreen.tsx`, `tournamentdetailsscreen.tsx`, `fixturesscreen.tsx`, `bracketscreen.tsx`, `leaguestandingsscreen.tsx`, `20261218000011`, `20261218000013` (auto-advance), `20261224000002` (organizer fixtures), `20261224000003` (safe `leave_league`), `20261020000010:690-723` (`league_standings`). |

### Section 10: Social & Community Feed (Features 153–166)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-153–166 | Community Feed (Posts, Challenges, Spots, Recruitments), Create Post Modal, Post Likes, Post Comments, Follow/Unfollow Players & Teams, Following & Followers Lists, Real-Time Feed Updates | 96% | COMPLETE | `(tabs)/post.tsx`, `CommunityFeedScreen.tsx`, `createpostmodalscreen.tsx`, `myfollowingscreen.tsx`, `20261221000001`, `20261221000002`, `20261223000001`, `20261223000003`, `20261224000001` (`list_my_followers`). **Batch 2 (P1-02):** Coach team-post image uploads fixed locally (pending `sign-cloudinary-upload` Edge Function deploy). |

### Section 11: Messaging & Chat (Features 167–178)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-167–178 | Direct Chat, Team Chat, Match Chat, Chat List (`list_my_chats` last-body fix), Live Unread Badge (`get_total_unread_count`), Edit Message (`edit_message`), Soft-Delete Message, Typing Indicators (`message_typing` RLS + realtime), Read Receipts, Mute Conversation, Block Enforcement in Chat | 96% | COMPLETE | `chatslistscreen.tsx`, `matchchatscreen.tsx`, `src/lib/messaging.ts`, `src/hooks/use-unread-counts.ts`, `20261217000005`, `20261223000003:239` (`conversation_members` realtime), `20261224000012` (`get_total_unread_count`), `20261224000013` (`list_my_chats` fix). |

### Section 12: Notifications & Push (Features 179–186)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-179–182 | In-App Notification Inbox, Unread Count Badge, Mark Read / Mark All Read, Deep-Link Notification Routing | 96% | COMPLETE | `appnotificationscreen.tsx`, `src/lib/notification-routing.ts`, `src/app/_layout.tsx:78-83`, `notifications` in `supabase_realtime`. |
| F-183–186 | Push Token Registration & Sign-Out Cleanup, Push Outbox Queue, Scheduled Worker (`process-push-outbox`), Native FCM/APNs Delivery | 74% | BLOCKED | Code complete (`src/lib/push-notifications.ts`, `notification_outbox`, `process-push-outbox/index.ts`, `.github/workflows/push-outbox.yml`). Blocked externally on FCM `google-services.json`, APNs certs, EAS dev/prod build, and GitHub secret `PUSH_OUTBOX_CRON_SECRET`. |

### Section 13: Location & Maps (Features 187–194)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-187–191 | GPS Location Fetch with Denied Fallback (Kathmandu Center), Distance Calculation (Haversine), Nearby Grounds/Matches/Players/Tournaments, Open External Directions | 96% | COMPLETE | `src/lib/nearby.ts:348-386` (Kathmandu fallback `27.7172, 85.324`), `src/lib/ground-location.ts`. |
| F-192–194 | Interactive Native Map View (Challenges & Grounds Pins, Live Tracking) | 60% | BLOCKED | `mapviewscreen.tsx`, `live-map.web.tsx` works; **P0-05:** `live-map.native.tsx` requires Google Maps API key in `app.json` + native dev build (not configured). |

### Section 14: Privacy, Safety & Moderation (Features 195–201)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-195–201 | Block / Unblock Users, Mutual Block Hiding Across Profiles/Search/Chat/Ratings, Content Reporting, Profile Visibility Rules, Rate Limiting, Private Audit Trail | 96% | COMPLETE | `blockedusersscreen.tsx`, `reportcontentscreen.tsx`, `private.is_blocked_between`, `private.can_see_profile`, `private.rate_limit`, `private.audit` (`20260101000001`, `20260101000003`, `20260101000007`). |

### Section 15: Settings & Preferences (Features 202–207)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-202–207 | Dynamic Settings Hub, Notification Toggles, Privacy Toggles, Language Switcher (EN/NE), Legal/Terms Viewer, Account Export & Deletion | 96% | COMPLETE | `appsettingsscreen.tsx` (all toggles DB-backed). **Batch 4 (P1-07):** Step-up re-authentication modal & strict 401/403 handling wired for `export-account-data` & `delete-account` (pending Edge Function deploy). |

### Section 16: Referrals, Invitations & Rewards (Features 208–213)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-208–213 | Referral Code Generation, Send Referral/Invitation, Code Verification, Onboarding + Phone Verification Gate, Immutable Reward Ledger, Duplicate-Phone & 50-Cap Anti-Abuse, Advisory Lock Concurrency | 93% | PARTIAL | **Batch 1 (P1-10 hardened locally without device fingerprinting):** `20261225000006_referral_anti_abuse_hardening.sql` preserves `NSL-XXXX-XXXX` + 6-digit invite codes + immutable ledger, adds active-inviter guard, ordered dual advisory locks (`referral_phone:` then `referral_credit:`), deleted-account phone replay check via `metadata->>'referred_phone_norm'`, strict `ROW_COUNT` ledger-to-balance idempotency, rate-limited `complete_onboarding`, and `admin`/`captain` parity in `get_referral_dashboard`. **Confirmed by user:** Reward configuration stays at **50 points = NPR 50** across DB migrations, UI, backend logic, and tests (do NOT revert to NPR 5). Remaining blocker: WhatsApp OTP provider credentials (`P1-08`). |

### Section 17: Admin Panel (Features 232–240)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-232–240 | Admin Dashboard (`admin_get_platform_stats`), Reports Queue (`admin_list_reports`, `admin_resolve_report`, `admin_hide_rating`, `admin_delete_post`), Ground Verification & Pricing, Ownership Claims Review, Player Moderation (`admin_set_user_status`), Team Moderation (`admin_delete_team`), Match/Challenge/Tournament Monitoring, Audit Log Viewer (`admin_list_audit_logs`) | 96% | COMPLETE | All 10 admin screens + 14 `admin_*` RPCs guarded by `private.require_admin()` + `private.audit(...)` (`20261020000010`, `20261221000004`, `20261221000005`, `20261224000010`, `20261224000011`, `20261224000014`). **Batch 3 (P1-06):** Nested `<FlatList>`/`<ScrollView>` resolved on all admin screens. |

### Section 18: Premium, Rewarded Ads & Custom Themes (Features 214–231 — **DEFERRED**)
| ID / Range | Feature | Score | Status | What Exists Today (Report Only — Do Not Implement) |
| --- | --- | --- | --- | --- |
| F-214–219 | Premium Subscriptions, Paid Plans, Payment Checkout, Entitlements | 40% | DEFERRED | `upgradeprofilescreen.tsx` UI + `redeem_points_for_premium` RPC (`20261221000001:648`) exist for points redemption; no IAP (Apple/Google Billing) or payment gateway. |
| F-220–225 | Rewarded Video Ads, AdMob SDK, Ad Rewards Ledger | 0% | DEFERRED | Not implemented (zero AdMob / ad SDK dependencies in `package.json`). |
| F-226–231 | Premium Custom Themes / Cosmetic Store | 30% | DEFERRED | Base Light/Dark `ThemeProvider` exists (`src/theme/theme-context.tsx`; root `_layout.tsx` theme hook-order bug fixed in Batch 3 P2-01); no paid/unlockable theme packs. |

### Section 19: Media, Sharing & External Integrations (Features 241–248)
| ID / Range | Feature | Score | Status | Evidence (`file:line` / migration) & Gaps |
| --- | --- | --- | --- | --- |
| F-241–244 | Signed Cloudinary Image Uploads, Auto Optimization (`f_auto,q_auto`), Private Namespace (`nsl/`), Client Image Picker/Crop | 96% | COMPLETE | `src/lib/storage.ts:6,24,248`, `sign-cloudinary-upload/index.ts`. **Batch 2 (P1-02):** `'coach'` allowed for `team-post`; **Batch 4 (P1-07):** CORS restricted to allowlist (`requestCors`, 0 `*`, pending Edge Function deploy). |
| F-245–248 | Share Links (Profile, Team, Standings, Ground), External Maps Directions, Welcome Email Edge Function | 94% | COMPLETE | `src/lib/share-links.ts`, `src/lib/ground-location.ts`, `supabase/functions/welcome-email/index.ts` (**Batch 4 P1-07:** strict CORS allowlist, pending Edge Function deploy). |

### Section 20: Technical Capabilities (T-01–T-12)
| ID | Capability | Score | Status | Evidence & Gaps |
| --- | --- | --- | --- | --- |
| T-01 | TypeScript Type Safety (`tsc --noEmit`) | 100% | COMPLETE | Executed `npx tsc --noEmit` → **PASS (0 errors)**. |
| T-02 | ESLint Hygiene (`npx eslint .`) | 100% | COMPLETE | **Batch 4 (P2-06):** Executed `npx eslint .` → **0 errors, 0 warnings** (all 36 warnings resolved via memoized `tx` in `useLanguage()`, merged responsive imports, and ref-based team load guard). |
| T-03 | Automated Unit & Mock Test Suite | 99% | COMPLETE | Executed `npx jest --watchAll=false` (**60/60 suites, 790/790 tests PASS**, incl. 16 net Batch 5 i18n tests) & `test:supabase-mocks` (**198 pass, 0 fail, 1 skipped**). |
| T-04 | Schema & Migration Integrity | 95% | COMPLETE | **Batch 1 & Batch 2 resolved locally:** 101 canonical migrations (`20261225000001`–`20261226000002`); **Batch 4 (P2-07):** 6 superseded drafts & 2 stray root files deleted; verified by `check-schema.mjs` (145 RPCs, 35 tables) and Jest suites. Pending approved remote DB push. |
| T-05 | Database RLS & `SECURITY DEFINER` Hardening | 98% | COMPLETE | 60/60 public tables have RLS enabled; 0 `SECURITY DEFINER` functions missing `SET search_path`. |
| T-06 | Realtime Subscription Completeness | 98% | COMPLETE | **Batch 2 (P1-01 resolved locally):** **19/19 (100%)** client-subscribed tables are now in `supabase_realtime` (`team_members` added in `20261226000001_team_members_realtime.sql`, pending remote DB push). |
| T-07 | Edge Function Security & Deployment Readiness | 92% | COMPLETE | **Batch 4 (P1-07 resolved locally):** Strict CORS allowlist (`_shared/security.ts`, **0** wildcard `*` headers across all 11 functions) and server-side step-up re-auth on `export-account-data` & `delete-account`; verified by 198 passing mock tests. Pending approved remote Edge Function deploy. |
| T-08 | Dependency & Expo SDK Health (`expo-doctor`) | 100% | COMPLETE | **Batch 4 (P2-04 resolved):** Aligned all 8 Expo SDK 57 packages via `npx expo install --fix`; executed `npx expo-doctor` → **21/21 checks passed. No issues detected!** |
| T-09 | Scroll / Virtualization Performance | 98% | COMPLETE | **Batch 3 (P1-06 resolved):** All 19 genuine nested `<FlatList>`/`<VirtualizedList>`/vertical `<ScrollView>` violations fixed across `src/app/` and locked at **0 violations** by the brace-aware JSX scanner in `src/lib/batch3-layout-theme-a11y-fixes.test.ts`. |
| T-10 | Bilingual EN/NE Internationalization | 98% | COMPLETE | **Batch 5 (P2-05 resolved):** All 10 English-only auth/recovery/referral screens (`9` in `src/app/auth/` + `setnewpasswordscreen.tsx`), 3 shared auth components, and auth error helpers translated via `src/lib/i18n/auth.ts`; signed-out `setLanguage()` rollback fixed in `src/lib/i18n.tsx`; **99/99** inventory screens bilingual with 0 duplicate keys & full Jest regression coverage (`i18n.test.ts`, `batch5-auth-i18n.test.tsx`). Non-inventory `+not-found.tsx` fallback remains English-only per scope. |
| T-11 | Cron / Background Maintenance Automation | 65% | PARTIAL | Push outbox workflow exists (`.github/workflows/push-outbox.yml`), but `expire_unpaid_ground_bookings()` & `run_maintenance()` only exist in manual `supabase/maintenance_cron.sql`. |
| T-12 | Physical Device Runtime & Store Build Readiness | 0% | NEEDS MANUAL VERIFICATION | Zero on-device iOS/Android test runs executed; EAS credentials, Google Maps SDK key, FCM/APNs, WhatsApp provider, remote DB push, Edge Function deploys, and payment gateway remain pending. |

---

## 20-Section Rollup Table (Post–Batch 5 Local)

| # | Section | Features | Complete | Partial | Broken | Blocked | Deferred | NMV | Avg % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Authentication & Onboarding | 16 | 13 | 0 | 0 | 3 | 0 | 0 | 90.8% |
| 2 | User Profile & Account | 16 | 15 | 1 | 0 | 0 | 0 | 0 | 93.8% |
| 3 | Home, Discover & Navigation Shell | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 95.7% |
| 4 | Team Management | 25 | 25 | 0 | 0 | 0 | 0 | 0 | 95.8% |
| 5 | Player Management & Discovery | 13 | 13 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 6 | Challenges & Matches | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 7 | Grounds, Venues & Hybrid Booking | 18 | 13 | 0 | 0 | 5 | 0 | 0 | 85.8% |
| 8 | Ratings, Reviews & Leaderboards | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 9 | Tournaments & Leagues | 18 | 18 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 10 | Social & Community Feed | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 11 | Messaging & Chat | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 12 | Notifications & Push | 8 | 4 | 0 | 0 | 4 | 0 | 0 | 85.0% |
| 13 | Location & Maps | 8 | 5 | 0 | 0 | 3 | 0 | 0 | 82.5% |
| 14 | Privacy, Safety & Moderation | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 15 | Settings & Preferences | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 16 | Referrals, Invitations & Rewards | 6 | 0 | 6 | 0 | 0 | 0 | 0 | 93.0% |
| 17 | Admin Panel | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 18 | Premium, Rewarded Ads & Themes (**DEFERRED**) | 18 | 0 | 0 | 0 | 0 | 18 | 0 | 23.3% |
| 19 | Media, Sharing & External Integrations | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 95.0% |
| 20 | Technical Capabilities | 12 | 10 | 1 | 0 | 0 | 0 | 1 | 86.9% |
| **TOTAL (excl. DEFERRED)** | **19 active sections** | **242** | **218** | **8** | **0** | **15** | **0** | **1** | **93.4%** |
| **TOTAL (incl. DEFERRED)** | **All 20 sections** | **260** | **218** | **8** | **0** | **15** | **18** | **1** | **88.6%** |

### Headline Feature Completion Math (Post–Batch 5 Local)
- **Product Features Only (Features 1–248):**
  - **Without DEFERRED (230 active features):** `21,567 / 230 = 93.8%` weighted code/backend score (**0 features `BROKEN` locally**; 15 `BLOCKED` by external gateways/credentials; Batch 1/2/4 DB migrations & Edge Functions pending remote push/deploy; on-device runtime = 0%).
  - **With DEFERRED (all 248 features):** `(21,567 + 420) / 248 = 88.7%`.
- **All 20 Sections Combined (248 Features + 12 Technical Capabilities = 260 items):**
  - **Without DEFERRED (242 items):** `22,610 / 242 =` **93.4%**
  - **With DEFERRED (260 items):** `23,030 / 260 =` **88.6%**
