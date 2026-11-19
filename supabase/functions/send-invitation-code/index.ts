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

  if (recentlySent(user.id)) {
    return json({ error: 'Too many invitations sent. Please wait before sending more.' }, 429);
  }

  let body: {
    senderPhone?: unknown;
    recipientPhone?: unknown;
    invitationCode?: unknown;
    senderName?: unknown;
    customMessage?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const senderPhone = normalizeE164(body.senderPhone);
  const recipientPhone = normalizeE164(body.recipientPhone);
  const code = typeof body.invitationCode === 'string' ? body.invitationCode.trim().toUpperCase() : '';
  const senderName = typeof body.senderName === 'string' ? body.senderName.trim().slice(0, 60) : '';
  const customMessage = typeof body.customMessage === 'string' ? body.customMessage.trim().slice(0, 500) : '';

  if (!senderPhone || !recipientPhone) return json({ error: 'Enter valid phone numbers.' }, 400);
  const isNumericCode = /^\d{6}$/.test(code);
  const isReferralCode = /^NSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(code);
  if (!isNumericCode && !isReferralCode) {
    return json({ error: 'Invitation codes must be 6 digits or format NSL-XXXX-XXXX.' }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // Query by referral_code or code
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
    console.error('send-invitation-code lookup failed:', lookupError);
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

  const by = senderName || 'A friend';
  const displayCode = row.referral_code || row.code || code;
  const message = customMessage || `Namaste! ${by} invited you to Nepal Sport League.\n\nYour referral coupon code is ${displayCode}.\n\nEnter this code during signup to join tournaments, find matches, and play sports across Nepal! It expires in ${expiresLabel(row.expires_at)}.`;

  const delivery = await sendWhatsAppText(recipientPhone, message);
  if (delivery.outcome !== 'sent') return json({ error: delivery.error }, 502);

  // Conditional update: if another request delivered it first, this update
  // matches no row and we do not report a second successful send.
  const { error: markError } = await admin
    .from('invitation_codes')
    .update({ delivered_at: new Date().toISOString(), recipient_phone: recipientPhone })
    .eq('id', row.id)
    .is('delivered_at', null);
  if (markError) console.error('send-invitation-code delivery stamp failed:', markError);

  return json({ sent: true, referralCode: displayCode });
});
