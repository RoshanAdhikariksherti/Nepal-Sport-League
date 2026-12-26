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

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const body = await readOptionalJsonBody(req);
  const password = typeof body.password === 'string' ? body.password : undefined;
  const otp = typeof body.otp === 'string' ? body.otp : undefined;
  const stepUp = await verifyStepUpAuth({
    user: u.user,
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

  const { error: rpcErr } = await admin.rpc('delete_account_for_user', {
    p_user_id: u.user.id,
  });
  if (rpcErr) return json({ error: 'failed' }, 500);

  const { error: delErr } = await admin.auth.admin.deleteUser(u.user.id);
  if (delErr && !/not.?found/i.test(delErr.message)) return json({ error: 'failed' }, 500);
  return json({ ok: true });
});
