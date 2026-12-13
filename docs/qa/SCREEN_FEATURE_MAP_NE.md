# Nepal Sport League — Screen अनुसार Feature Map (नेपाली)

**मिति:** २०२६-१२-१२  
**स्रोत:** `src/app/**` (९४ route file), `src/components`, `src/lib`, `src/hooks`, `supabase/migrations`, `supabase/functions`  
**विधि:** static source analysis — हरेक route file बाट import, Supabase RPC/table, navigation target, UI control र user-facing copy निकालिएको; केही मुख्य screen पूरै पढिएको।  
**सीमा:** यो **runtime QA होइन**। कुनै screen hosted backend, वास्तविक account वा device मा चलाएर verify गरिएको छैन। "छ" भनेको code मा जडान छ भन्ने हो, "काम गर्छ" भन्ने होइन।  
**सम्बन्धित:** [`COMPLETE_PROJECT_AUDIT_NE.md`](./COMPLETE_PROJECT_AUDIT_NE.md) (समग्र audit), [`SCREEN_INVENTORY.md`](./SCREEN_INVENTORY.md) (route register), [`FEATURE_BY_FEATURE_RESULTS.md`](./FEATURE_BY_FEATURE_RESULTS.md) (QA स्थिति)

---

## १. App shell — सबै screen ले बाँड्ने संरचना

| भाग | विवरण |
|---|---|
| Tabs (५) | **Home** `(tabs)/home`, **Discover** `(tabs)/explore`, **Community** `(tabs)/post`, **Messages** `(tabs)/chats` (unread badge, ९९+ सम्म), **Profile** `(tabs)/profile` |
| Global layer | `GlobalErrorBoundary` → `ThemeProvider` → navigation theme → `AuthSessionProvider` → `LanguageProvider` → `ToastProvider` → `OfflineGate` → `RootNavigator`; app canvas `layout.appMaxWidth` भित्र केन्द्रित |
| Deep link | `DeepLinkHandler` ले `nepalsportleague://auth/callback`, recovery/signup/invite/email_change link र `code=`/`access_token=` URL लाई `/auth/callback` मा पठाउँछ |
| Session redirect | Sign-in भएपछि entry/auth route बाट home (signup verify भए onboarding `/sportsselectscreen`); sign-out पछि protected route बाट `/auth/login` |
| Guest route (session नचाहिने) | `index`, `splashscreen`, `onboardingscreen`, `auth/callback`, `auth/reset-password`, `auth/forgot-password`, `setnewpasswordscreen`, `verifyaccountscreen` |
| Guest-only route (signed-in भए हट्ने) | `auth/login`, `auth/signup`, `auth/verify-email`, `auth/verify-whatsapp`, `auth/enter-invitation-code` |
| Auth-required route | बाँकी सबै — `auth/send-invitation`, `(tabs)/*` र ७० root screen |
| थप client gate | Admin screen हरू `usePlatformAdmin` ले "Platform admins only" देखाउँछन्; team admin मात्रका action `hasTeamAdminRole`/role check ले; वास्तविक सुरक्षा भने RLS/RPC |

---

## २. Screen अनुसार feature

> **Login** स्तम्भ: `छैन` = session बिना खुल्छ, `Guest` = signed-out मात्र, `आवश्यक` = session चाहिन्छ (root Stack.Protected अनुसार)।  
> **डाटा** स्तम्भ: `rpc:` = Supabase RPC नाम, `tbl:` = सिधै table read/write।

