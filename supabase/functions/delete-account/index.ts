// Deletes the caller's account: anonymise profile data (RPC) then remove the auth user. Idempotent.
// The service-role key lives only here (server side), never in the app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  jsonResponse,
  readOptionalJsonBody,
  requestCors,
  verifyStepUpAuth,
} from '../_shared/security.ts';

Deno.serve(async (req) => {
  const cors = requestCors(req, 'POST, OPTIONS');
  if (!cors) return jsonResponse({ error: 'origin_not_allowed' }, 403);
  const json = (b: unknown, s = 200) => jsonResponse(b, s, cors);

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'unauthenticated' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) {
    return json({ error: 'service_unavailable' }, 503);
  }

  const asUser = createClient(url, anonKey, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: ue } = await asUser.auth.getUser();       // verifies the JWT with the auth server
  if (ue || !u.user) return json({ error: 'unauthenticated' }, 401);

  const body = await readOptionalJsonBody(req);
  const password = typeof body.password === 'string' ? body.password : undefined;
  const stepUp = await verifyStepUpAuth({
    user: u.user,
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

  const { error: rpcErr } = await asUser.rpc('delete_my_account');   // runs as the user: audit + anonymise
  if (rpcErr) return json({ error: 'failed' }, 500);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: delErr } = await admin.auth.admin.deleteUser(u.user.id);
  if (delErr && !/not.?found/i.test(delErr.message)) return json({ error: 'failed' }, 500);
  return json({ ok: true });
});
