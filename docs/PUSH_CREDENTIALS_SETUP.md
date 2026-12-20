# Push Notification Credentials Setup (FCM & APNs)

NSL already includes the complete push notification pipeline:
- Device token registration on sign-in (`src/lib/push-notifications.ts`)
- Notification outbox & exponential backoff migrations (`supabase/migrations/`)
- Delivery Edge Functions (`send-push-notification`, `process-push-outbox`)
- Scheduled worker workflow (`.github/workflows/push-outbox.yml`)

> **Security Rule:** Never commit `google-services.json`, `GoogleService-Info.plist`, `.p8` APNs keys, or service-role keys to the repository.

## 1. Android (Firebase Cloud Messaging — FCM)
1. Create or open your Firebase project and add an Android app matching the `package` in `app.json` / `app.config.js`.
2. Download `google-services.json`.
3. Upload it as an **EAS File Secret** (never commit the file):
   ```powershell
   eas secret:create --scope project --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json
   ```
4. In Firebase Console → **Project Settings → Cloud Messaging**, copy the FCM Service Account JSON and upload it to Expo:
   ```powershell
   eas credentials --platform android
   ```
5. `app.config.js` automatically detects `google-services.json` during EAS builds once provided.

## 2. iOS (Apple Push Notification Service — APNs)
1. In Apple Developer Portal → **Certificates, Identifiers & Profiles → Keys**, create an APNs key (`.p8`).
2. Upload the `.p8` key via EAS:
   ```powershell
   eas credentials --platform ios
   ```
3. Store `EXPO_PUBLIC_APPLE_APP_ID` if needed in EAS project environment variables.

## 3. Supabase Outbox Worker Secrets
In **Supabase Dashboard → Edge Functions → Secrets**, verify:
- `PUSH_OUTBOX_SECRET` matches the GitHub Actions secret used by `.github/workflows/push-outbox.yml`.
- `EXPO_ACCESS_TOKEN` (optional, recommended for higher Expo Push API rate limits).

## 4. End-to-End Verification
1. Build a development/preview APK (`eas build --profile preview --platform android`).
2. Sign in on a physical device so `register_device_token` stores an Expo push token.
3. Trigger a notification (e.g., follow a player/team or send a hire request).
4. Confirm delivery via `process-push-outbox` Edge Function logs.