### २.१ Entry र authentication (१४ screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `index.tsx` | — | छैन | केही UI छैन; `/splashscreen` मा redirect | — | ६ लाइनको redirect मात्र |
| `splashscreen.tsx` | SplashScreen | छैन | Brand splash; session जाँचेर onboarding / login / home मा पठाउँछ | `auth.getSession` | पहिलो पटक onboarding, फर्किएको guest लाई login |
| `onboardingscreen.tsx` | Onboarding | छैन | ३ slide (Build your own team / Challenge teams nearby / Rate players and teams), Skip, CTA | onboarding-state | पूरा भएपछि login; signed-in हुँदा home |
| `auth/login.tsx` | Login | Guest | Email + password sign-in, Google OAuth, forgot-password र signup link | `src/lib/auth` | Web smoke test मा render भएको |
| `auth/signup.tsx` | SignUp | Guest | नाम, email, password (१०+ char, upper/lower/number), confirm, वैकल्पिक referral code, Google | `auth`, `schemas` | Validation schema-driven |
| `auth/verify-email.tsx` | VerifyEmail | Guest | Email OTP verify + resend; signup/login मा फर्कने | `auth` | — |
| `auth/verify-whatsapp.tsx` | VerifyWhatsApp | Guest | फोन नम्बर + ६-अंक OTP (WhatsApp path) verify | `auth`, `phone`, `whatsapp-auth-client` | dev मा local OTP helper |
| `auth/enter-invitation-code.tsx` | EnterInvitationCode | Guest | Signup अघि referral/invitation code राख्ने वा "Continue anyway" | `auth` | — |
| `auth/forgot-password.tsx` | ForgotPassword | छैन | Email → code → नयाँ password (एउटै screen भित्र), resend code | `auth`, `schemas` | — |
| `auth/reset-password.tsx` | ResetPassword | छैन | कुनै UI छैन; `/setnewpasswordscreen` मा redirect | — | legacy link का लागि मात्र |
| `setnewpasswordscreen.tsx` | SetNewPassword | छैन | Recovery session बाट नयाँ password सेट; १०+ char, दुवै मिल्नुपर्ने; "Request a new link" | `auth.setSession/updateUser/signOut` | link एक पटक मात्र प्रयोग |
| `verifyaccountscreen.tsx` | VerifyAccount | छैन | Confirmation email resend; SMS वा WhatsApp verification रोज्ने; login मा फर्कने | `auth.resend` | — |
| `auth/callback.tsx` | AuthCallback | छैन | Deep link/code exchange, OTP verify, session set; flow अनुसार recovery → new password, signup → onboarding, अन्यथा home | `exchangeCodeForSession`, `verifyOtp`, `setSession`, `use-post-auth-redirect` | त्रुटिमा "Taking you back to sign in…" |
| `auth/send-invitation.tsx` | SendInvitation | आवश्यक | Referral program: dashboard (friends invited, verified, pending, total earned NPR), coupon code copy/share, फोन नम्बर राखेर WhatsApp invite, history र rewards tab | `rpc: get_referral_dashboard, create_referral_invitation`, `send-invitation-code` edge fn, `use-rate-limit` | १००२ लाइन; सबैभन्दा ठूलो auth screen |

### २.२ Onboarding र profile (१० screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `sportsselectscreen.tsx` | SportsSelect | आवश्यक | खेल छान्ने र save गर्ने; location step मा जाने | `rpc: list_sports, save_profile`, `tbl: profiles, player_sports` | onboarding step १/४ |
| `rolesselectscreen.tsx` | RolesSelect | आवश्यक | केही UI छैन; `/locationselectscreen` मा redirect | — | deprecated: global role column नै छैन; role प्रति-team |
| `locationselectscreen.tsx` | LocationSelect | आवश्यक | Province → District → Municipality → Ward छान्ने, "Save & continue" वा "Skip for now" | `tbl: profile_areas (upsert)`, `nepal-geo` | onboarding step ३/४ |
| `setupprofilescreen.tsx` | SetupProfile | आवश्यक | केही UI छैन; खेल छन्/छैनन् हेरेर PlayerProfile वा EditUserProfile मा पठाउँछ | `tbl: player_sports` | router मात्र |
| `edituserprofilescreen.tsx` | EditUserProfile | आवश्यक | नाम, bio (≤२८०), स्थान सम्पादन; avatar upload (photo-change lock सहित); community privileges जानकारी; discard guard | `rpc: save_profile`, `tbl: profiles, profile_areas, player_sports`, Cloudinary | ६१८ लाइन |
| `playerprofilescreen.tsx` | PlayerProfile | आवश्यक | प्रति खेल skill level र position (≤५ खेल), save, player profile deactivate | `rpc: save_profile`, `tbl: profiles, sports, player_sports` | "Deactivate Player Profile (Keep as Community User)" |
| `userprofilescreen.tsx` | UserProfile / UserProfileScreen | आवश्यक | Profile hub: नाम/avatar/bio/क्षेत्र, फोन verify (SMS/WhatsApp OTP modal), player record (matches, wins, reliability, rating), आफ्ना team र प्रति-team action (chat, roster, requests, invite, open spots, manage, stats), quick link (teams, grounds, players, tournaments), More menu (results, achievements, reviews, verification, account & privacy, admin console), share, settings | `tbl: profiles, player_stats, player_sports, profile_areas, team_members, user_verified_phones`, `whatsappFunctionUrl` | १००४ लाइन; app को सबैभन्दा ठूलो hub |
| `singleplayerprofilescreen.tsx` | SinglePlayerProfile | आवश्यक | अर्को खेलाडीको public profile: rating, matches, reliability, rating breakdown, teams, recent reviews; message; share; "Rate player from recent match" | `rpc: get_player_profile, start_direct_chat`, signed image | — |
| `achievementsscreen.tsx` | Achievements | आवश्यक | Achievement सूची (Debut, Winner, Winning ways, Fan favourite, Dependable, Leader, Squad player, MVP); All/Unlocked/Locked filter | `rpc: get_player_profile` | client-side गणना |
| `reviewsscreen.tsx` | Reviews | आवश्यक | आफूले पाएका review; All / Top rated / Constructive filter | `rpc: get_player_profile` | — |

