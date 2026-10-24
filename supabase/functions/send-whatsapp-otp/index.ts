// Sends a 6-digit OTP to a phone number over WhatsApp.
// Pre-auth endpoint: called before a session exists, so verify_jwt is off and
// rate limiting + validation happen here. The code itself is stored hashed in
// public.phone_otp_codes (service-role only).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, generateOtp, hashOtp, json, normalizeE164, otpMessage, sendWhatsAppText } from '../_shared/whatsapp.ts';

const COOLDOWN_SECONDS = 60;
const MAX_PER_HOUR = 5;
const OTP_TTL_SECONDS = 300;
const MAX_IP_PER_HOUR = 15;

const ipRequestLog = new Map<string, number[]>();

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    console.error('send-whatsapp-otp is missing service-role configuration.');
    return json({ error: 'service_unavailable' }, 503);
  }

  let body: { phone?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const phone = normalizeE164(body.phone);
  if (!phone) return json({ error: 'Enter a valid mobile number.' }, 400);

  // Rate limiting by IP to prevent automated endpoint spam
  const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'direct';
  if (clientIp !== 'direct') {
    const ipTimestamps = (ipRequestLog.get(clientIp) || []).filter((t) => Date.now() - t < 3600000);
    if (ipTimestamps.length >= MAX_IP_PER_HOUR) {
      return json({ error: 'Too many requests from this network. Try again later.' }, 429);
    }
    ipTimestamps.push(Date.now());
    ipRequestLog.set(clientIp, ipTimestamps);
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // Opportunistic purge so the table never accumulates dead rows.
  await admin
    .from('phone_otp_codes')
    .delete()
    .or('expires_at.lt.now,consumed_at.not.is.null');

  const { data: recent, error: recentError } = await admin
    .from('phone_otp_codes')
    .select('created_at, consumed_at, expires_at')
    .eq('phone_e164', phone)
    .order('created_at', { ascending: false })
    .limit(MAX_PER_HOUR);

  if (recentError) {
    console.error('send-whatsapp-otp rate-limit lookup failed:', recentError);
    return json({ error: 'service_unavailable' }, 503);
  }

  const rows = recent ?? [];
  const now = Date.now();

  const live = rows.filter((row) => !row.consumed_at && Date.parse(row.expires_at) > now);
  if (live.length >= MAX_PER_HOUR) {
    return json({ error: 'Too many codes requested for this number. Try again later.' }, 429);
  }

  const latest = rows[0];
  if (latest && !latest.consumed_at) {
    const ageSeconds = (now - Date.parse(latest.created_at)) / 1000;
    if (ageSeconds < COOLDOWN_SECONDS) {
      const retryAfter = Math.ceil(COOLDOWN_SECONDS - ageSeconds);
      return json(
        { error: `Please wait ${retryAfter} seconds before requesting another code.`, retryAfter },
        429,
      );
    }
  }

  const code = generateOtp();
  const codeHash = await hashOtp(code);
  const expiresAt = new Date(now + OTP_TTL_SECONDS * 1000).toISOString();

  const { error: insertError } = await admin.from('phone_otp_codes').insert({
    phone_e164: phone,
    code_hash: codeHash,
    expires_at: expiresAt,
  });
  if (insertError) {
    console.error('send-whatsapp-otp insert failed:', insertError);
    return json({ error: 'service_unavailable' }, 503);
  }

  const delivery = await sendWhatsAppText(phone, otpMessage(code), code);
  if (!delivery.sent) {
    return json({ error: delivery.error }, 502);
  }

  return json({
    sent: true,
    expiresInSeconds: OTP_TTL_SECONDS,
    // Only returned when MOCK_WHATSAPP=true — lets the app be tested
    // locally without a Meta Cloud API account.
    ...(delivery.mock ? { devOtp: delivery.devOtp, mock: true } : {}),
  });
});
