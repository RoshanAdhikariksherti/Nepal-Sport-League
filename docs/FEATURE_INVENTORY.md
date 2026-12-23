# NSL Feature Inventory

> **STATUS UPDATE 2026-12-21 (commit `69e1589`):** counts below are stale. Current verified
> totals: **98 routed screens**, **78 migrations**, **11 edge functions**, **144 client-referenced
> RPCs** (all resolve static + live). New since this doc: hybrid ground booking + ownership
> claim/review, points/premium, community clubs, directed challenges, expanded tournaments,
> hire/follow. Sports: **only 5 seeded** (Cricket, Futsal, Football, Basketball, Volleyball);
> Badminton is a dangling reference; Tennis/Table Tennis/Athletics/Esports/Kabaddi/Swimming/
> Hockey/Boxing are NOT implemented. Authoritative status: `docs/PROJECT_STATUS.md`.

**Generated:** 2026-12-13 (see banner above for 2026-12-21 corrections)
**Total Screens Discovered:** 74 → **98** (current)
**Total Database Tables:** 34 public + private schema → **38+ public**
**Total RPC Functions:** 40+ → **144** (client-referenced)
**Total Edge Functions:** 7 → **11**

---

## Screen Inventory (from src/app/)

### Authentication & Onboarding (12 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| splashscreen.tsx | /splashscreen | App initialization |
| onboardingscreen.tsx | /onboardingscreen | First-time user flow |
| auth/login.tsx | /auth/login | Email/password sign in |
| auth/signup.tsx | /auth/signup | Email/password registration |
| auth/verify-email.tsx | /auth/verify-email | Email OTP verification |
| auth/verify-whatsapp.tsx | /auth/verify-whatsapp | WhatsApp OTP verification |
| auth/forgot-password.tsx | /auth/forgot-password | Password reset request |
| auth/reset-password.tsx | /auth/reset-password | Password reset completion |
| auth/callback.tsx | /auth/callback | OAuth/deep link handler |
| auth/send-invitation.tsx | /auth/send-invitation | Send invitation code |
| auth/enter-invitation-code.tsx | /auth/enter-invitation-code | Redeem invitation |
| setupprofilescreen.tsx | /setupprofilescreen | Profile completion |
| sportsselectscreen.tsx | /sportsselectscreen | Sport preferences |
| locationselectscreen.tsx | /locationselectscreen | Location/area selection |
| rolesselectscreen.tsx | /rolesselectscreen | Player role selection |

### Tab Navigation (6 tabs)
| Screen | Tab | Purpose |
|--------|-----|---------|
| home.tsx | Home | Dashboard, nearby, matches, teams |
| explore.tsx | Explore | Discovery (teams, players, matches) |
| chats.tsx | Chats | Conversation list |
| post.tsx | Post | Create post modal |
| profile.tsx | Profile | User profile & settings |

### Profile & Account (6 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| userprofilescreen.tsx | /userprofilescreen | View any user profile |
| edituserprofilescreen.tsx | /edituserprofilescreen | Edit own profile |
| singleplayerprofilescreen.tsx | /singleplayerprofilescreen | Player profile view |
| achievementsscreen.tsx | /achievementsscreen | User achievements |
| blockedusersscreen.tsx | /blockedusersscreen | Manage blocked users |
| appsettingsscreen.tsx | /appsettingsscreen | App settings |

### Teams (11 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| createteamscreen.tsx | /createteamscreen | Create new team |
| myteamsscreen.tsx | /myteamsscreen | List user's teams |
| teamprofiledetailscreen.tsx | /teamprofiledetailscreen | Team detail view |
| teamdirectoryscreen.tsx | /teamdirectoryscreen | Browse teams |
| teammanagementscreen.tsx | /teammanagementscreen | Manage team (captain) |
| manageteamdetailsscreen.tsx | /manageteamdetailsscreen | Team settings |
| teaminvitescreen.tsx | /teaminvitescreen | Invite members |
| joinrequestsscreen.tsx | /joinrequestsscreen | Manage join requests |
| teamplayerscreen.tsx | /teamplayerscreen | Team roster |
| teammatchesscreen.tsx | /teammatchesscreen | Team match history |
| teamstatsscreen.tsx | /teamstatsscreen | Team statistics |
| teampostsfeedscreen.tsx | /teampostsfeedscreen | Team posts feed |

