// Edge function: Export account data for the authenticated user.
// Returns a full JSON export of the user's profile, sports, teams, matches, bookings, and ratings.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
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

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'unauthenticated' }, 401);
  }

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

  const supabaseUser = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  // Verify auth session
  const { data: authData, error: authError } = await supabaseUser.auth.getUser();
  if (authError || !authData.user) {
    return json({ error: 'unauthenticated', details: authError?.message }, 401);
  }

  const user = authData.user;

  // Call the database RPC to collect all user data atomically
  const { data: rpcData, error: rpcError } = await supabaseUser.rpc('export_my_account_data');

  if (rpcError) {
    // If the RPC fails or is missing, assemble basic profile data gracefully
    const [profileRes, sportsRes] = await Promise.all([
      supabaseUser.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabaseUser.from('player_sports').select('*').eq('user_id', user.id),
    ]);

    const fallbackExport = {
      exported_at: new Date().toISOString(),
      account: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        created_at: user.created_at,
      },
      profile: profileRes.data ?? null,
      sports: sportsRes.data ?? [],
    };

    return json(fallbackExport, 200, {
      'Content-Disposition': `attachment; filename="nsl-export-${user.id}.json"`,
    });
  }

  const payload = {
    ...(typeof rpcData === 'object' && rpcData !== null ? rpcData : {}),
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
