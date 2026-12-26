// Edge function: Export account data for the authenticated user.
// Returns a full JSON export of the user's profile, sports, teams, matches, bookings, and ratings.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  jsonResponse,
  readOptionalJsonBody,
  requestCors,
  verifyStepUpAuth,
} from '../_shared/security.ts';

Deno.serve(async (req) => {
  const cors = requestCors(req, 'GET, POST, OPTIONS');
  if (!cors) return jsonResponse({ error: 'origin_not_allowed' }, 403);
  const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
    jsonResponse(body, status, cors, extraHeaders, true);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'unauthenticated' }, 401);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) {
    return json({ error: 'service_unavailable' }, 503);
  }

  const supabaseUser = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verify auth session
  const { data: authData, error: authError } = await supabaseUser.auth.getUser();
  if (authError || !authData.user) {
    return json({ error: 'unauthenticated' }, 401);
  }

  const user = authData.user;

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Enforce server-side step-up re-authentication (recent sign-in, password, or WhatsApp OTP)
  const body = await readOptionalJsonBody(req);
  const password = typeof body.password === 'string' ? body.password : undefined;
  const otp = typeof body.otp === 'string' ? body.otp : undefined;
  const stepUp = await verifyStepUpAuth({
    user,
    password,
    otp,
    verifyPhoneOtp: async (phoneE164, code) => {
      const pepper = Deno.env.get('OTP_HASH_SECRET');
      if (!pepper || pepper.length < 32) return false;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}.${pepper}`));
      const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      const { data, error } = await admin.rpc('consume_phone_otp', {
        p_phone_e164: phoneE164,
        p_code_hash: hash,
      });
      if (error) return false;
      const row = Array.isArray(data) ? data[0] : data;
      return row?.status === 'consumed';
    },
    createAnonClient: () =>
      createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
  });
  if (!stepUp.ok) {
    return json(
      {
        error: stepUp.error,
        ...(stepUp.maxAgeSeconds ? { max_age_seconds: stepUp.maxAgeSeconds } : {}),
      },
      stepUp.status,
    );
  }

  // Call the service-role-only database RPC AFTER step-up re-auth succeeded
  const { data: rpcData, error: rpcError } = await admin.rpc('export_account_data_for_user', {
    p_user_id: user.id,
  });

  if (rpcError) {
    console.error('Account export RPC failed.');
    return json({ error: 'export_unavailable' }, 503);
  }

  const exportFields = [
    'exported_at', 'user_id', 'profile', 'sports', 'teams', 'matches', 'bookings',
    'ratings_received', 'ratings_given', 'reports_submitted', 'calendar_events',
    'messages_sent', 'blocked_users',
  ];
  if (
    !rpcData ||
    typeof rpcData !== 'object' ||
    Array.isArray(rpcData) ||
    !exportFields.every((field) => Object.prototype.hasOwnProperty.call(rpcData, field))
  ) {
    console.error('Account export RPC returned an incomplete payload.');
    return json({ error: 'export_unavailable' }, 503);
  }

  const payload = {
    ...rpcData,
    account: {
      id: user.id,
      email: user.email,
      phone: user.phone,
      created_at: user.created_at,
    },
  };

  return json(payload, 200, {
    'Content-Disposition': `attachment; filename="nsl-export-${user.id}.json"`,
  });
});