### २.३ Tab screen (५) र community feed

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `(tabs)/home.tsx` | Home | आवश्यक | अभिवादन, global search bar, notification bell (unread), quick action (find players/teams/matches/tournaments/history/invite), "Your next matches", "Open tournaments", "Teams recruiting", Nearby (players/matches/tournaments/grounds), drawer menu (bracket, leaderboard, my matches, my teams, calendar, live scores, log out) | `rpc: list_my_matches, search_teams, list_leagues`, `tbl: profiles, notifications, team_stats`, `nearby` | ६० सेकेन्ड cache; sign-out मा cache reset |
| `(tabs)/explore.tsx` | Explore | आवश्यक | Discover: Nearby चार खण्ड, Create (team/match/tournament), directory link (player profile, players, teams, match, tournament, venue, open challenges, leaderboard, calendar) | `nearby` | — |
| `(tabs)/post.tsx` | CommunityFeed | आवश्यक | `CommunityFeedScreen` render गर्छे (तल हेर्नुहोस्) | — | ६ लाइनको wrapper |
| `(tabs)/chats.tsx` | ChatsList | आवश्यक | `chatslistscreen` re-export | — | २ लाइन |
| `(tabs)/profile.tsx` | UserProfile | आवश्यक | `userprofilescreen` re-export | — | २ लाइन |
| `components/community/CommunityFeedScreen.tsx` | — | आवश्यक | Community feed: post, open challenge, players-needed र team-recruitment card; like; "Ask to play"; "Apply to join team"; team admin ले post बनाउने; refresh; sign-in prompt | `rpc: toggle_post_like, apply_to_recruitment, create_team_post` आदि | ९५५ लाइन; post comment/follow छैन |

### २.४ Discovery र search (१० screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `searchfiltersmodalscreen.tsx` | SearchFilters | आवश्यक | Global search: players, teams, matches/challenges, venues खोज्ने र result खोल्ने | `tbl: profiles, teams, challenges, grounds` | modal presentation |
| `playersdirectoryscreen.tsx` | PlayersDirectory | आवश्यक | नाम/position ले खेलाडी खोज्ने, profile खोल्ने, chat सुरु गर्ने | `rpc: search_players, start_direct_chat`, paginated | — |
| `teamdirectoryscreen.tsx` | FindTeam / TeamDirectory | आवश्यक | Team खोज्ने; Type (All / Sports Clubs), Division (Men's/Women's), Sort (Recommended/Top rated) filter; nearby; pagination | `rpc: search_teams` | — |
| `findmatch.tsx` | FindMatch | आवश्यक | Open challenge browse (realtime), Sport र Date filter, map view र search filter मा जाने | `realtime-service` (`rpc: search_challenges`) | — |
| `openchallengesscreen.tsx` | OpenChallenges | आवश्यक | Open challenge सूची र pagination | `rpc: search_challenges` | — |
| `findtournscreen.tsx` | FindTournament | आवश्यक | Tournament/league खोज्ने; create tournament; league list | `rpc: list_leagues`, query cache | — |
| `findvenuescreen.tsx` | FindVenue | आवश्यक | Venue खोज्ने, verified badge, Book, region browse, map; admin भए "Manage grounds" | `tbl: grounds`, query cache | — |
| `leaderboardscreen.tsx` | Leaderboard | आवश्यक | Player र team leaderboard; sport filter; refresh; pagination | `rpc: player_leaderboard, team_leaderboard` | — |
| `mapviewscreen.tsx` | MapView | आवश्यक | Open challenge को map र list toggle | `use-live-map-challenges` | — |
| `teammanagementscreen.tsx` | TeamManagementScreen | आवश्यक | "Teams" browse (आफू सदस्य नभएका मात्र), sport filter, create team, messages | `rpc: search_teams`, `tbl: team_members` | `teamdirectoryscreen` सँग ओभरल्याप |

