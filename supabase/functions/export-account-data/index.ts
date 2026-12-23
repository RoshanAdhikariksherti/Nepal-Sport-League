// Edge function: Export account data for the authenticated user.
// Returns a full JSON export of the user's profile, sports, teams, matches, bookings, and ratings.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-csrf-token, x-requested-with',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: cors });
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