### Matches & Challenges (14 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| newchallengescreen.tsx | /newchallengescreen | Create challenge |
| openchallengesscreen.tsx | /openchallengesscreen | Browse open challenges |
| challengedetailscreen.tsx | /challengedetailscreen | Challenge detail |
| managechallengesscreen.tsx | /managechallengesscreen | Manage challenges |
| findmatch.tsx | /findmatch | Find matches |
| matchdetailsscreen.tsx | /matchdetailsscreen | Match details |
| matchhistoryscreen.tsx | /matchhistoryscreen | Match history |
| mymatcheslistscreen.tsx | /mymatcheslistscreen | My matches |
| creatematchscreen.tsx | /creatematchscreen | Create match |
| managematchscreen.tsx | /managematchscreen | Manage match |
| matchchatscreen.tsx | /matchchatscreen | Match chat |
| matchratingscreen.tsx | /matchratingscreen | Rate match participants |
| matchresultsubmitscreen.tsx | /matchresultsubmitscreen | Submit result |
| rateindividualplayersscreen.tsx | /rateindividualplayersscreen | Rate players |
| teamdetailedratingscreen.tsx | /teamdetailedratingscreen | Team rating detail |
| lineupscreen.tsx | /lineupscreen | Match lineup |

### Tournaments & Leagues (7 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| createtournamentscreen.tsx | /createtournamentscreen | Create tournament |
| tournamentdetailsscreen.tsx | /tournamentdetailsscreen | Tournament detail |
| tournamentdashboardscreen.tsx | /tournamentdashboardscreen | Tournament dashboard |
| managetournamentsscreen.tsx | /managetournamentsscreen | Manage tournaments |
| findtournscreen.tsx | /findtournscreen | Find tournaments |
| leaguescreen.tsx | /leaguescreen | League view |
| leaguestandingsscreen.tsx | /leaguestandingsscreen | League standings |
| bracketscreen.tsx | /bracketscreen | Tournament bracket |
| fixturesscreen.tsx | /fixturesscreen | League fixtures |
| resultsscreen.tsx | /resultsscreen | Results |
| calendarscreen.tsx | /calendarscreen | Calendar view |

### Players (4 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| playersdirectoryscreen.tsx | /playersdirectoryscreen | Browse players |
| playersneededscreen.tsx | /playersneededscreen | Players needed (spots) |
| postopenspotsscreen.tsx | /postopenspotsscreen | Post open spots |
| asktoplayscreen.tsx | /asktoplayscreen | Ask to play |

### Grounds & Venues (5 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| groundlocationsscreen.tsx | /groundlocationsscreen | Browse grounds |
| groundavailabilitiescreen.tsx | /groundavailabilitiescreen | Ground availability |
| bookgroundscreen.tsx | /bookgroundscreen | Book ground |
| managegroundsscreen.tsx | /managegroundsscreen | Manage grounds (admin) |
| mapviewscreen.tsx | /mapviewscreen | Map view |

### Social & Communication (7 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| chatslistscreen.tsx | /chatslistscreen | Chat list |
| createpostmodalscreen.tsx | /createpostmodalscreen | Create post modal |
| appnotificationscreen.tsx | /appnotificationscreen | Notifications |
| reportcontentscreen.tsx | /reportcontentscreen | Report content |
| reviewsscreen.tsx | /reviewsscreen | Reviews |
| shareteamsheetscreen.tsx | /shareteamsheetscreen | Share team sheet |
| livescorescreen.tsx | /livescorescreen | Live scores |

### Admin (2 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| admindashboardscreen.tsx | /admindashboardscreen | Admin dashboard |
| adminreportsscreen.tsx | /adminreportsscreen | Admin reports |

### Other (6 screens)
| Screen | Route | Purpose |
|--------|-------|---------|
| leaderboardscreen.tsx | /leaderboardscreen | Leaderboards |
| findvenuescreen.tsx | /findvenuescreen | Find venues |
| verificationcodescreen.tsx | /verificationcodescreen | Verify code |
| verifyaccountscreen.tsx | /verifyaccountscreen | Verify account |
| setnewpasswordscreen.tsx | /setnewpasswordscreen | Set new password |
| searchfiltersmodalscreen.tsx | /searchfiltersmodalscreen | Search filters |

---

## Feature Mapping by Category

