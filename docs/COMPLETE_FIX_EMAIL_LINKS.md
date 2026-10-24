# Complete Fix: Password Reset & Email Links Not Working

## Problem
When users clicked "Forgot Password" or verification emails:
1. They saw "You appear to be offline" screen first
2. Then saw "This link is invalid or expired" message
3. Could not reset password or verify account

## Root Causes Found

### 1. Offline Gate Blocking Auth Routes
The `OfflineGate` component wrapped the entire app and blocked ALL navigation when network was slow or `isInternetReachable` returned false. This prevented:
- Auth callback from processing
- Password reset screen from loading
- Any deep link from working on slow connections

### 2. URL Fragment Tokens Lost
Supabase email links deliver authentication tokens in the **URL fragment** (after `#`):
```
nepalsportleague://auth/callback#access_token=eyJ...&refresh_token=abc...&type=recovery
```

expo-router doesn't parse URL fragments into search params. The app was only checking `params.type` and `params.recovery` from query strings, missing the recovery flow.

### 3. No Deep Link Handler for Closed Apps
When an app is fully closed and a user clicks an email link, the deep link isn't automatically captured unless we listen for it early in the app lifecycle.

## Files Changed

### 1. `src/components/offline-gate.tsx` - ALLOWED OFFLINE PATHS
**What changed:** Added special paths that bypass the offline gate
```typescript
const ALLOWED_OFFLINE_PATHS = [
  '/auth/callback',
  '/setnewpasswordscreen', 
  '/auth/reset-password',
];
```

**Why:** These auth routes must work even without internet so they can process tokens. Once tokens are exchanged and a session exists, normal routes will require internet.

### 2. `src/app/_layout.tsx` - DEEP LINK HANDLER + RECOVERY DETECTION  
**What changed:**
- Added `DeepLinkHandler` component to capture incoming URLs when app starts
- Updated `RootNavigator` to read URL fragments directly for recovery detection
- Uses `useEffect` to parse `window.location.hash` instead of stale `useMemo`

**Why:** Ensures auth flows work whether app is open or fully closed when email is clicked.

### 3. `src/app/setnewpasswordscreen.tsx` - FRAGMENT TOKEN PROCESSING
**What changed:**
- Added `readHashParams()` helper to parse URL fragments
- Checks for `access_token` and `refresh_token` in URL fragment on mount
- Calls `supabase.auth.setSession()` immediately if tokens found

**Why:** If user arrives directly at password screen via deep link, it can extract and use tokens from the fragment.

### 4. `src/lib/auth-links.ts` - DOCUMENTATION
Added comments explaining how mobile deep links work with Supabase.

### 5. `supabase/config.toml` - WILDCARD REDIRECTS
Updated redirect URLs to include wildcards:
```toml
additional_redirect_urls = [
  "nepalsportleague://**",
  "exp://**/--/auth/callback**",
  ...
]
```

## Required Dashboard Setup ⚠️ IMPORTANT

These local config changes won't affect your hosted Supabase project. You MUST also update your Supabase dashboard:

### Step 1: Authentication → URL Configuration
Set these URLs:
- **Site URL:** `nepalsportleague://auth/callback`
- **Redirect URLs (add each one):**
  ```
  nepalsportleague://auth/callback
  nepalsportleague://auth/callback?flow=signup
  nepalsportleague://auth/callback?flow=recovery  
  exp://**/--/auth/callback**
  http://localhost:8081/auth/callback
  http://localhost:19006/auth/callback
  ```

### Step 2: Authentication → Email Templates
Verify these templates use the correct placeholders:

**Password Recovery Template:**
- Use `{{ .RecoveryURL }}` or `{{ .RedirectTo }}`
- Do NOT customize unless you understand fragment handling

**Email Confirmation Template:**
- Use `{{ .ConfirmationURL }}` or `{{ .RedirectTo }}`

## How It Works Now

### Normal Flow (App Running)
1. User clicks email link
2. App receives deep link → navigates to `/auth/callback`
3. **OfflineGate skips** because path is `/auth/callback`
4. Callback reads `window.location.hash`, extracts tokens
5. Exchanges tokens for session via `supabase.auth.setSession()`
6. Redirects to `/setnewpasswordscreen` with `recovery=verified`
7. User sets new password ✅

### Cold Start Flow (App Fully Closed)
1. User clicks email link while app is closed
2. `DeepLinkHandler` captures initial URL via `Linking.getInitialURL()`
3. Navigates to `/auth/callback`
4. Same as above ✅

### Slow Network Flow
1. User clicks email link
2. Network state is unknown/false initially
3. **OfflineGate skips** because path is allowed
4. Auth completes even before full internet reachability confirmed ✅

## Testing Checklist

After making these changes:

- [ ] Install dependencies: `npm install`
- [ ] Update Supabase dashboard redirect URLs (see above)
- [ ] Clear app cache/data: `npx expo start --clear`
- [ ] Request password reset from a different device
- [ ] Open email on testing device
- [ ] Click link - should open app to callback screen
- [ ] Should show spinner then redirect to password screen
- [ ] Set new password - should succeed
- [ ] Try signing in with new password

## Troubleshooting

### Still seeing "offline" message
- Make sure you're running the development server properly
- Check if `nepalsportleague://` scheme works in browser dev tools
- On Android, ensure app is installed/deep link registered properly
- On iOS, ensure associated domains are configured if needed

### "Link expired" after showing callback briefly
- Supabase tokens expire quickly (usually 1 hour)
- Request a fresh link if old one expires
- Check Supabase dashboard for rate limiting errors

### Redirect not working after callback
- Verify redirect URLs in Supabase dashboard exactly match app scheme
- Ensure `site_url` matches your deep link scheme
- Check console for any JavaScript errors during token exchange
