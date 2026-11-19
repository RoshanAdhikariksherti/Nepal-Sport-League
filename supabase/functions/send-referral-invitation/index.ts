// Sends a referral invitation over WhatsApp.
//
// The caller provides only the recipient's phone number. The function:
//   1. authenticates the caller via JWT (not just the anon key);
//   2. looks up the caller's display name from the profiles table;
//   3. calls the create_referral_invitation RPC to generate a referral code;
//   4. composes and sends a WhatsApp message with the referral code;
//   5. marks the invitation as delivered.
//
// Rate-limited to MAX_SENDS_PER_HOUR per authenticated user.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { requestCors, json as jsonResponse, normalizeE164, sendWhatsAppText } from '../_shared/whatsapp.ts';

const MAX_SENDS_PER_HOUR = 10;
const sendLog = new Map<string, number[]>();

function recentlySent(userId: string): boolean {
  const now = Date.now();
  const timestamps = (sendLog.get(userId) ?? []).filter((at) => now - at < 3_600_000);
  if (timestamps.length >= MAX_SENDS_PER_HOUR) {
    sendLog.set(userId, timestamps);
    return true;
  }
  timestamps.push(now);
  sendLog.set(userId, timestamps);
  return false;
}

Deno.serve(async (request) => {
  const corsHeaders = requestCors(request);
  if (!corsHeaders) return jsonResponse({ error: 'origin_not_allowed' }, 403);
  const json = (body: unknown, status = 200) => jsonResponse(body, status, corsHeaders);
  if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !serviceKey || !anonKey) {
    console.error('send-referral-invitation is missing server configuration.');
    return json({ error: 'service_unavailable' }, 503);
  }

  const authorization = request.headers.get('Authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) return json({ error: 'unauthenticated' }, 401);

  // Resolve the caller from their JWT. The anon/publishable key also passes the
  // platform JWT check, so this explicit lookup is what actually authenticates.
  const asUser = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  const user = userData.user;
  if (userError || !user) return json({ error: 'unauthenticated' }, 401);

  if (recentlySent(user.id)) {
    return json({ error: 'Too many invitations sent. Please wait before sending more.' }, 429);
  }

  let body: { recipientPhone?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const recipientPhone = normalizeE164(body.recipientPhone);
  if (!recipientPhone) return json({ error: 'Enter a valid phone number.' }, 400);

  // --- Look up the caller's display name ---
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    console.error('send-referral-invitation profile lookup failed:', profileError);
    return json({ error: 'service_unavailable' }, 503);
  }

  const senderName = (profile?.display_name as string | null)?.trim().slice(0, 60) || 'A friend';

  // --- Create the referral invitation via RPC (runs as the authenticated user) ---
  const { data: rpcResult, error: rpcError } = await asUser.rpc('create_referral_invitation', {
    p_recipient_phone: recipientPhone,
  });

  if (rpcError) {
    console.error('send-referral-invitation RPC failed:', rpcError);
    // Surface user-facing constraint messages when possible.
    const msg = typeof rpcError.message === 'string' && rpcError.message.length > 0
      ? rpcError.message
      : 'Could not create referral invitation.';
    return json({ error: msg }, 400);
  }

  const referralCode: string = rpcResult?.referral_code ?? rpcResult?.referralCode ?? '';
  const invitationId: string | null = rpcResult?.id ?? rpcResult?.invitation_id ?? null;

  if (!referralCode) {
    console.error('send-referral-invitation RPC returned no referral_code:', rpcResult);
    return json({ error: 'Could not generate referral code.' }, 500);
  }

  // --- Compose and send the WhatsApp message ---
  const message = [
    `🏏 ${senderName} has invited you to Nepal Sport League!`,
    '',
    'Use this referral code to sign up and earn rewards:',
    `📋 ${referralCode}`,
    '',
    'Download the app and enter this code during signup.',
    'Code expires in 7 days.',
  ].join('\n');

  const delivery = await sendWhatsAppText(recipientPhone, message);
  if (delivery.outcome !== 'sent') return json({ error: delivery.error }, 502);

  // --- Mark the invitation as delivered ---
  if (invitationId) {
    const { error: markError } = await admin
      .from('invitation_codes')
      .update({ delivered_at: new Date().toISOString() })
      .eq('id', invitationId)
      .is('delivered_at', null);
    if (markError) console.error('send-referral-invitation delivery stamp failed:', markError);
  }

  return json({ sent: true, referralCode });
});
