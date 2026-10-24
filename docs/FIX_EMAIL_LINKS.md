# Fix: Signing and Reset Links Marked as Invalid/Expired

## Problem
Users were seeing "This link is incomplete or has expired" when clicking email verification or password reset links sent by Supabase.

## Root Causes

1. **URL Fragment Token Loss**: Supabase email links deliver authentication tokens in the URL fragment (e.g., `#access_token=...&refresh_token=...&type=recovery`), which expo-router doesn't always surface as search params.

2. **Missing Redirect URL Registrations**: The Supabase project needs all callback URLs registered in the dashboard, not just in `config.toml`.

3. **Recovery Flow Detection**: The callback handler wasn't properly detecting recovery flows when the `type` parameter was in the fragment instead of query params.

## What Was Fixed

### 1. `src/app/auth/callback.tsx`
- Enhanced comment documentation explaining Supabase link formats
- Improved recovery flow detection to check both `type` and `flow` parameters consistently
- Added better handling for URL fragment parameters

### 2. `src/lib/auth-links.ts`
- Added documentation explaining how Supabase email links work with mobile deep links
- Clarified the difference between web and mobile callback URL generation

### 3. `supabase/config.toml`
- Added wildcard pattern `nepalsportleague://**` to catch all variations of the deep link
- Added localhost URLs for development testing
- Added explanatory comments about redirect URL requirements

## Required Actions

### For Hosted Supabase Project (IMPORTANT)
You MUST update your hosted Supabase project settings to match the local config:

1. Go to **Authentication → URL Configuration** in your Supabase dashboard
2. Add these URLs to **Site URL** and **Redirect URLs**:
   - Site URL: `nepalsportleague://auth/callback`
   - Redirect URLs:
     ```
     nepalsportleague://auth/callback
     nepalsportleague://auth/callback?flow=signup
     nepalsportleague://auth/callback?flow=recovery
     nepalsportleague://**
     exp://**/--/auth/callback**
     http://localhost:8081/auth/callback
     http://localhost:19006/auth/callback
     ```

3. Go to **Authentication → Email Templates** and verify:
   - The "Confirm your email" template uses `{{ .ConfirmationURL }}` or `{{ .RedirectTo }}`
   - The "Reset your password" template uses `{{ .RecoveryURL }}` or `{{ .RedirectTo }}`
   - Custom templates preserve the full URL with fragment parameters

### Testing
After updating the Supabase dashboard:

1. Request a password reset link
2. Open the email on the device where the app is installed
3. The link should now properly:
   - Open the app
   - Navigate to `/auth/callback`
   - Extract tokens from the URL fragment
   - Complete authentication
   - Redirect to the password reset screen

## Common Issues

### "Link is incomplete or has expired"
- **Cause**: The URL fragment was lost during navigation or the redirect URL isn't registered
- **Fix**: Ensure all redirect URLs are registered in Supabase dashboard

### "Flow state not found"
- **Cause**: The OAuth code was already exchanged by a previous attempt
- **Fix**: The callback now handles this gracefully by checking for existing sessions

### Tokens not being extracted
- **Cause**: expo-router doesn't always parse URL fragments into search params
- **Fix**: The callback now reads `window.location.hash` directly

## How Supabase Email Links Work

Supabase sends email links in this format:
```
nepalsportleague://auth/callback#access_token=eyJ...&refresh_token=abc...&type=recovery&expires_at=...
```

The tokens are in the **fragment** (after `#`), not query params (after `?`). This is intentional for security reasons - fragments are not sent to servers.

The app must:
1. Register the base URL in Supabase
2. Read the fragment directly from `window.location.hash`
3. Extract tokens and exchange them for a session
4. Navigate to the appropriate screen based on the `type` parameter