### २.५ Team र recruitment (१७ screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `myteamsscreen.tsx` | MyTeams | आवश्यक | आफ्ना team सूची, create team, team profile खोल्ने | `rpc: list_my_teams` | — |
| `createteamscreen.tsx` | CreateTeam | आवश्यक | Team बनाउने: नाम, खेल, presence type (Team/Squad वा Official Sports Club), division/gender, home area, founded year, website | `rpc: create_team, set_team_club_profile` | त्यसपछि invite/manage मा जाने |
| `manageteamdetailsscreen.tsx` | ManageTeamDetails | आवश्यक | Team विवरण सम्पादन (नाम, खेल, home area/ground, division, about, public toggle, official club, founded year, website), logo upload, squad growth link (invite, requests, recruitment), member remove, role बदल्ने, leave team, delete team | `rpc: get_team_profile, get_team_squad, update_team, set_team_club_profile, remove_member, set_member_role, leave_team, delete_team` | Danger zone सहित |
| `teamprofiledetailscreen.tsx` | TeamProfileDetail | आवश्यक | Team profile: logo, official club badge, gender pill, rating, played/won/reliable, about/home ground/website, looking-for chips, squad + member chat, latest post, team tools (history, join requests [admin], players needed, share sheet, ratings, matches), report, team chat वा admin लाई message, join request | `rpc: get_team_profile, get_team_squad, request_to_join_team, start_direct_chat`, `tbl: conversations` | — |
| `teamplayerscreen.tsx` | TeamPlayers | आवश्यक | Squad सूची र role; player profile खोल्ने | `rpc: get_team_squad` | — |
| `teammatchesscreen.tsx` | TeamMatches | आवश्यक | Team का match र W/D/L सारांश | `rpc: list_my_matches`, `tbl: matches` | — |
| `teamstatsscreen.tsx` | TeamStatistics | आवश्यक | Played/won/drawn/lost, win rate, average rating, ratings received, reliability, late cancellations | `tbl: team_stats, teams, team_members` | — |
| `teamdetailedratingscreen.tsx` | TeamDetailedRating | आवश्यक | Team rating सारांश र recent match review; "Rate a Played Match" | `tbl: teams, team_stats, team_ratings` | — |
| `teampostsfeedscreen.tsx` | TeamPostsFeed | आवश्यक | Team post feed; like; आफ्नो post delete; नयाँ post | `rpc: get_team_profile, toggle_post_like, delete_team_post` | comment छैन |
| `createpostmodalscreen.tsx` | CreatePostModal | आवश्यक | Team post बनाउने (Announcement / Match result / Looking for players) + image upload | `rpc: create_team_post`, Cloudinary, rate limit | modal |
| `teaminvitescreen.tsx` | TeamInvite | आवश्यक | Squad invite link र code (copy/share), active invite revoke, फोनबाट invite, bulk invite, invite code accept; फोन verify gate | `rpc: get_team_profile, list_team_invites, create_team_invite, revoke_team_invite, accept_team_invite, invite_by_phone` | ४०७ लाइन |
| `joinrequestsscreen.tsx` | JoinRequests | आवश्यक | Team join request र match spot request हेर्ने, accept/decline | `rpc: list_join_requests, list_spot_requests, decide_join_request, decide_spot_request` | — |
| `shareteamsheetscreen.tsx` | ShareTeamSheet | आवश्यक | Team profile link share (native share + copy link) | `tbl: teams, team_members`, `share-links` | — |
| `playersneededscreen.tsx` | PlayersNeeded | आवश्यक | Recruitment/open spot board; filter; "Ask to play"; apply; post spot; team profile खोल्ने | `rpc: apply_to_recruitment`, `tbl: team_recruitments`, realtime | — |
| `postopenspotsscreen.tsx` | PostOpenSpots | आवश्यक | Team recruitment वा match open spot post गर्ने (team, title, area, positions, min level, note, players needed, match) | `rpc: create_team_recruitment, list_my_teams, list_my_matches` | admin/coach मात्र |
| `asktoplayscreen.tsx` | AskToPlay | आवश्यक | Open spot मा apply: position र captain लाई message | `rpc: search_spots, request_spot` | — |
| `manageteamscreen.tsx` | ManageTeams | आवश्यक (admin) | Platform भरिका team हेर्ने, manage खोल्ने, delete | `rpc: delete_team`, `tbl: teams, team_members` | `usePlatformAdmin` |

