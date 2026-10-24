import './supabase-crypto-polyfill';
import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';
import { secureStorage } from './secureStorage';
import { writeDiagnosticLog } from './diagnostics';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const key =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

export const isSupabaseConfigured =
  (/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) ||
    /^http:\/\/(localhost|127\.0\.0\.1):54321$/i.test(url)) &&
  (key.startsWith('sb_publishable_') || key.startsWith('eyJ')) &&
  !/placeholder|your[_ -]?project|your[_ -]?(public|anon)[_ -]?key/i.test(
    url + ' ' + key,
  );

if (!isSupabaseConfigured) {
  void writeDiagnosticLog('supabase.configuration', new Error('Supabase project URL or publishable key is missing or invalid.'));
}

// Keep the app bootable when a developer has not configured Supabase yet.
// Auth actions are disabled by `isSupabaseConfigured` until real values exist.
const clientUrl = isSupabaseConfigured ? url : 'https://placeholder.supabase.co';
const clientKey = isSupabaseConfigured ? key : 'sb_publishable_placeholder';

export const supabase = createClient(clientUrl, clientKey, {
  auth: {
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    storageKey: 'auth-token',
  },
  global: {
    headers: {
      'x-supabase-authorization': `Bearer ${clientKey}`,
    },
  },
});

// NOTE: There is intentionally no service-role / admin client here. The
// service-role key must never ship inside the app bundle (EXPO_PUBLIC_* vars
// are inlined into client JS and readable by anyone) — privileged operations
// belong in Supabase Edge Functions, which hold the key as a server secret.