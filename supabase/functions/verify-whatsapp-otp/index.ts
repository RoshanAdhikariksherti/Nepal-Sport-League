import { createClient } from 'npm:@supabase/supabase-js@2';
import { hashOtp, isLocalDevelopment, json as jsonResponse, normalizeE164, otpFetch, requestCors, trustedClientIp } from '../_shared/whatsapp.ts';

const MAX_ATTEMPTS = 5;

function syntheticEmail(phoneE164: string): string {
  return `${phoneE164.slice(1)}@nsl.phone`;
}

function randomPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `Nsl7${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

Deno.serve(async (request) => {
  const corsHeaders = requestCors(request);
  if (!corsHeaders) return jsonResponse({ error: 'origin_not_allowed' }, 403);
  const json = (body: unknown, status = 200) => jsonResponse(body, status, corsHeaders);
  if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (Deno.env.get('MOCK_WHATSAPP') === 'true' && !isLocalDevelopment()) return json({ error: 'service_unavailable' }, 503);
  if (!trustedClientIp(request)) return json({ error: 'service_unavailable' }, 503);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    console.error('verify-whatsapp-otp is missing service-role configuration.');
    return json({ error: 'service_unavailable' }, 503);
  }

  let body: { phone?: unknown; otp?: unknown; mode?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const phone = normalizeE164(body?.phone);
  if (!phone) return json({ error: 'Enter a valid Nepali mobile number.' }, 400);

  const otp = typeof body?.otp === 'string' ? body.otp.trim() : '';
  if (!/^\d{6}$/.test(otp)) return json({ error: 'Enter the 6 digit code.' }, 400);

  const mode = body?.mode === 'link_phone' ? 'link_phone' : 'login';

  try {
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: otpFetch } });

  let candidateHash: string;
  try {
    candidateHash = await hashOtp(otp);
  } catch {
    console.error('verify-whatsapp-otp hashing configuration is invalid.');
    return json({ error: 'service_unavailable' }, 503);
  }

  const { data: consumption, error: consumeError } = await admin.rpc('consume_phone_otp', {
    p_phone_e164: phone,
    p_code_hash: candidateHash,
  });
  if (consumeError) {
    console.error('verify-whatsapp-otp consumption failed.');
    return json({ error: 'service_unavailable' }, 503);
  }

  const result = Array.isArray(consumption) ? consumption[0] : consumption;
  if (!result || result.status === 'expired' || result.status === 'invalid') {
    return json({ error: 'That code has expired or is invalid. Request a new one.' }, 400);
  }
  if (result.status === 'pending') {
    return json({ error: 'The code is still being sent. Please try verifying again shortly.' }, 409);
  }
  if (result.status === 'locked') {
    return json({ error: 'Too many incorrect attempts. Request a new code.' }, 400);
  }
  if (result.status === 'incorrect') {
    const remaining = MAX_ATTEMPTS - result.attempts;
    return json({ error: `That code is not correct. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.` }, 400);
  }
  if (result.status !== 'consumed') return json({ error: 'service_unavailable' }, 503);

  if (mode === 'link_phone') {
    const authHeader = request.headers.get('Authorization') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!authHeader.startsWith('Bearer ') || !anonKey) {
      return json({ error: 'unauthenticated' }, 401);
    }
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: callerErr } = await callerClient.auth.getUser();
    if (callerErr || !userData?.user) {
      return json({ error: 'unauthenticated' }, 401);
    }
    const callerUserId = userData.user.id;
    const { error: updateCallerErr } = await admin.auth.admin.updateUserById(callerUserId, {
      phone,
      phone_confirm: true,
      user_metadata: { ...userData.user.user_metadata, phone },
    });
    if (updateCallerErr) {
      console.error('Failed to link verified phone to authenticated user:', updateCallerErr.code ?? 'unknown');
      return json({ error: 'Failed to update user phone number.' }, 409);
    }
    return json({ verified: true, user_id: callerUserId, phone });
  }

  const email = syntheticEmail(phone);
  const password = randomPassword();

  try {
    const resolveAccount = async () => {
      const { data, error } = await admin.rpc('resolve_whatsapp_account', { p_phone_e164: phone });
      if (error) throw new Error('Account lookup unavailable');
      return Array.isArray(data) ? data[0] : data;
    };
    let account = await resolveAccount();
    if (!account || !['available', 'existing', 'conflict', 'disabled'].includes(account.status)) throw new Error('Invalid lookup result');
    if (account.status === 'available') {
      const { data: created, error } = await admin.auth.admin.createUser({
        email, password, phone, email_confirm: true, phone_confirm: true,
        user_metadata: { phone, auth_method: 'whatsapp' },
        app_metadata: { whatsapp_phone_account: true },
      });
      // Creation may have committed despite a lost response; never delete it or reopen the consumed OTP.
      account = await resolveAccount();
      if (!error && (!created.user || account?.user_id !== created.user.id)) throw new Error('Account creation incomplete');
    }
    if (account?.status === 'conflict' || account?.status === 'disabled') {
      return json({ error: 'This number cannot sign in here. Use the original account sign-in method.' }, 409);
    }
    if (account?.status !== 'existing' || typeof account.user_id !== 'string') throw new Error('Account provisioning incomplete');
    const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(account.user_id, { password });
    if (updateError || updated.user?.id !== account.user_id) throw new Error('Account update incomplete');
    const confirmed = await resolveAccount();
    if (confirmed?.status !== 'existing' || confirmed.user_id !== account.user_id) throw new Error('Account ownership changed');
    return json({ verified: true, email, temp_password: password, user_id: account.user_id });
  } catch {
    console.error('verify-whatsapp-otp could not complete authentication.');
    return json({ error: 'Verification could not be completed. Request a fresh code after the cooldown.' }, 503);
  }
  } catch {
    console.error('verify-whatsapp-otp request failed.');
    return json({ error: 'Verification could not be completed. Request a fresh code after the cooldown.' }, 503);
  }
});