### २.६ Match र challenge (१७ screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `creatematchscreen.tsx` | CreateMatch | आवश्यक | Match publish: home team, opponent (वैकल्पिक), sport, format, level, मिति/समय, venue, players needed, entry fee, notes | `rpc: create_challenge, search_grounds, get_my_home`, `tbl: team_members` | ५०१ लाइन |
| `newchallengescreen.tsx` | NewChallenge | आवश्यक | Open challenge post: sport, team, मिति/समय, ground (खोज्ने वा नयाँ थप्ने), players per side, skill, note | `rpc: search_grounds`, `tbl: team_members`, realtime | ५४८ लाइन |
| `challengedetailscreen.tsx` | ChallengeDetail | आवश्यक | Challenge विवरण; "Play this challenge" request; owner ले team request accept & schedule वा decline; chat | `rpc: request_challenge, decide_challenge_request`, `tbl: challenges, team_members, challenge_requests` | — |
| `managechallengesscreen.tsx` | ManageChallenges | आवश्यक (admin) | Challenge सूची, "Edit", "Delete" | `tbl: challenges (select/delete)` | **त्रुटि छ** — §३.१ हेर्नुहोस् |
| `mymatcheslistscreen.tsx` | MyMatches | आवश्यक | आफ्ना match (realtime), cancel match, नयाँ publish | `rpc: list_my_matches, cancel_match` | — |
| `matchdetailsscreen.tsx` | MatchDetails | आवश्यक | Match विवरण: score/status, venue/मिति/format, lineup, reschedule propose/accept/decline, submit result, rate players, set lineup, chat, league bracket | `rpc: list_my_matches, get_match_lineup, get_match_time_proposals, respond_match_time, propose_match_time`, `tbl: matches` | ७६२ लाइन |
| `matchhistoryscreen.tsx` | MatchHistory | आवश्यक | Match इतिहास: search (team/venue), filter, Victory/Defeat/Draw, cancelled | `rpc: list_my_matches`, `tbl: matches` | ६६७ लाइन |
| `matchresultsubmitscreen.tsx` | MatchResultSubmit | आवश्यक | Score submit (primary/secondary), "no result", dispute, confirm result; त्यसपछि opponent rating | `rpc: submit_result, respond_result`, `tbl: matches, teams, match_results, team_members` | — |
| `matchratingscreen.tsx` | MatchRating | आवश्यक | ७ दिनभित्र opponent team rate (punctuality, level, comment) वा skip | `rpc: list_my_matches, rate_team` | — |
| `rateindividualplayersscreen.tsx` | RateIndividualPlayers | आवश्यक | Opponent खेलाडी rate (skill, teamwork, punctuality, sportsmanship + comment) | `rpc: list_rating_tasks, rate_player`, `tbl: match_players, player_ratings` | partial submission handling |
| `lineupscreen.tsx` | Lineup | आवश्यक | Match lineup सेट (team admin मात्र), squad बाट छनोट, capacity जाँच | `rpc: get_team_squad, set_match_lineup`, `tbl: matches, match_players` | — |
| `matchchatscreen.tsx` | MatchChat | आवश्यक | Match/team/direct chat: realtime message, send, आफ्नो message delete, read mark | `rpc: mark_conversation_read, delete_message`, `tbl: messages (insert), conversations` | — |
| `livescorescreen.tsx` | LiveScores | आवश्यक | Live score सूची + realtime refresh | `rpc: list_live_matches` | — |
| `managematchscreen.tsx` | ManageMatches | आवश्यक | आफ्ना match व्यवस्थापन: live score update (primary/secondary + status text), in-play toggle, detail हेर्ने, cancel | `rpc: list_my_matches, cancel_match`, `tbl: matches` | — |
| `resultsscreen.tsx` | Results | आवश्यक | Result सूची (Won/Draw/Lost), awaiting result, submit result link | `rpc: list_my_matches` | `matchhistoryscreen` सँग ओभरल्याप |
| `fixturesscreen.tsx` | Fixtures | आवश्यक | Upcoming fixture सूची; publish match CTA | `rpc: list_my_matches` | — |
| `calendarscreen.tsx` | Calendar | आवश्यक | महिना calendar: match + आफ्नै event; event add/delete; day modal | `rpc: list_my_matches`, `tbl: calendar_events (insert/delete)` | ५६८ लाइन |

### २.७ League र tournament (७ screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `leaguescreen.tsx` | LeagueList | आवश्यक | League सूची, sport filter; bracket र standings मा जाने | `rpc: list_leagues` | — |
| `leaguestandingsscreen.tsx` | LeagueStandings | आवश्यक | Standings table (Team, Pts आदि); team खोल्ने | `rpc: league_standings`, `tbl: leagues, team_members` | — |
| `createtournamentscreen.tsx` | CreateTournament | आवश्यक | Tournament बनाउने: नाम, खेल, format, team संख्या, सुरु/अन्त्य मिति, registration close, venue, description | `rpc: create_tournament` | — |
| `tournamentdetailsscreen.tsx` | TournamentDetails | आवश्यक | Tournament विवरण: team सूची, join (team छान्ने), invite code (get/copy/share), team खोजेर invite, code बाट join, generate fixtures (admin), bracket/dashboard/league table | `rpc: list_leagues, join_league, join_league_by_code, get_or_create_league_invite_code, invite_team_to_league, generate_league_fixtures, search_teams, list_my_teams` | ४५४ लाइन |
| `tournamentdashboardscreen.tsx` | TournamentDashboard | आवश्यक | Tournament dashboard: team र status | `tbl: leagues, league_teams, teams` | — |
| `bracketscreen.tsx` | Bracket | आवश्यक | Bracket board: हरेक round मा winner छान्ने, champion card, share, clear picks | `rpc: get_bracket_picks, save_bracket_picks`, `tbl: league_teams, teams`, AsyncStorage fallback | **manual pick board** हो; वास्तविक नतिजाबाट चल्दैन |
| `managetournamentsscreen.tsx` | ManageTournaments | आवश्यक (admin) | Tournament सूची, create, view, generate fixtures, status बदल्ने | `rpc: generate_league_fixtures, admin_set_league_status`, `tbl: leagues` | — |