### A. Authentication & Account Management
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Email registration | signup, verify-email | signUp, verifyOtp | 🔍 |
| Email login | login | signInWithPassword | 🔍 |
| Google OAuth | login | signInWithOAuth | 🔍 |
| WhatsApp OTP | verify-whatsapp | send-whatsapp-otp, verify-whatsapp-otp | 🔍 |
| Phone OTP | smsverifyscreen | phone_otp_codes RPCs | 🔍 |
| Password reset | forgot-password, reset-password | resetPasswordForEmail | 🔍 |
| Account deletion | appsettings | delete_my_account | 🔍 |
| Session persistence | _layout | auth-session provider | 🔍 |
| Invitation codes | enter-invitation-code | verify_invitation_code | 🔍 |
| Profile completion | setupprofile, sportsselect, locationselect | create_team, player_sports | 🔍 |

### B. User Profiles
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Profile view | userprofilescreen, singleplayerprofilescreen | profiles table + RLS | 🔍 |
| Profile edit | edituserprofilescreen | profiles UPDATE (RLS) | 🔍 |
| Avatar upload | edituserprofilescreen | storage: avatars bucket | 🔍 |
| Sports preferences | sportsselectscreen, playerprofilescreen | player_sports table | 🔍 |
| Player stats | userprofilescreen | player_stats view | 🔍 |
| Achievements | achievementsscreen | player_ratings, team_ratings | 🔍 |
| Verification status | verifyaccountscreen | email_verified, phone_verified | 🔍 |
| Privacy settings | appsettings, edituserprofile | is_public, discoverable | 🔍 |
| Blocked users | blockedusersscreen | blocks table | 🔍 |

### C. Sports Categories (5 implemented)
| Sport | Min | Max | Default | Screens |
|-------|-----|-----|---------|---------|
| Cricket | 5 | 15 | 11 | All match/team screens |
| Futsal | 3 | 8 | 5 | All match/team screens |
| Football | 5 | 15 | 11 | All match/team screens |
| Basketball | 3 | 8 | 5 | All match/team screens |
| Volleyball | 3 | 12 | 6 | All match/team screens |

### D. Teams & Organizations
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Create team | createteamscreen | create_team RPC | 🔍 |
| Edit team | manageteamdetailsscreen | update_team RPC | 🔍 |
| Delete team | manageteamdetailsscreen | delete_team RPC | 🔍 |
| Team profile | teamprofiledetailscreen | teams + team_members + team_stats | 🔍 |
| Team directory | teamdirectoryscreen | search_teams RPC | 🔍 |
| Join requests | joinrequestsscreen | request_to_join_team, decide_join_request | 🔍 |
| Invitations | teaminvitescreen | create_team_invite, accept_team_invite | 🔍 |
| Member management | teammanagementscreen | set_member_position, remove_member | 🔍 |
| Role management | teammanagementscreen | transfer_captain, set_vice_captain | 🔍 |
| Leave team | teammanagementscreen | leave_team RPC | 🔍 |
| Team stats | teamstatsscreen | team_stats table | 🔍 |
| Team posts | teampostsfeedscreen | team_posts + create_team_post | 🔍 |
| Team chat | chatslistscreen | conversations (kind='team') | 🔍 |

### E. Players
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Player directory | playersdirectoryscreen | search_players RPC | 🔍 |
| Player profile | singleplayerprofilescreen | profiles + player_stats + player_sports | 🔍 |
| Player skills | playerprofilescreen | player_sports table | 🔍 |
| Player ratings | rateindividualplayersscreen | rate_player RPC | 🔍 |
| Players needed | playersneededscreen | spot_posts + spot_requests | 🔍 |
| Post open spots | postopenspotsscreen | create_spot_post RPC | 🔍 |
| Spot requests | playersneededscreen | request_spot, decide_spot_request | 🔍 |

### F. Challenges & Competitions
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Create challenge | newchallengescreen | create_challenge RPC | 🔍 |
| Browse challenges | openchallengesscreen | search_challenges RPC | 🔍 |
| Challenge detail | challengedetailscreen | challenges + challenge_requests | 🔍 |
| Request challenge | challengedetailscreen | request_challenge RPC | 🔍 |
| Decide request | managechallengesscreen | decide_challenge_request RPC | 🔍 |
| Cancel challenge | managechallengesscreen | cancel_challenge RPC | 🔍 |
| Match creation | (auto on accept) | decide_challenge_request → matches | 🔍 |
| Match lineup | lineupscreen | set_match_lineup RPC | 🔍 |
| Time proposals | matchdetailsscreen | propose_match_time, respond_match_time | 🔍 |
| Cancel match | matchdetailsscreen | cancel_match RPC | 🔍 |
| Leave match | matchdetailsscreen | leave_match RPC | 🔍 |
| Submit result | matchresultsubmitscreen | submit_result RPC | 🔍 |
| Confirm result | matchdetailsscreen | respond_result RPC | 🔍 |
| Player ratings | matchratingscreen | rate_player RPC | 🔍 |
| Team ratings | teamdetailedratingscreen | rate_team RPC | 🔍 |

