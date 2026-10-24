// Sends an invitation code over WhatsApp. The app inserts the code row first
// (authenticated), then calls this function to deliver it — we re-check the
// row server-side so the endpoint cannot be used to spam arbitrary numbers.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, normalizeE164, sendWhatsAppText } from '../_shared/whatsapp.ts';

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    console.error('send-invitation-code is missing service-role configuration.');
    return json({ error: 'service_unavailable' }, 503);
  }

  let body: { senderPhone?: unknown; recipientPhone?: unknown; invitationCode?: unknown; senderName?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const senderPhone = normalizeE164(body.senderPhone);
  const recipientPhone = normalizeE164(body.recipientPhone);
  const code = typeof body.invitationCode === 'string' ? body.invitationCode.trim() : '';
  const senderName = typeof body.senderName === 'string' ? body.senderName.trim().slice(0, 60) : '';

  if (!senderPhone || !recipientPhone) return json({ error: 'Enter valid phone numbers.' }, 400);
  if (!/^\d{6}$/.test(code)) return json({ error: 'Invitation codes are 6 digits.' }, 400);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const { data: row, error: lookupError } = await admin
    .from('invitation_codes')
    .select('id, sender_phone, recipient_phone, expires_at, used')
    .eq('code', code)
    .maybeSingle();

  if (lookupError) {
    console.error('send-invitation-code lookup failed:', lookupError);
    return json({ error: 'service_unavailable' }, 503);
  }
  if (!row || row.used || Date.parse(row.expires_at) <= Date.now()) {
    return json({ error: 'That invitation is no longer valid.' }, 400);
  }
  if (normalizeE164(row.recipient_phone) !== recipientPhone || normalizeE164(row.sender_phone) !== senderPhone) {
    return json({ error: 'Invitation details do not match.' }, 400);
  }

  const by = senderName || 'A friend';
  const message = `${by} invited you to Nepal Sport League.\n\nYour invitation code is ${code}.\n\nEnter it in the app to finish joining. It expires in 5 minutes.`;

  const delivery = await sendWhatsAppText(recipientPhone, message);
  if (!delivery.sent) return json({ error: delivery.error }, 502);

  await admin.from('invitation_codes').update({ delivered_at: new Date().toISOString() }).eq('id', row.id);

  return json({ sent: true });
});