### २.८ Ground, venue र map (४ screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `groundlocationsscreen.tsx` | GroundLocations | आवश्यक | क्षेत्र अनुसार ground/venue सूची, verified badge, open challenge map link | `tbl: grounds` | — |
| `groundavailabilitiescreen.tsx` | GroundAvailability | आवश्यक | Ground को booked slot हेर्ने | `rpc: get_booked_slots`, `tbl: ground_bookings` | — |
| `bookgroundscreen.tsx` | BookGround | आवश्यक | मिति र time slot छानेर ground book; availability जाँच; calendar link | `rpc: get_booked_slots, book_ground`, `tbl: grounds, ground_bookings`, rate limit | payment/settlement छैन |
| `managegroundsscreen.tsx` | ManageGrounds | आवश्यक (admin) | Ground खोज्ने र verify गर्ने | `rpc: admin_verify_ground`, `tbl: grounds` | — |

### २.९ Social, chat र notification (४ screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `chatslistscreen.tsx` | ChatsList / ChatsListScreen | आवश्यक | Conversation inbox (realtime), मानिस खोजेर chat सुरु, Teams filter, team chat खोल्ने | `rpc: list_my_chats, search_teams, start_direct_chat`, `tbl: profiles, conversations` | paginated |
| `appnotificationscreen.tsx` | AppNotifications | आवश्यक | Notification सूची (paginated + realtime), एउटा पढेको mark, "Mark all read", target मा jump | `rpc: mark_all_notifications_read`, `tbl: notifications (update read_at)` | — |
| `blockedusersscreen.tsx` | BlockedUsers | आवश्यक | Block गरिएका user सूची र unblock | `rpc: list_my_blocks, unblock_user` | **block गर्ने UI छैन** (§३.१) |
| `reportcontentscreen.tsx` | ReportContent | आवश्यक | Content report: कारण छान्ने + विवरण | `rpc: report_content` | — |

### २.१० Account र settings (३ screen)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `appsettingsscreen.tsx` | AppSettings | आवश्यक | Theme selector; notification toggle (push, match reminders, team requests, chat); भाषा (English/नेपाली); privacy (public profile, show area, appear in players list); account modal (email बदल्ने, फोन बदल्ने + OTP, password बदल्ने + reauth); **export personal data** (JSON download); **delete account** (email OTP → `delete-account`); log out; version | `tbl: user_settings, profiles, profile_areas (update)`, `rpc: export_my_account_data`, edge: `delete-account`, `export-account-data` | ७०३ लाइन; settings text नेपाली/अंग्रेजी दुवैमा |
| `smsverifyscreen.tsx` | SmsVerify | आवश्यक | फोन नम्बर राखेर SMS code पठाउने | `auth.updateUser({ phone })` | — |
| `verificationcodescreen.tsx` | VerificationCode | आवश्यक | ६-अंक SMS code verify र resend | `auth.verifyOtp` | — |

### २.११ Admin र moderation (७ screen; ४ माथिका खण्डमा दोहोरिएका)

| Screen | Nav नाम | Login | प्रयोगकर्ताले के गर्छ | डाटा | नोट |
|---|---|---|---|---|---|
| `admindashboardscreen.tsx` | AdminDashboard | आवश्यक (admin) | Platform तथ्याङ्क (athletes, teams, matches, tournaments, venues) र management link | `tbl: profiles, teams, matches, leagues, grounds` (count) | — |
| `adminreportsscreen.tsx` | AdminReports | आवश्यक (admin) | Moderation queue: report हेर्ने, Mark Reviewing, Resolve & Close (note सहित), rating hide, post delete, user suspend | `rpc: admin_list_reports, admin_resolve_report, admin_hide_rating, admin_delete_post, admin_set_user_status` | ५४३ लाइन |
| `manageplayerscreen.tsx` | ManagePlayers | आवश्यक (admin) | Player सूची र status बदल्ने | `rpc: admin_set_user_status`, `tbl: profiles` | — |
| `manageteamscreen.tsx` | ManageTeams | आवश्यक (admin) | माथि §२.५ | — | — |
| `managechallengesscreen.tsx` | ManageChallenges | आवश्यक (admin) | माथि §२.६ | — | त्रुटि छ |
| `managegroundsscreen.tsx` | ManageGrounds | आवश्यक (admin) | माथि §२.८ | — | — |
| `managetournamentsscreen.tsx` | ManageTournaments | आवश्यक (admin) | माथि §२.७ | — | — |

**गणना:** ९४ route file — Entry/auth १४ + Onboarding/profile १० + Tab ५ + Discovery १० + Team/recruitment १७ + Match/challenge १७ + Competition ७ + Ground ४ + Social ४ + Account ३ + Admin-only ३ = **९४** (admin section का ४ screen — `manageteamscreen`, `managechallengesscreen`, `managegroundsscreen`, `managetournamentsscreen` — माथिकै खण्डमा गनिएका छन्; `CommunityFeedScreen` component छुट्टै हो)।

---

## ३. Static analysis बाट पुष्टि भएका कमी/त्रुटि

