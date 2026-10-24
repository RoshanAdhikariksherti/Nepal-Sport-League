// Verifies a WhatsApp OTP and provisions (or re-provisions) the auth account
// for that phone number. Phone-only accounts use a synthetic email of the form
// {digits}@nsl.phone so the standard password grant can sign them in — this
// avoids requiring Supabase's paid SMS provider for phone auth.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { hashOtp, isValidE164, json, normalizeE164 } from '../_shared/whatsapp.ts';

const MAX_ATTEMPTS = 5;
const SYNTHETIC_EMAIL_DOMAIN = 'nsl.phone';

function syntheticEmail(phoneE164: string): string {
  return `${phoneE164.replace(/^\+/, '')}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

function randomPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    console.error('verify-whatsapp-otp is missing service-role configuration.');
    return json({ error: 'service_unavailable' }, 503);
  }

  let body: { phone?: unknown; otp?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const phone = normalizeE164(body.phone);
  if (!phone || !isValidE164(phone)) return json({ error: 'Enter a valid mobile number.' }, 400);

  const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
  if (!/^\d{6}$/.test(otp)) return json({ error: 'Enter the 6 digit code.' }, 400);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const { data: latest, error: lookupError } = await admin
    .from('phone_otp_codes')
    .select('id, code_hash, expires_at, attempts, consumed_at')
    .eq('phone_e164', phone)
    .is('consumed_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lookupError) {
    console.error('verify-whatsapp-otp lookup failed:', lookupError);
    return json({ error: 'service_unavailable' }, 503);
  }
  if (!latest) return json({ error: 'That code has expired. Request a new one.' }, 400);
  if (latest.attempts >= MAX_ATTEMPTS) {
    await admin.from('phone_otp_codes').update({ consumed_at: new Date().toISOString() }).eq('id', latest.id);
    return json({ error: 'Too many incorrect attempts. Request a new code.' }, 400);
  }

  const candidateHash = await hashOtp(otp);
  if (candidateHash !== latest.code_hash) {
    await admin.from('phone_otp_codes').update({ attempts: latest.attempts + 1 }).eq('id', latest.id);
    return json({ error: 'That code is not correct.' }, 400);
  }

  // Consume the OTP before provisioning so a retry cannot replay it.
  const { error: consumeError } = await admin
    .from('phone_otp_codes')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', latest.id);
  if (consumeError) {
    console.error('verify-whatsapp-otp consume failed:', consumeError);
    return json({ error: 'service_unavailable' }, 503);
  }

  const email = syntheticEmail(phone);
  const password = randomPassword();

  // Find-or-create the phone-only account. The admin API confirms the phone
  // without an SMS round-trip, which also feeds user_verified_phones via trigger.
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    phone,
    email_confirm: true,
    phone_confirm: true,
    user_metadata: { phone, auth_method: 'whatsapp' },
  });

  if (createError) {
    // Normal path for a returning user: the synthetic email already exists.
    const { data: existing, error: lookupUserError } = await admin.auth.admin.getUserByEmail(email);
    const user = existing.user;
    if (lookupUserError || !user) {
      // No account for this number's synthetic email — the phone itself is
      // verified on a different account (user_verified_phones is unique).
      if (/phone/i.test(createError.message)) {
        return json({ error: 'This phone number is already linked to another account.' }, 409);
      }
      console.error('verify-whatsapp-otp createUser failed:', createError);
      return json({ error: 'service_unavailable' }, 503);
    }

    // Existing account: rotate the secret and confirm the phone in case the
    // number was attached unconfirmed.
    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      password,
      phone,
      phone_confirm: true,
    });
    if (updateError) {
      console.error('verify-whatsapp-otp updateUser failed:', updateError);
      return json({ error: 'service_unavailable' }, 503);
    }

    return json({ verified: true, email, temp_password: password, user_id: user.id });
  }

  return json({ verified: true, email, temp_password: password, user_id: created.user?.id });
});
