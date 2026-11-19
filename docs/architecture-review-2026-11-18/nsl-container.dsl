workspace "Nepal Sport League" "Current-state C4 model of the NSL Expo client and Supabase backend. Reverse-modelled from source and migrations on 2026-11-18. No source was modified." {

  model {
    player        = person "Player" "Mobile or web user. Only a verified player can join a team."
    captain       = person "Captain / Vice-captain / Team admin" "Team management roles per team in team_members.role. Not a global account type."
    platformAdmin = person "Platform Admin" "Row in private.platform_admins, managed with the service role and not by the app."
    guest         = person "Guest visitor" "Unauthenticated. Read surfaces via 4 search RPCs granted to anon (migration 20261027000001). In-app guest experience UNVERIFIED."
    operator      = person "Operator / Reviewer" "Runs SQL for admin grants, routing and maintenance cron. Not a container."

    nslSystem = softwareSystem "Nepal Sport League" "Amateur sports league platform for Nepal." {
      nslApp = container "NSL Expo Client" "Expo Router routes, React 19, RN 0.86, TypeScript strict. One module-level Supabase client. State: local React plus module-level TTL caches plus Supabase Realtime." "React Native / Expo SDK 57" {
        nav          = component "Navigation and route registry" "Stack.Protected auth guard in app/_layout.tsx; route-name table (~95 names) plus back-stack history in hooks/use-app-navigation.ts; no central service layer." "expo-router 57"
        authSession  = component "AuthSessionProvider" "Context over supabase.auth.onAuthStateChange; handles SIGNED_IN/TOKEN_REFRESHED/INITIAL_SESSION; triggers push registration; version guard on getSession." "lib/auth-session.tsx"
        authLib      = component "lib/auth.ts useAuth" "signInWithPassword, signInWithOAuth(google PKCE), signInWithOtp(whatsapp), signInWithPassword(temp), resetPasswordForEmail, updateUser, verifyOtp; invoke send/verify-whatsapp-otp; register/unregister_device_token." "lib/auth.ts (688 lines)"
        postAuth     = component "usePostAuthRedirect" "sets the target ref and retries at 120/240/480/960/1500/2500 ms until the auth route registers." "hooks/use-post-auth-redirect.ts"
        secureStorageC = component "secureStorage" "SecureStore AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY plus AsyncStorage chunk fallback; storage adapter for Supabase auth." "lib/secureStorage.ts"
        csrfC        = component "csrf" "generates anti-forgery token and headers on state-changing fetches; no server verification path found." "lib/csrf.ts"
        diagC        = component "diagnostics" "local journal plus redaction of secret fields and push channels." "lib/diagnostics.ts"
        reportC      = component "reporting" "journal plus Sentry envelope POST, session user context." "lib/reporting.ts"
        qcacheC      = component "query-cache" "TTL/SWR cache used by nearby and find-tourn/find-venue; reset on sign-out." "lib/query-cache.ts"
        nearbyC      = component "nearby + nepal-geo" "haversine geo search over static geo tree, cache-backed." "lib/nearby.ts, lib/nepal-geo.ts"
        realtimeC    = component "realtime-service" "3 hooks (live score, challenges, spots) plus challenge/ground/spot RPC helpers." "lib/realtime-service.ts"
        sanitizeC    = component "sanitization + zod schemas" "sanitizeText/sanitizeUrl memos; only 9 files import sanitization." "lib/sanitization.ts, lib/schemas.ts"
        storageC     = component "storage" "expo-image-manipulator compression (400/1080 px, target under 120 KB), upload and signed URLs; debug log remains." "lib/storage.ts"
        pushC        = component "push-notifications" "registerForPushNotificationsAsync (called by session provider) and sendPushNotificationAsync (0 callers)." "lib/push-notifications.ts"
        i18nC        = component "i18n" "LanguageProvider with 108-key dictionary; 7 sub-dictionaries empty; 0 screens consume; appsettings has a private tx()." "lib/i18n"
        screens      = component "Feature screens" "106 route files, 25 feature traces; call supabase.from / .rpc directly." "src/app/**"
        msgDead      = component "messaging.ts (dead)" "parallel chat stack, 318 lines, 0 importers. Kept for deletion review, not wired to runtime." "lib/messaging.ts"
        hlDead       = component "use-home-highlights (orphan)" "hook plus home-highlights channel; 0 importers." "hooks/use-home-highlights.ts"
        sdiagDead    = component "signup-diagnostics (orphan)" "thin wrapper; 0 importers." "lib/signup-diagnostics.ts"
      }

      edgeFunctions = container "Supabase Edge Functions (Deno)" "7 functions; 2 run verify_jwt=false for the pre-auth OTP path." "Deno on Supabase" {
        otpSend    = component "send-whatsapp-otp" "pre-auth, no JWT: reserve_phone_otp rate limiter, then Meta Cloud API." "supabase/functions/send-whatsapp-otp"
        otpVerify  = component "verify-whatsapp-otp" "pre-auth, no JWT: consume_phone_otp with 5-attempt cap; admin.auth.admin.createUser on synthetic email; returns temp_password." "supabase/functions/verify-whatsapp-otp"
        inviteSend = component "send-invitation-code" "JWT required; authenticity via created_by or legacy sender_phone on invitation_codes row." "supabase/functions/send-invitation-code"
        pushSend   = component "send-push-notification" "JWT required; Expo Push API batches of 100; never invoked by app or SQL (A5)." "supabase/functions/send-push-notification"
        exportAcc  = component "export-account-data" "JWT required; calls export_my_account_data; direct-read fallback if missing (A4)." "supabase/functions/export-account-data"
        deleteAcc  = component "delete-account" "JWT required; delete_my_account then auth.admin.deleteUser." "supabase/functions/delete-account"
        welcome    = component "welcome-email" "JWT plus email_confirmed_at required; Resend; 0 in-repo callers." "supabase/functions/welcome-email"
        otpShared  = component "_shared/whatsapp.ts" "E.164 normalise 977, SHA-256 OTP hash with OTP_HASH_SECRET pepper at least 32, MOCK_WHATSAPP devOtp return." "supabase/functions/_shared/whatsapp.ts"
      }

      db = database "Supabase Postgres 15 project" "38 public tables plus 4 private tables. Every public table has RLS; RESTRICTIVE active_accounts_only on all public tables and storage.objects. SECURITY DEFINER RPCs with pinned empty search_path plus private.rate_limit. 3 private storage buckets. Realtime publication of 11 tables (4 migration-adds: baseline 5, 20261020000009 additions, 20261020000010 match_live/team_member_invites/... , 20261025000002 message_typing)." {
        schemaCore   = component "Identity, profiles, teams and challenges" "profiles, profile_areas, user_settings, player_sports, player_stats, teams, team_members, team_stats, team_join_requests, team_invites, challenges, challenge_requests." "20260101000002_tables.sql"
        schemaMatch  = component "Matches, results and social" "matches, match_players, match_time_proposals, match_results, match_live, spot_* , player_ratings, team_ratings, team_posts*, blocks, reports, notifications, device_tokens, invitation_codes, sports." "20260101000002_tables.sql"
        schemaExt    = component "Later feature tables" "team_member_invites (181), user_verified_phones (3), direct_conversation_pairs (13), message_typing (5), phone_otp_codes (4), calendar_events (139), ground_bookings (298), leagues_*, tournament_bracket_picks (50)." "20261020-20261114 migrations"
        rls          = component "RLS policies plus guards" "All public tables covered; 45 create policy in base RLS; 17 in documented backend; RESTRICTIVE loop checks relrowsecurity. Preserve active_accounts_only as belt-and-braces for suspended/deleted." "20260101000004_rls.sql, 20261020000010_documented_backend.sql:1740-1770"
        rpc          = component "SECURITY DEFINER RPCs (~115)" "Business operations such as create_team, create_challenge, decide_challenge_request, start_direct_chat, mark_conversation_read, book_ground, save_bracket_picks, export_my_account_data. Client calls via PostgREST /rpc." "rpc_part1-3, documented_backend, missing_features_rpcs, later migrations"
        triggers     = component "Triggers" "on_auth_user_created, on_auth_user_verified, on_auth_user_deleted, 90-day avatar/logo lock (PT409), message/ground/block/report daily rate limits inserted by triggers." "helpers_triggers.sql plus later migrations"
        authUsers    = component "auth.users" "Managed by Supabase Auth; profiles.id has deliberately no FK so anonymized rows survive deletion." "Supabase managed"
        realtimePub  = component "supabase_realtime publication" "11 tables in total. See realtime-flow.dot." "20260101000008_hardening.sql:68; 20261020000009; 20261020000010; 20261025000002:266"
        objectStore  = component "Object Storage" "Private buckets avatars (2 MB), team-logos (2 MB), post-images (3 MB); owner-folder path rule; logos captain-only; active_accounts_only RESTRICTIVE policy." "20260101000008_hardening.sql, 20261020000010_documented_backend.sql"
      }
    }

    extSupabaseAuth = externalSystem "Supabase Auth" "issues and refreshes JWTs, sends email OTP and recovery mail, own Google provider, phone-change SMS send for auth.updateUser phone"
    extPostgrest   = externalSystem "Supabase PostgREST" "REST surface for from() and rpc(); enforces RLS and grants"
    extRealtime    = externalSystem "Supabase Realtime" "WebSocket postgres_changes WAL broadcast"
    extStorage     = externalSystem "Supabase Storage" "object store and signed URL signer"
    extGoogle      = externalSystem "Google OAuth" "identity provider behind signInWithOAuth"
    extMeta       = externalSystem "Meta WhatsApp Cloud API" "outbound OTP and invitation messages to users"
    extResend     = externalSystem "Resend" "transactional email"
    extExpoPush   = externalSystem "Expo Push API" "push delivery HTTP"
    extSentry     = externalSystem "Sentry ingest (optional)" "HTTP envelope; absent unless EXPO_PUBLIC_SENTRY_DSN set"

    player        -> nslApp "Uses"
    captain       -> nslApp "Manages teams, invites linkups"
    platformAdmin -> nslApp "Moderates via admin screens"
    guest         -> nslApp "Browses maybe"
    operator      -> nslSystem.db "Grants admin, seeds routing, maintenance cron; out-of-band"

    nslApp.authLib     -> extSupabaseAuth "sign in / OTP / validate / update user"
    nslApp.authSession -> extSupabaseAuth "onAuthStateChange, getSession"
    nslApp.authLib     -> extPostgrest "POST functions/v1/send-whatsapp-otp"
    nslApp.authLib     -> extPostgrest "POST functions/v1/verify-whatsapp-otp"
    nslApp.authLib     -> extPostgrest "POST functions/v1/send-invitation-code"
    nslApp.screens     -> extPostgrest "from() and rpc() via one shared client"
    nslApp.realtimeC   -> extRealtime "12 channels"
    nslApp.storageC    -> extStorage "upload, signed URLs"
    nslApp.reportC     -> extSentry "envelope capture"
    nslApp.pushC       -> extPostgrest "POST functions/v1/send-push-notification (0 callers)"

    extSupabaseAuth -> nslSystem.db "Mints JWT; PostgREST verifies per request" "auth token"
    extPostgrest   -> nslSystem.db "Executes RPC / SQL over PostgREST role"
    extRealtime    -> nslSystem.db "WAL tail, RLS-filtered"
    extStorage     -> nslSystem.db "bucket RLS enforced by policy"

    nslSystem.edgeFunctions.otpSend    -> extSupabaseAuth "admin.auth.admin.createUser / sessions"
    nslSystem.edgeFunctions.otpVerify  -> extSupabaseAuth "admin.auth.admin.createUser"
    nslSystem.edgeFunctions.inviteSend -> extMeta "send text message"
    nslSystem.edgeFunctions.otpSend    -> extMeta "send text message"
    nslSystem.edgeFunctions.otpVerify  -> extMeta "send text message"
    nslSystem.edgeFunctions.pushSend   -> extExpoPush "POST /--/api/v2/push/send"
    nslSystem.edgeFunctions.welcome    -> extResend "POST /emails"

    extSupabaseAuth -> extGoogle "OAuth redirect for provider"

    nslSystem.db -> nslSystem.edgeFunctions "RPC read helpers? (private.require_user used by function service role only over PostgREST)" "SQL calls to RPC"

    nslApp.authLib     -> nslSystem.db "auth JWT attaches on all client calls" "Bearer"
    nslApp.otpVerify   -> nslSystem.db "consume_phone_otp and record_phone_otp_failure; creates users" "RPC"
  }

  views {
    container nslSystem "containers" "Containers of the NSL system" {
      include *
      autoLayout lr
    }

    component nslApp "client-components" "Components inside the Expo client" {
      include *
      autoLayout tb
    }

    component nslSystem.db "backend-components" "Components inside Postgres and Supabase" {
      include *
      autoLayout tb
    }

    dynamic nslSystem "auth-flow" "Email password + WhatsApp OTP auth" {
      player -> nslApp.authLib "1. Sign in"
      nslApp.authLib -> extSupabaseAuth "2. signInWithPassword / signInWithOtp"
      nslApp.authSession -> extSupabaseAuth "3. onAuthStateChange session"
      nslApp.authSession -> nslApp.screens "4. session gate unblocks tabs"
    }
    dynamic nslSystem "chat-flow" "Open chat and realtime typing" {
      player -> nslApp.screens "1. Open chat screen"
      nslApp.screens -> extPostgrest "2. start_direct_chat RPC"
      nslApp.screens -> extRealtime "3. messages conversation channel"
      extRealtime -> nslApp.screens "4. INSERT event"
      nslApp.screens -> extPostgrest "5. mark_conversation_read RPC"
    }

    styles {
      element "person"    { shape person }
      element "database"  { shape cylinder }
      element "component" { background "#ffffff" }
    }
  }
}
