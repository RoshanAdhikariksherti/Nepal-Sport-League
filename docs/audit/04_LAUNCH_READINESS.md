# Phase 4 — Launch-Readiness GO / NO-GO (promoted features)

Rule: a promoted feature is **GO** only if DONE **and** runtime-verified. Since there was **no device run this cycle**, everything runtime-dependent is capped. Verdicts below combine code-completeness + the known blockers (payment gateway, provider creds, deploy confirmation).

| Feature | Code | GO / NO-GO | Reason |
|---|---|---|---|
| Sign up — email | ✅ | **GO** (pending 1 device pass) | fully wired, gates green |
| Sign up — WhatsApp OTP | 🟡 | **NO-GO** | needs live provider creds + fn deploy + device OTP round-trip |
| Sign up — Google | 🟡 | **NO-GO** | needs Supabase Google provider config + token-exchange proof |
| Verified / safe players | 🟡 | **NO-GO** | verification paths device-untested |
| Block / report | 🟡 | NO-GO (soft) | code DONE, live-untested |
| Invite & earn rewards | 🟡 | **NO-GO** | invite→signup→reward device-unverified; fn deploy unconfirmed |
| Choose sport & role | ✅ | **GO** | sportsselect/rolesselect wired |
| Set home location | ✅ | **GO** | locationselect + complete_onboarding |
| Player stats & match history | ✅ | **GO** (pending device) | real queries |
| Achievements / badges | 🟡 | NO-GO (soft) | badge eval untested live |
| Premium & points | 🟡 | **NO-GO** | points-only, no cash capture |
| Captain tools | ✅ | **GO** (pending device) | transfer/member RPCs wired |
| Join requests | ✅ | **GO** | decide_join_request |
| Team feed | ✅ | **GO** | create_team_post/like/comment |
| Community clubs | 🟡 | NO-GO (soft) | read-back unverified |
| Share team sheet | ✅ | **GO** (pending device) | — |
| Players needed / open spots / ask to play | ✅ | **GO** (pending device) | request_spot/recruitment wired |
| Hire a player | 🟡 | NO-GO (soft) | negotiation flow live-untested |
| Open & directed challenges | 🟡 | NO-GO (soft) | accept→match untested live |
| Propose match time | ✅ | **GO** (pending device) | propose/respond_match_time |
| Set lineup | ✅ | **GO** (pending device) | set_match_lineup |
| Match & team chat | 🟡 | NO-GO | **conversation_members not in realtime publication** → live unread broken |
| Live score | 🟡 | NO-GO (soft) | realtime push end-to-end untested |
| Submit & confirm result | ✅ | **GO** (pending device) | submit_result/respond_result |
| Rate players & teams | ✅ | **GO** (pending device) | rate_player/rate_team |
| Create tournament | ✅ | **GO** (pending device) | create_tournament |
| Fixtures / standings / bracket | 🟡 | NO-GO (soft) | knockout auto-advance trigger unproven live |
| Ground availability | ✅ | **GO** (pending device) | get_ground_available_slots |
| Book ground | 🟡 | **NO-GO** | paid booking UI mislabels pending/unpaid as "Confirmed"; no cash gateway |
| Ground owner portal | 🟡 | NO-GO (soft) | owner decision live-untested |
| Map view | 🟠 | **NO-GO** | needs Google Maps SDK key + dev build; never rendered |
| Search filters | ✅ | **GO** | search RPCs wired |
| Notifications | 🟡 | **NO-GO** | push needs dev build + creds; fn deploy unconfirmed |
| Nearby players/teams/matches | ✅ | **GO** (pending device) | findNearest* |
| Follow player/team | ✅ | **GO** (pending device) | follow_* |
| Calendar | 🟡 | NO-GO (soft) | raw table writes, booking-derived only |

**GO = 15, NO-GO = 21.** No promoted feature is fully launch-verified because zero runtime evidence exists. The hard NO-GOs (payment, push, OAuth, map, live-chat realtime) are genuine gaps, not just missing screenshots.
