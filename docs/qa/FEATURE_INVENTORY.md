# NSL Feature Inventory (Deep QA)

- Tracked feature targets: 79, including requested capabilities whose implementation is unresolved.
- Domains: 10. Static mapping only; do not treat as behavior confirmation.

| Feature ID | Domain | Target | Runtime status |
|---|---|---|---|
| FT-001 | Authentication | Email signup | NOT EXECUTED | Runtime journey not reached |
| FT-002 | Authentication | Email login | NOT EXECUTED | Runtime journey not reached |
| FT-003 | Authentication | Logout | NOT EXECUTED | Runtime journey not reached |
| FT-004 | Authentication | Session persistence and restoration | NOT EXECUTED | Runtime journey not reached |
| FT-005 | Authentication | Auth callback and deep link | NOT EXECUTED | Runtime journey not reached |
| FT-006 | Authentication | Email verification and resend | NOT EXECUTED | Runtime journey not reached |
| FT-007 | Authentication | Password recovery request | NOT EXECUTED | Runtime journey not reached |
| FT-008 | Authentication | Password reset | NOT EXECUTED | Runtime journey not reached |
| FT-009 | Authentication | Google OAuth sign-in (static entry not located) | NOT EXECUTED | Runtime journey not reached |
| FT-010 | Authentication | WhatsApp phone validation | NOT EXECUTED | Runtime journey not reached |
| FT-011 | Authentication | WhatsApp OTP request | NOT EXECUTED | Runtime journey not reached |
| FT-012 | Authentication | WhatsApp OTP verification | NOT EXECUTED | Runtime journey not reached |
| FT-013 | Authentication | OTP reuse, expiry, and request limits | NOT EXECUTED | Runtime journey not reached |
| FT-014 | Authentication | Invitation/referral code redemption | NOT EXECUTED | Runtime journey not reached |
| FT-015 | Authentication | Invitation delivery | PARTIALLY TESTED | Legacy auth helper now uses the authorized invitation-creation RPC; Auth-helper no-direct-write/RPC mapping tests and Edge Function handlers have local automated coverage. No app UI caller or hosted delivery flow was exercised |
| FT-016 | Onboarding/account | Onboarding sequence | NOT EXECUTED | Runtime journey not reached |
| FT-017 | Onboarding/account | Profile setup | NOT EXECUTED | Runtime journey not reached |
| FT-018 | Onboarding/account | Sports selection | NOT EXECUTED | Runtime journey not reached |
| FT-019 | Onboarding/account | Role selection | NOT EXECUTED | Runtime journey not reached |
| FT-020 | Onboarding/account | Profile view | NOT EXECUTED | Runtime journey not reached |
| FT-021 | Onboarding/account | Profile editing | NOT EXECUTED | Runtime journey not reached |
| FT-022 | Onboarding/account | Picture change and lock | NOT EXECUTED | Runtime journey not reached |
| FT-023 | Sports discovery | Sports categories | NOT EXECUTED | Runtime journey not reached |
| FT-024 | Sports discovery | Home feed/highlights | NOT EXECUTED | Runtime journey not reached |
| FT-025 | Sports discovery | Explore/search | NOT EXECUTED | Runtime journey not reached |
| FT-026 | Sports discovery | Search filters | NOT EXECUTED | Runtime journey not reached |
| FT-027 | Sports discovery | Player directory | NOT EXECUTED | Runtime journey not reached |
| FT-028 | Sports discovery | Player profiles/statistics | NOT EXECUTED | Runtime journey not reached |
| FT-029 | Teams/players | Team creation | NOT EXECUTED | Runtime journey not reached |
| FT-030 | Teams/players | Team editing/management | NOT EXECUTED | Runtime journey not reached |
| FT-031 | Teams/players | Join request/decision | NOT EXECUTED | Runtime journey not reached |
| FT-032 | Teams/players | Team invitations | NOT EXECUTED | Runtime journey not reached |
| FT-033 | Teams/players | Member/roster management | NOT EXECUTED | Runtime journey not reached |
| FT-034 | Teams/players | Team profiles | NOT EXECUTED | Runtime journey not reached |
| FT-035 | Teams/players | Team posts | NOT EXECUTED | Runtime journey not reached |
| FT-036 | Teams/players | Team stats | NOT EXECUTED | Runtime journey not reached |
| FT-037 | Teams/players | Team ratings/reviews | NOT EXECUTED | Runtime journey not reached |
| FT-038 | Teams/players | Team sheet sharing | NOT EXECUTED | Runtime journey not reached |
| FT-039 | Matches/challenges | Challenge discovery | NOT EXECUTED | Runtime journey not reached |
| FT-040 | Matches/challenges | Challenge creation | NOT EXECUTED | Runtime journey not reached |
| FT-041 | Matches/challenges | Challenge request/accept/decline | NOT EXECUTED | Runtime journey not reached |
| FT-042 | Matches/challenges | Match creation | NOT EXECUTED | Runtime journey not reached |
| FT-043 | Matches/challenges | Match discovery | NOT EXECUTED | Runtime journey not reached |
| FT-044 | Matches/challenges | My matches/history | NOT EXECUTED | Runtime journey not reached |
| FT-045 | Matches/challenges | Match details | NOT EXECUTED | Runtime journey not reached |
| FT-046 | Matches/challenges | Lineups | NOT EXECUTED | Runtime journey not reached |
| FT-047 | Matches/challenges | Match chat | NOT EXECUTED | Runtime journey not reached |
| FT-048 | Matches/challenges | Result submission/confirmation | NOT EXECUTED | Runtime journey not reached |
| FT-049 | Matches/challenges | Player ratings | NOT EXECUTED | Runtime journey not reached |
| FT-050 | Competitions | League discovery | NOT EXECUTED | Runtime journey not reached |
| FT-051 | Competitions | Tournament discovery/creation | NOT EXECUTED | Runtime journey not reached |
| FT-052 | Competitions | Tournament details/dashboard | NOT EXECUTED | Runtime journey not reached |
| FT-053 | Competitions | Tournament management | NOT EXECUTED | Runtime journey not reached |
| FT-054 | Competitions | Standings/leaderboards | NOT EXECUTED | Runtime journey not reached |
| FT-055 | Competitions | Brackets | NOT EXECUTED | Runtime journey not reached |
| FT-056 | Competitions | Fixtures/calendar | NOT EXECUTED | Runtime journey not reached |
| FT-057 | Grounds/location | Venue discovery | NOT EXECUTED | Runtime journey not reached |
| FT-058 | Grounds/location | Map/location selection | NOT EXECUTED | Runtime journey not reached |
| FT-059 | Grounds/location | Availability | NOT EXECUTED | Runtime journey not reached |
| FT-060 | Grounds/location | Ground booking | NOT EXECUTED | Runtime journey not reached |
| FT-061 | Social/messaging | Community feed | NOT EXECUTED | Runtime journey not reached |
| FT-062 | Social/messaging | Post creation | NOT EXECUTED | Runtime journey not reached |
| FT-063 | Social/messaging | Open spots/player requests | NOT EXECUTED | Runtime journey not reached |
| FT-064 | Social/messaging | Follow/unfollow (implementation not located) | NOT EXECUTED | Runtime journey not reached |
| FT-065 | Social/messaging | Chat inbox/direct chat | NOT EXECUTED | Runtime journey not reached |
| FT-066 | Social/messaging | Notifications/preferences | PARTIALLY TESTED | Push sender authorization and provider outcome are mock-tested; preferences and UI not exercised |
| FT-067 | Social/messaging | Block/report/moderation | NOT EXECUTED | Runtime journey not reached |
| FT-068 | Social/messaging | Comments/replies (surface not confirmed) | NOT EXECUTED | Runtime journey not reached |
| FT-069 | Account/monetization | Settings/theme selection | PARTIALLY TESTED | Active language-to-friendly-error synchronization has a unit regression; settings persistence and theme selection not runtime tested. Seven domain translation dictionaries are empty, and general screen localization remains incomplete |
| FT-070 | Account/monetization | Premium entitlement (purchase UI not confirmed) | NOT EXECUTED | Runtime journey not reached |
| FT-071 | Account/monetization | Rewarded ads (SDK/handler not located) | NOT EXECUTED | Runtime journey not reached |
| FT-072 | Account/monetization | Referral code/invitation share | PARTIALLY TESTED | `create_referral_invitation` and both delivery Edge Functions have local mock coverage for auth, validation, durable quota, concurrency, and delivery outcomes; SQL reward lifecycle is separately tested. UI and hosted delivery were not run |
| FT-073 | Account/monetization | NPR 5 referral reward/idempotency | PARTIALLY TESTED | Scratch PostgreSQL checks cover signup redemption, phone-verification eligibility, exact NPR 5 credit, and repeated-update idempotency; UI/hosted service not exercised |
| FT-074 | Account/monetization | Achievements | NOT EXECUTED | Runtime journey not reached |
| FT-075 | Account/monetization | Account data export | PARTIALLY TESTED | Export Edge Function authentication, complete payload, unsupported method, and RPC failure are mock-tested; UI and hosted execution not run |
| FT-076 | Account/monetization | Account deletion/anonymization | NOT EXECUTED | Runtime journey not reached |
| FT-077 | Administration | Admin dashboard | NOT EXECUTED | Runtime journey not reached |
| FT-078 | Administration | Moderation reports/resolution | NOT EXECUTED | Runtime journey not reached |
| FT-079 | Media/storage | Cloudinary uploads and public image delivery (avatars, team logos, posts) | PARTIALLY TESTED | Role policy and upload-helper call order are unit-tested; all app call sites use the helper. Cloudinary upload, preset controls, and delivery remain unverified |

Static scan did not locate a Google OAuth entry point, dedicated follow mutation, rewarded-ad SDK/handler, or clear comments/replies surface. Premium and referral schemas exist; end-user purchase/reward-history UI remains unverified.