### ३.१ ठोस त्रुटि (code + migration दुवै हेरेर पुष्टि)

1. **`managechallengesscreen.tsx` — admin screen भित्र तीनवटा समस्या**
   - `challenges` table मा `title` column **छैन** (migration मा `ground_name`, `notes`, `format`, `skill` आदि मात्र)। Screen ले `select('*')` गरेर `c.title` देखाउँछ → कार्डको शीर्षक खाली देखिन्छ।
   - `created_by` (UUID) सिधै "By: …" मा देखाइन्छ — नाम जोडिएको छैन।
   - "Delete" ले सिधै `challenges` मा delete गर्छ, तर migration मा `challenges` मा **select मात्र grant/policy** छ (कुनै delete policy छैन)। Delete सधैँ असफल हुन्छ, तर code ले error जाँच्दैन र UI बाट पङ्क्ति हटाइदिन्छ → **admin लाई delete भयो भन्ने झुटो संकेत**।
   - "Edit" बटनले सम्पादन होइन, `challengedetailscreen` (read/request screen) खोल्छ।
2. **Block गर्ने कुनै UI छैन।** `blockUserRpc` (`src/lib/rpc.ts`) र `block_user` RPC छन्, तर कुनै screen ले बोलाउँदैन; `blockedusersscreen` मा unblock मात्र छ। प्रयोगकर्ताले कसैलाई block गर्न सक्दैन।
3. **Push dispatch जडान छैन।** `sendPushNotificationAsync` (`src/lib/push-notifications.ts`) कुनै screen/hook बाट बोलाइँदैन; token दर्ता (sign-in) र unregister (sign-out) मात्र जडान छ। Notification event बाट push पठाउने chain छैन।
4. **दुई Edge Function बिना caller का छन्:** `welcome-email` र `send-referral-invitation` — app मा कतै बोलाइएको छैन। (`send-invitation-code`, `delete-account`, `export-account-data`, `send-whatsapp-otp`, `verify-whatsapp-otp` जडान छन्।)
5. **Bracket वास्तविक नतिजामा आधारित छैन।** `bracketscreen` मा प्रयोगकर्ताले आफैँ winner छान्छ र picks सर्भर/लोकलमा बच्छ; tournament result सँग जोडिएको छैन।
6. **Onboarding "role" step मृत छ।** `rolesselectscreen` सिधै location step मा redirect गर्छ (code मा कारण लेखिएको छ: global role column छैन; role प्रति-team)।
7. **`auth/reset-password` र `setupprofilescreen` UI बिनाका route हुन्** (redirect/router मात्र) — deep link र flow का लागि राखिएका।

### ३.२ ओभरल्याप/दोहोरो बाटो

| जोडी | समस्या |
|---|---|
| `teamdirectoryscreen` ↔ `teammanagementscreen` | दुवै "Teams" browse; `teammanagementscreen` ले आफू सदस्य भएका team हटाउँछ र search/filter कमजोर छ |
| `matchhistoryscreen` ↔ `resultsscreen` ↔ `fixturesscreen` ↔ `mymatcheslistscreen` | सबै `list_my_matches` का फरक दृश्य; कुन कुनमा के फरक छ प्रयोगकर्तालाई स्पष्ट छैन |
| `reviewsscreen` ↔ `singleplayerprofilescreen` (recent reviews) | उही डाटा दुई ठाउँमा |
| `teamprofiledetailscreen` (share) ↔ `shareteamsheetscreen` | दुवै team link share |
| `findtournscreen` ↔ `leaguescreen` | दुवै `list_leagues` सूची |

### ३.३ अनुपस्थित feature (कुनै screen मा भेटिएन)

- **Follow/unfollow** — कुनै UI, RPC वा table reference छैन।
- **Post comment/reply** — team post मा like र delete मात्र; comment प्रणाली छैन (rating comment मात्र छन्)।
- **Rewarded ads** — कुनै SDK वा handler छैन।
- **Payment/purchase/premium** — entitlement/premium migration सतह छ, तर कुनै purchase, restore, billing UI छैन।
- **Ground booking payment/settlement** — booking मात्र; भुक्तानी र owner payout छैन।
- **Server-side referral delivery** — app ले `send-invitation-code` बोलाउँछ, तर `send-referral-invitation` प्रयोग हुँदैन; WhatsApp share प्रयोगकर्ताले नै पठाउनुपर्छ।
- **Legal documents** — Privacy Policy, Terms, support contact कुनै screen/doc मा भेटिएन।

### ३.४ Runtime मा अझै verify गर्न बाँकी

- माथिका सबै "छ" भनिएका feature वास्तविक hosted Supabase सँग चल्छन् कि चल्दैनन् — परीक्षण गरिएको छैन।
- ९४ मध्ये २ route (onboarding, login) मात्र web smoke test भएको; बाँकी ९२ screen को load/empty/error/keyboard/scroll जाँच बाँकी।
- Admin role कुन account मा छ, र RLS ले admin action रोक्छ कि रोक्दैन — hosted मा अज्ञात।
- Push, email, WhatsApp provider delivery — अज्ञात।