### G. Social Networking
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Create post | createpostmodalscreen | create_team_post RPC | 🔍 |
| Team posts feed | teampostsfeedscreen | team_posts table | 🔍 |
| Like posts | teampostsfeedscreen | toggle_post_like RPC | 🔍 |
| Community feed | explore.tsx (CommunityFeedScreen) | team_posts (public) | 🔍 |
| Search | searchfiltersmodalscreen | search_teams, search_players, search_challenges | 🔍 |

### H. Messaging & Communication
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Conversation list | chatslistscreen | conversations + conversation_members | 🔍 |
| Match chat | matchchatscreen | messages (match conversation) | 🔍 |
| Team chat | chatslistscreen | messages (team conversation) | 🔍 |
| Send message | matchchatscreen | messages INSERT (RLS) | 🔍 |
| Realtime messages | matchchatscreen | Realtime: messages table | 🔍 |
| Read receipts | matchchatscreen | conversation_members.last_read_at | 🔍 |
| Unread counts | home.tsx, chatslistscreen | use-unread-counts hook | 🔍 |
| Delete message | matchchatscreen | delete_message RPC | 🔍 |
| Mute conversation | chatslistscreen | set_conversation_muted RPC | 🔍 |

### I. Notifications
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| In-app notifications | appnotificationscreen | notifications table | 🔍 |
| Push notifications | (background) | send-push-notification Edge Function | 🔍 |
| Device tokens | (app init) | register_device_token RPC | 🔍 |
| Notification prefs | appsettingsscreen | user_settings table | 🔍 |
| Deep linking | _layout.tsx | DeepLinkHandler | 🔍 |
| Unread badge | home.tsx, chatslistscreen | notifications.read_at | 🔍 |

### J. Premium & Monetization
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Referral invitations | send-invitation, appsettings | create_referral_invitation RPC | 🔍 |
| Referral verification | enter-invitation-code | verify_referral_code RPC | 🔍 |
| Reward processing | (trigger on phone_verified) | process_referral_reward trigger | 🔍 |
| Reward dashboard | appsettings | get_referral_dashboard RPC | 🔍 |
| Reward balance | appsettings | user_reward_balances table | 🔍 |
| Invitation delivery | send-invitation | send-referral-invitation Edge Function | 🔍 |

### K. Administration & Moderation
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Admin dashboard | admindashboardscreen | admin_list_* RPCs | 🔍 |
| Admin reports | adminreportsscreen | reports table | 🔍 |
| Content reporting | reportcontentscreen | report_content RPC | 🔍 |
| User blocking | blockedusersscreen, profiles | block_user, unblock_user RPCs | 🔍 |
| Platform admins | (service role only) | private.platform_admins table | 🔍 |
| Audit logging | (server-side) | private.audit_log table | 🔍 |

### L. Additional Features
| Feature | Screens | RPC/Backend | Status |
|---------|---------|-------------|--------|
| Ground discovery | groundlocationsscreen | search_teams (geo), grounds table | 🔍 |
| Ground booking | bookgroundscreen | spot_posts (for grounds?) | 🔍 |
| Tournament management | createtournament, managetournaments | leagues + league_teams | 🔍 |
| League standings | leaguestandingsscreen | leagues + matches | 🔍 |
| Brackets | bracketscreen | tournament bracket logic | 🔍 |
| Live scores | livescorescreen | matches realtime | 🔍 |
| Calendar | calendarscreen | matches + challenges | 🔍 |
| Map view | mapviewscreen | react-native-maps + nearby | 🔍 |
| Nearby discovery | home.tsx | findNearest* functions | 🔍 |
| Leaderboards | leaderboardscreen | player_stats + team_stats | 🔍 |
| Share team sheet | shareteamsheetscreen | match_players + team info | 🔍 |

---

## Database Object Inventory

