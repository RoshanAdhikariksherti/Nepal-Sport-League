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
  if (!url || !anonKey) {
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

  // Enforce server-side step-up re-authentication (recent sign-in or password confirmation)
  const body = await readOptionalJsonBody(req);
  const password = typeof body.password === 'string' ? body.password : undefined;
  const stepUp = await verifyStepUpAuth({
    user,
    password,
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

  // Call the database RPC to collect all user data atomically
  const { data: rpcData, error: rpcError } = await supabaseUser.rpc('export_my_account_data');

  if (rpcError) {
    console.error('Account export RPC failed.');
    return json({ error: 'export_unavailable' }, 503);
  }

  const exportFields = [
    'exported_at', 'user_id', 'profile', 'sports', 'teams', 'matches', 'bookings',
    'ratings_received', 'ratings_given', 'reports_submitted', 'calendar_events',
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
