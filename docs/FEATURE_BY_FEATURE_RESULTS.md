# NSL Feature-by-Feature Results

- Feature targets: 97
- Fully tested: 0 | Partially tested: 7 | Blocked: 0 | Not executed: 90
- Source: "Feature Mapping by Category" in `FEATURE_INVENTORY.md` (sports-config table C excluded — not a per-feature test target). Statuses reflect documented mock/unit evidence only; no hosted Supabase, Edge, provider, or UI runtime was exercised.

| Feature ID | Feature | Category | Status | Reason |
|---|---|---|---|---|
| FT-001 | Email registration | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-002 | Email login | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-003 | Google OAuth | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-004 | WhatsApp OTP | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-005 | Phone OTP | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-006 | Password reset | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-007 | Account deletion | A. Authentication & Account Management | PARTIALLY TESTED | Mock/unit coverage only; hosted + UI flow not verified |
| FT-008 | Session persistence | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-009 | Invitation codes | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-010 | Profile completion | A. Authentication & Account Management | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-011 | Profile view | B. User Profiles | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-012 | Profile edit | B. User Profiles | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-013 | Avatar upload | B. User Profiles | PARTIALLY TESTED | Mock/unit coverage only; hosted + UI flow not verified |
| FT-014 | Sports preferences | B. User Profiles | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-015 | Player stats | B. User Profiles | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-016 | Achievements | B. User Profiles | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-017 | Verification status | B. User Profiles | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-018 | Privacy settings | B. User Profiles | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-019 | Blocked users | B. User Profiles | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-020 | Create team | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-021 | Edit team | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-022 | Delete team | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-023 | Team profile | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-024 | Team directory | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-025 | Join requests | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-026 | Invitations | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-027 | Member management | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-028 | Role management | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-029 | Leave team | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-030 | Team stats | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-031 | Team posts | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-032 | Team chat | D. Teams & Organizations | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-033 | Player directory | E. Players | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-034 | Player profile | E. Players | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-035 | Player skills | E. Players | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-036 | Player ratings | E. Players | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-037 | Players needed | E. Players | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-038 | Post open spots | E. Players | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-039 | Spot requests | E. Players | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-040 | Create challenge | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-041 | Browse challenges | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-042 | Challenge detail | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-043 | Request challenge | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-044 | Decide request | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-045 | Cancel challenge | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-046 | Match creation | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-047 | Match lineup | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-048 | Time proposals | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-049 | Cancel match | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-050 | Leave match | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-051 | Submit result | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-052 | Confirm result | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-053 | Player ratings (match) | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-054 | Team ratings | F. Challenges & Competitions | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-055 | Create post | G. Social Networking | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-056 | Team posts feed | G. Social Networking | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-057 | Like posts | G. Social Networking | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-058 | Community feed | G. Social Networking | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-059 | Search | G. Social Networking | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-060 | Conversation list | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-061 | Match chat | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-062 | Team chat | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-063 | Send message | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-064 | Realtime messages | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-065 | Read receipts | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-066 | Unread counts | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-067 | Delete message | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-068 | Mute conversation | H. Messaging & Communication | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-069 | In-app notifications | I. Notifications | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-070 | Push notifications | I. Notifications | PARTIALLY TESTED | Mock/unit coverage only; hosted + UI flow not verified |
| FT-071 | Device tokens | I. Notifications | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-072 | Notification prefs | I. Notifications | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-073 | Deep linking | I. Notifications | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-074 | Unread badge | I. Notifications | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-075 | Referral invitations | J. Premium & Monetization | PARTIALLY TESTED | Mock/unit coverage only; hosted + UI flow not verified |
| FT-076 | Referral verification | J. Premium & Monetization | PARTIALLY TESTED | Mock/unit coverage only; hosted + UI flow not verified |
| FT-077 | Reward processing | J. Premium & Monetization | PARTIALLY TESTED | Mock/unit coverage only; hosted + UI flow not verified |
| FT-078 | Reward dashboard | J. Premium & Monetization | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-079 | Reward balance | J. Premium & Monetization | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-080 | Invitation delivery | J. Premium & Monetization | PARTIALLY TESTED | Mock/unit coverage only; hosted + UI flow not verified |
| FT-081 | Admin dashboard | K. Administration & Moderation | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-082 | Admin reports | K. Administration & Moderation | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-083 | Content reporting | K. Administration & Moderation | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-084 | User blocking | K. Administration & Moderation | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-085 | Platform admins | K. Administration & Moderation | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-086 | Audit logging | K. Administration & Moderation | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-087 | Ground discovery | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-088 | Ground booking | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-089 | Tournament management | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-090 | League standings | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-091 | Brackets | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-092 | Live scores | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-093 | Calendar | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-094 | Map view | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-095 | Nearby discovery | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-096 | Leaderboards | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
| FT-097 | Share team sheet | L. Additional Features | NOT EXECUTED | Not reached; runtime feature walk pending |