### Public Tables (34)
1. sports
2. profiles
3. user_verified_phones
4. profile_areas
5. user_settings
6. player_sports
7. player_stats
8. grounds
9. teams
10. team_members
11. team_stats
12. team_join_requests
13. team_invites
14. leagues
15. league_teams
16. challenges
17. challenge_requests
18. matches
19. match_players
20. match_time_proposals
21. spot_posts
22. spot_requests
23. match_results
24. player_ratings
25. team_ratings
26. team_posts
27. team_post_likes
28. conversations
29. conversation_members
30. messages
31. notifications
32. device_tokens
33. blocks
34. reports
35. invitation_codes
36. referral_rewards
37. user_reward_balances

### Private Schema Tables
1. rate_events
2. audit_log
3. platform_admins
4. user_home

### Public RPC Functions (40+)
**Profile/Account:**
- set_home_location, get_my_home, delete_my_account

**Teams:**
- create_team, update_team, delete_team, transfer_captain, set_vice_captain, set_member_position, remove_member, leave_team
- request_to_join_team, cancel_join_request, decide_join_request
- create_team_invite, revoke_team_invite, accept_team_invite

**Challenges/Matches:**
- create_challenge, cancel_challenge, request_challenge, withdraw_challenge_request, decide_challenge_request
- set_match_lineup, cancel_match, leave_match, propose_match_time, respond_match_time
- submit_result, respond_result

**Spots:**
- create_spot_post, close_spot_post, request_spot, withdraw_spot_request, decide_spot_request

**Posts:**
- create_team_post, delete_team_post, toggle_post_like

**Chat:**
- delete_message, mark_conversation_read, set_conversation_muted

**Safety:**
- block_user, unblock_user, report_content

**Devices:**
- register_device_token, unregister_device_token

**Search:**
- search_challenges, search_teams, search_players (SECURITY INVOKER)

**Public Cards:**
- public_team_card, public_player_card (anon callable)

**Referral:**
- create_referral_invitation, verify_referral_code, verify_invitation_code, get_referral_dashboard

**Maintenance:**
- run_maintenance (service_role)

### Private Helper Functions (20+)
- require_user, is_active_user, is_verified_user
- is_blocked_between, team_role, is_team_member, is_team_admin, is_team_captain
- shares_team, shares_match, shares_conversation
- can_see_profile, can_view_team, in_match, is_match_admin, can_view_challenge
- challenge_team, spot_team, is_conv_member, can_post_in
- is_platform_admin
- rate_limit, cleanup_rate_events, audit
- notify, notify_team_admins
- clean_name, auth_user_name, handle_new_user, sync_verification
- record_verified_phone, release_deleted_user_phones
- anonymize_user, handle_deleted_user
- sync_match_conv, on_team_member_change
- before_message_insert, before_ground_insert, before_block_insert, before_report_insert
- touch_updated_at
- fail, is_clean_text, is_clean_opt, v_text, v_opt_text
- try_uuid, like_escape
- generate_referral_code, generate_numeric_code
- redeem_invitation_code_on_signup, process_referral_reward
- admin_team_in_match, has_overlap, team_member_count, drop_from_upcoming_lineups
- apply_result, late_penalty
- resolve_whatsapp_account

---

## Edge Functions (7)

| Function | Purpose | Auth |
|----------|---------|------|
| send-whatsapp-otp | Send 6-digit OTP via WhatsApp | Public (rate limited) |
| verify-whatsapp-otp | Verify OTP, provision account | Public (rate limited) |
| send-invitation-code | Deliver team invitation | User JWT required |
| send-referral-invitation | Create + deliver referral | User JWT required |
| send-push-notification | Push notification delivery | User JWT required |
| welcome-email | Send welcome email | User JWT required |
| delete-account | Delete user account | User JWT required |
| export-account-data | GDPR data export | User JWT required |

---

## Realtime Subscriptions (5 tables)
1. messages
2. notifications
3. matches
4. match_results
5. challenge_requests

---

## Storage Buckets (2)
1. **avatars** - User profile images (private, user folder)
2. **team-logos** - Team logos (private, captain only)

---

## Status Legend
- 🔍 **Discovered** - Feature exists in code, needs verification
- ✅ **Verified** - Full-stack tested and working
- ❌ **Broken** - Known issues
- ⏳ **In Progress** - Currently being audited
- 🚫 **Missing** - Not implemented

---

## Next Steps
1. Map each feature to verification test cases
2. Execute full-stack verification per Phase Two
3. Document issues in BUG_TRACKER.md
4. Prioritize fixes by severity