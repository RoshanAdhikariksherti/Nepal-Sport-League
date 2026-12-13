# NSL Feature Inventory

**Source:** current route tree + existing `docs/qa/FEATURE_INVENTORY.md`, cross-referenced against migrations and Edge Functions. Static inventory is not runtime verification.

## Screens and routes

- **94 routed screens**, excluding layouts and `+not-found`; inventory is maintained in `docs/qa/SCREEN_INVENTORY.md` and route parity is enforced by `npm run check:qa-inventories`.
- Five tabs: Home, Discover, Community, Messages, Profile.
- Other route groups (representative, not exhaustive): authentication/onboarding; player/team directories, profiles and management; challenges/matches/lineups/results/ratings; leagues/tournaments/brackets/fixtures; venues/grounds/maps; messaging/notifications; settings/achievements; reports/admin/moderation.

## Feature domains present in static tracker (79 targets)

1. Authentication: email signup/login, session, callback/deep links, verification, password reset, Google OAuth entry-point question, WhatsApp OTP, invitations/referrals.
2. Onboarding/account: onboarding, profile setup/edit/view, sports and roles, picture restrictions.
3. Discovery: sport catalog, home highlights/feed, explore/search/filter, player/venue discovery and profile statistics.
4. Teams and players: create/edit/manage teams, membership requests, invitations, rosters, team profiles/posts/stats/ratings/sharing and player discovery.
5. Match/challenge lifecycle: challenge search/create/respond, match create/search/history/detail, lineups, match chat, result verification and ratings.
6. Competition: league and tournament discovery/creation/management, standings, rankings, brackets, fixtures/calendar.
7. Venue/location: grounds, maps, location selection, availability and bookings.
8. Social/communication: community feed/posts/open spots, follows, comments/replies, chats, notification preferences, blocking/reporting.
9. Monetization/account tools: themes/settings, premium entitlement, reward-ad target not confirmed, referral invitations/rewards/points/badges, export/deletion.
10. Administration/moderation: admin dashboard, reports, moderation.
11. Media/storage: Cloudinary uploads (avatars, team logos, post images), with upload authorization and provider preset controls requiring follow-up.

## Backend components discovered

- **51** SQL migration files currently on disk; detailed schema/function inventory is represented by `supabase/migrations/`, `docs/NSL_COMPLETE_SCHEMA.sql`, and `remote-introspection.json` (the latter is an existing artifact, not independently verified against hosted state).
- **9** Supabase Edge Functions: delete-account, export-account-data, process-push-outbox, send-invitation-code, send-push-notification, send-referral-invitation, send-whatsapp-otp, verify-whatsapp-otp, welcome-email.
- Auth, PostgreSQL RPC/RLS, Realtime, Storage policies, invitation/OTP/referral/rewards, social follows/comments, device token registration, push outbox and Expo push sender are present in source/migrations.

## Runtime status

Feature-level execution state is in `docs/qa/FEATURE_BY_FEATURE_RESULTS.md`; all feature targets must be considered unverified unless that tracker records specific evidence. Existing QA documents report no full feature journey completed. Inventory parity is validated locally, not feature behavior.