// Sends a 6-digit OTP to a phone number over WhatsApp.
// Pre-auth endpoint: called before a session exists, so verify_jwt is off and
// rate limiting + validation happen here. The code itself is stored hashed in
// public.phone_otp_codes (service-role only).
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  requestCors,
  generateOtp,
  hashClientIp,
  hashOtp,
  json as jsonResponse,
  normalizeE164,
  otpMessage,
  otpFetch,
  sendWhatsAppText,
  trustedClientIp,
  isLocalDevelopment,
} from '../_shared/whatsapp.ts';

const OTP_TTL_SECONDS = 300;

Deno.serve(async (request) => {
  const corsHeaders = requestCors(request);
  if (!corsHeaders) return jsonResponse({ error: 'origin_not_allowed' }, 403);
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => jsonResponse(body, status, { ...corsHeaders, ...headers });
  if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (Deno.env.get('MOCK_WHATSAPP') === 'true' && !isLocalDevelopment()) {
    console.error('MOCK_WHATSAPP is enabled outside local development.');
    return json({ error: 'service_unavailable' }, 503);
  }

  if (Deno.env.get('MOCK_WHATSAPP') !== 'true'
      && (!Deno.env.get('WHATSAPP_ACCESS_TOKEN') || !Deno.env.get('WHATSAPP_PHONE_NUMBER_ID'))) {
    console.error('send-whatsapp-otp is missing WhatsApp configuration.');
    return json({ error: 'service_unavailable' }, 503);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    console.error('send-whatsapp-otp is missing service-role configuration.');
    return json({ error: 'service_unavailable' }, 503);
  }

  let body: { phone?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const phone = normalizeE164(body?.phone);
  if (!phone) return json({ error: 'Enter a valid mobile number.' }, 400);

  const clientIp = trustedClientIp(request);
  if (!clientIp) return json({ error: 'service_unavailable' }, 503);

  let ipHash: string;
  let codeHash: string;
  const code = generateOtp();
  try {
    [ipHash, codeHash] = await Promise.all([hashClientIp(clientIp), hashOtp(code)]);
  } catch {
    console.error('send-whatsapp-otp hashing configuration is invalid.');
    return json({ error: 'service_unavailable' }, 503);
  }

  try {
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: otpFetch } });
  const { data: reservation, error: reservationError } = await admin.rpc('reserve_phone_otp_with_ip', {
    p_phone_e164: phone,
    p_code_hash: codeHash,
    p_ip_hash: ipHash,
    p_ttl_seconds: OTP_TTL_SECONDS,
  });

  if (reservationError) {
    console.error('send-whatsapp-otp reservation failed.');
    return json({ error: 'service_unavailable' }, 503);
  }

  const reservationResult = Array.isArray(reservation) ? reservation[0] : reservation;
  if (!reservationResult?.reserved || !reservationResult.reservation_id) {
    if (reservationResult?.reason === 'ip_rate_limit') {
      return json({ error: 'Too many requests from this network. Try again later.' }, 429, {
        'Retry-After': String(Math.max(1, Number(reservationResult.retry_after ?? 3600))),
      });
    }
    if (reservationResult?.reason === 'rate_limit') {
      return json({ error: 'Too many codes requested for this number. Try again later.' }, 429, {
        'Retry-After': String(reservationResult.retry_after),
      });
    }
    if (reservationResult?.reason !== 'cooldown') return json({ error: 'service_unavailable' }, 503);
    const retryAfter = Math.max(1, Number(reservationResult.retry_after));
    return json(
      { error: `Please wait ${retryAfter} seconds before requesting another code.`, retryAfter },
      429,
      { 'Retry-After': String(retryAfter) },
    );
  }

  let delivery;
  try {
    delivery = await sendWhatsAppText(phone, otpMessage(code), code);
  } catch {
    delivery = {
      outcome: 'unknown' as const,
      error: 'WhatsApp delivery could not be confirmed. The code may still arrive; wait before requesting another.',
    };
  }

  const { data: finalized, error: deliveryStateError } = await admin.rpc('finish_phone_otp_delivery', {
    p_reservation_id: reservationResult.reservation_id,
    p_outcome: delivery.outcome,
  });
  if (deliveryStateError || finalized !== true) {
    console.error('send-whatsapp-otp delivery status update failed.');
    return json({ error: 'service_unavailable' }, 503);
  }

  if (delivery.outcome !== 'sent') return json({ error: delivery.error }, 502);

  return json({
    sent: true,
    expiresInSeconds: OTP_TTL_SECONDS,
    ...(delivery.mock && isLocalDevelopment() ? { devOtp: delivery.devOtp, mock: true } : {}),
  });
  } catch {
    console.error('send-whatsapp-otp could not complete delivery.');
    return json({ error: 'Delivery could not be confirmed. The code may still arrive; wait before requesting another.' }, 503);
  }
});
