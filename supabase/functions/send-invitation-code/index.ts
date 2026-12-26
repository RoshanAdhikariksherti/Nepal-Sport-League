// Sends an invitation code over WhatsApp.
//
// The app inserts the invitation row first (authenticated), then calls this
// function to deliver it. The endpoint is deliberately strict because it holds
// the service-role key:
//   1. the caller must present a real user JWT (the publishable/anon key is not
//      enough) — verified against the auth server;
//   2. the invitation must belong to that user (created_by, or the legacy
//      sender-phone match for rows written before created_by existed);
//   3. the invitation must not have been delivered already, which also stops a
//      captured request from being replayed to spam the recipient;
//   4. per-user rate limiting caps abuse to a handful of sends per hour.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { requestCors, json as jsonResponse, normalizeE164, sendWhatsAppText } from '../_shared/whatsapp.ts';

function ownershipCandidates(user: { id: string; phone?: string | null; email?: string | null }): string[] {
  return [
    user.id,
    user.id.slice(0, 20),
    user.phone ?? '',
    user.email?.slice(0, 20) ?? '',
  ].filter(Boolean);
}

function expiresLabel(iso: string): string {
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 'soon';
  const hours = Math.round(ms / 3_600_000);
  if (hours >= 1) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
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
    console.error('send-invitation-code is missing server configuration.');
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

  let body: {
    senderPhone?: unknown;
    recipientPhone?: unknown;
    invitationCode?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const recipientPhone = normalizeE164(body.recipientPhone);
  const code = typeof body.invitationCode === 'string' ? body.invitationCode.trim().toUpperCase() : '';

  if (!recipientPhone) return json({ error: 'Enter a valid recipient phone number.' }, 400);
  const isNumericCode = /^\d{6}$/.test(code);
  const isReferralCode = /^NSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(code);
  if (!isNumericCode && !isReferralCode) {
    return json({ error: 'Invitation codes must be 6 digits or format NSL-XXXX-XXXX.' }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // Validate invitation existence, state, recipient, and ownership BEFORE burning quota.
  let query = admin
    .from('invitation_codes')
    .select('id, code, referral_code, sender_phone, recipient_phone, expires_at, used, delivered_at, created_by');

  if (isReferralCode) {
    query = query.or(`referral_code.eq.${code},code.eq.${code}`);
  } else {
    query = query.eq('code', code);
  }

  const { data: row, error: lookupError } = await query.maybeSingle();

  if (lookupError) {
    console.error('send-invitation-code lookup failed:', lookupError.code ?? 'unknown');
    return json({ error: 'service_unavailable' }, 503);
  }

  // One generic response for every "not deliverable" case so the endpoint cannot
  // be used to probe which invitation codes exist.
  const invalid = () => json({ error: 'That invitation is no longer valid.' }, 400);
  if (!row || row.used || row.delivered_at || Date.parse(row.expires_at) <= Date.now()) return invalid();

  if (row.recipient_phone && normalizeE164(row.recipient_phone) && normalizeE164(row.recipient_phone) !== recipientPhone) {
    return invalid();
  }

  const ownsInvitation = row.created_by
    ? row.created_by === user.id
    : ownershipCandidates(user).includes(String(row.sender_phone ?? ''));
  if (!ownsInvitation) return invalid();

  // Only consume quota AFTER validating the caller owns a deliverable invitation.
  const { error: quotaError } = await asUser.rpc('claim_invitation_delivery_quota');
  if (quotaError) {
    if (quotaError.code === 'PT429' || quotaError.message === 'rate_limited') {
      return json({ error: 'Too many invitations sent. Please wait before sending more.' }, 429);
    }
    console.error('send-invitation-code quota claim failed:', quotaError.code ?? 'unknown');
    return json({ error: 'service_unavailable' }, 503);
  }

  // Load verified sender display name server-side (ignore any client senderName / customMessage).
  const { data: profile } = await admin
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle();
  const by = (profile?.display_name as string | null)?.trim().slice(0, 60) || 'A friend';

  // Reserve delivery atomically before calling WhatsApp; reclaim stale locks older than 5 minutes.
  const claimToken = crypto.randomUUID();
  const claimedAt = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data: claim, error: claimError } = await admin
    .from('invitation_codes')
    .update({ delivery_claim_token: claimToken, delivery_claimed_at: claimedAt })
    .eq('id', row.id)
    .is('delivered_at', null)
    .or(`delivery_claim_token.is.null,delivery_claimed_at.lt.${staleBefore}`)
    .select('id')
    .maybeSingle();

  if (claimError) {
    console.error('send-invitation-code delivery claim failed:', claimError.code ?? 'unknown');
    return json({ error: 'service_unavailable' }, 503);
  }
  if (!claim) return invalid();

  const displayCode = row.referral_code || row.code || code;
  const message = `Namaste! ${by} invited you to Nepal Sport League.\n\nYour referral coupon code is ${displayCode}.\n\nEnter this code during signup to join tournaments, find matches, and play sports across Nepal! It expires in ${expiresLabel(row.expires_at)}.`;

  const delivery = await sendWhatsAppText(recipientPhone, message);
  if (delivery.outcome !== 'sent') {
    // Only a definite provider rejection is safe to retry immediately. An unknown result
    // keeps its lease token until the 5-minute lease expires to prevent duplicate sends.
    if (delivery.outcome === 'failed') {
      const { error: releaseError } = await admin
        .from('invitation_codes')
        .update({ delivery_claim_token: null, delivery_claimed_at: null })
        .eq('id', row.id)
        .eq('delivery_claim_token', claimToken)
        .select('id')
        .maybeSingle();
      if (releaseError) console.error('send-invitation-code claim release failed:', releaseError.code ?? 'unknown');
    }
    return json({ error: delivery.error }, 502);
  }

  const { data: marked, error: markError } = await admin
    .from('invitation_codes')
    .update({
      delivered_at: new Date().toISOString(),
      recipient_phone: recipientPhone,
      delivery_claim_token: null,
      delivery_claimed_at: null,
    })
    .eq('id', row.id)
    .eq('delivery_claim_token', claimToken)
    .select('id')
    .maybeSingle();
  if (markError || !marked) {
    console.error('send-invitation-code delivery stamp failed:', markError?.code ?? 'claim was not held');
    return json({ error: 'Delivery could not be recorded. Please wait before retrying.' }, 502);
  }

  return json({ sent: true, referralCode: displayCode });
});
