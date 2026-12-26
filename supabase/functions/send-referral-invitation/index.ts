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

  let body: { recipientPhone?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const recipientPhone = normalizeE164(body.recipientPhone);
  if (!recipientPhone) return json({ error: 'Enter a valid phone number.' }, 400);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // --- Create/validate the referral invitation BEFORE burning delivery quota ---
  const { data: rpcResult, error: rpcError } = await asUser.rpc('create_referral_invitation', {
    p_recipient_phone: recipientPhone,
  });

  if (rpcError) {
    console.error('send-referral-invitation RPC failed:', rpcError.code ?? 'unknown');
    if (rpcError.code === 'PT429' || rpcError.message?.includes('rate_limited')) {
      return json({ error: 'Too many invitations sent. Please wait before sending more.' }, 429);
    }
    if (rpcError.message?.includes('self_invitation_forbidden')) {
      return json({ error: 'You cannot invite your own phone number.' }, 400);
    }
    if (rpcError.message?.includes('invalid_phone')) {
      return json({ error: 'Enter a valid phone number.' }, 400);
    }
    return json({ error: 'Could not create referral invitation.' }, 400);
  }

  const referralCode: string = rpcResult?.referral_code ?? rpcResult?.referralCode ?? '';
  const invitationId: string | null = rpcResult?.id ?? rpcResult?.invitation_id ?? null;

  if (!referralCode || !invitationId) {
    console.error('send-referral-invitation RPC returned no referral_code.');
    return json({ error: 'Could not generate referral code.' }, 500);
  }

  // Only consume delivery quota AFTER validation & invitation creation succeed.
  const { error: quotaError } = await asUser.rpc('claim_invitation_delivery_quota');
  if (quotaError) {
    if (quotaError.code === 'PT429' || quotaError.message === 'rate_limited') {
      return json({ error: 'Too many invitations sent. Please wait before sending more.' }, 429);
    }
    console.error('send-referral-invitation quota claim failed:', quotaError.code ?? 'unknown');
    return json({ error: 'service_unavailable' }, 503);
  }

  // --- Look up the caller's display name server-side ---
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    console.error('send-referral-invitation profile lookup failed:', profileError.code ?? 'unknown');
    return json({ error: 'service_unavailable' }, 503);
  }

  const senderName = (profile?.display_name as string | null)?.trim().slice(0, 60) || 'A friend';

  // Claim before sending; reclaim stale locks older than 5 minutes.
  const claimToken = crypto.randomUUID();
  const claimedAt = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data: claim, error: claimError } = await admin
    .from('invitation_codes')
    .update({ delivery_claim_token: claimToken, delivery_claimed_at: claimedAt })
    .eq('id', invitationId)
    .or(`delivery_claim_token.is.null,delivery_claimed_at.lt.${staleBefore}`)
    .select('id')
    .maybeSingle();

  if (claimError) {
    console.error('send-referral-invitation delivery claim failed:', claimError.code ?? 'unknown');
    return json({ error: 'service_unavailable' }, 503);
  }
  if (!claim) return json({ error: 'Invitation delivery is already in progress.' }, 409);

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
  if (delivery.outcome !== 'sent') {
    if (delivery.outcome === 'failed') {
      const { error: releaseError } = await admin
        .from('invitation_codes')
        .update({ delivery_claim_token: null, delivery_claimed_at: null })
        .eq('id', invitationId)
        .eq('delivery_claim_token', claimToken)
        .select('id')
        .maybeSingle();
      if (releaseError) console.error('send-referral-invitation claim release failed:', releaseError.code ?? 'unknown');
    }
    return json({ error: delivery.error }, 502);
  }

  // --- Mark the invitation as delivered ---
  const { data: marked, error: markError } = await admin
    .from('invitation_codes')
    .update({ delivered_at: new Date().toISOString(), delivery_claim_token: null, delivery_claimed_at: null })
    .eq('id', invitationId)
    .eq('delivery_claim_token', claimToken)
    .select('id')
    .maybeSingle();
  if (markError || !marked) {
    console.error('send-referral-invitation delivery stamp failed:', markError?.code ?? 'claim was not held');
    return json({ error: 'Delivery could not be recorded. Please wait before retrying.' }, 502);
  }

  return json({ sent: true, referralCode });
});