---

## ४. Audit का ७९ feature कुन screen मा बस्छन् (संक्षेप)

| क्षेत्र | मुख्य screen |
|---|---|
| Auth (FT-001…015) | `auth/login`, `auth/signup`, `auth/verify-email`, `auth/verify-whatsapp`, `auth/forgot-password`, `setnewpasswordscreen`, `verifyaccountscreen`, `auth/callback`, `auth/enter-invitation-code`, `auth/send-invitation` |
| Onboarding/profile (FT-016…022) | `onboardingscreen`, `sportsselectscreen`, `locationselectscreen`, `setupprofilescreen`, `edituserprofilescreen`, `playerprofilescreen`, `userprofilescreen` |
| Discovery (FT-023…028) | `(tabs)/home`, `(tabs)/explore`, `searchfiltersmodalscreen`, `playersdirectoryscreen`, `singleplayerprofilescreen` |
| Team (FT-029…038) | `createteamscreen`, `manageteamdetailsscreen`, `joinrequestsscreen`, `teaminvitescreen`, `teamplayerscreen`, `teamprofiledetailscreen`, `teampostsfeedscreen`, `teamstatsscreen`, `teamdetailedratingscreen`, `shareteamsheetscreen` |
| Match/challenge (FT-039…049) | `findmatch`, `openchallengesscreen`, `newchallengescreen`, `creatematchscreen`, `challengedetailscreen`, `matchdetailsscreen`, `matchhistoryscreen`, `lineupscreen`, `matchchatscreen`, `matchresultsubmitscreen`, `matchratingscreen`, `rateindividualplayersscreen` |
| Competition (FT-050…056) | `leaguescreen`, `findtournscreen`, `createtournamentscreen`, `tournamentdetailsscreen`, `tournamentdashboardscreen`, `leaguestandingsscreen`, `bracketscreen`, `calendarscreen`, `fixturesscreen` |
| Ground (FT-057…060) | `findvenuescreen`, `groundlocationsscreen`, `mapviewscreen`, `groundavailabilitiescreen`, `bookgroundscreen` |
| Social (FT-061…068) | `(tabs)/post` + `CommunityFeedScreen`, `createpostmodalscreen`, `playersneededscreen`, `postopenspotsscreen`, `asktoplayscreen`, `chatslistscreen`, `matchchatscreen`, `appnotificationscreen`, `blockedusersscreen`, `reportcontentscreen` — **FT-064 follow र FT-068 comment कुनै screen मा छैनन्** |
| Account/monetization (FT-069…076) | `appsettingsscreen`, `achievementsscreen`, `reviewsscreen`, `auth/send-invitation` — **FT-070 premium purchase र FT-071 rewarded ads कुनै screen मा छैनन्** |
| Admin (FT-077…078) | `admindashboardscreen`, `adminreportsscreen` |
| Media (FT-079) | `edituserprofilescreen`, `manageteamdetailsscreen`, `createpostmodalscreen` (Cloudinary upload) |

---

## ५. Project अगाडि बढाउने सुझाव (यो map बाट)

**पहिलो (सानो, तुरुन्त ठीक हुने):**
1. `managechallengesscreen` ठीक गर्ने — `title` हटाएर `ground_name`/`team name` देखाउने, delete लाई admin RPC (वा हटाउने) बनाउने, error जाँच्ने।
2. Block action जोड्ने — `singleplayerprofilescreen`/`teamprofiledetailscreen`/`chatslistscreen` बाट `blockUserRpc` बोलाउने।
3. `teammanagementscreen` र `teamdirectoryscreen` मध्ये एउटा बाटो रोज्ने (वा एउटालाई अर्कोमा redirect)।
4. `welcome-email` र `send-referral-invitation` प्रयोग गर्ने कि हटाउने — निर्णय गर्ने।
5. Bracket लाई "prediction" को रूपमा स्पष्ट लेबल गर्ने वा वास्तविक result सँग जोड्ने।

**दोस्रो (मध्यम):**
6. Push dispatch chain: notification event → server dispatch → ticket/receipt handling।
7. ९२ screen को runtime QA matrix (load, empty, error, offline, keyboard, ३२०–३७५px, dark/light, नेपाली copy)।
8. Home/Explore/Community/recruitment मा server pagination + virtualized list।
9. Follow/comment वा premium/payment — scope निर्णय।

**तेस्रो (release अघि):**
10. Staging Supabase मा migration + RLS matrix परीक्षण, provider credentials, legal documents, dependency advisories — विस्तृत क्रम [`COMPLETE_PROJECT_AUDIT_NE.md`](./COMPLETE_PROJECT_AUDIT_NE.md) §११ मा।
