// Sends a one-time welcome message to the authenticated, auto-confirmed user.
// The Resend credential stays in Edge Function secrets, never in the app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { jsonResponse, requestCors } from '../_shared/security.ts';

function escapeHtml(value: string) {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return value.replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

Deno.serve(async (request) => {
  const cors = requestCors(request, 'POST, OPTIONS');
  if (!cors) return jsonResponse({ error: 'origin_not_allowed' }, 403);
  const json = (body: unknown, status = 200) => jsonResponse(body, status, cors);

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'unauthenticated' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('WELCOME_EMAIL_FROM');
  if (!supabaseUrl || !anonKey || !serviceKey || !resendKey || !from) {
    console.error('Welcome email function is missing required server configuration.');
    return json({ error: 'email_service_not_configured' }, 503);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userClient.auth.getUser();
  const user = data.user;
  if (error || !user?.email) return json({ error: 'unauthenticated' }, 401);
  if (/@nsl\.phone$/i.test(user.email)) return json({ sent: false, skipped: 'phone_account' });
  if (!user.email_confirmed_at) return json({ error: 'email_not_auto_confirmed' }, 409);

  // Atomically claim one-time welcome email & enforce per-user rate limit.
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: claimData, error: claimError } = await admin.rpc('claim_welcome_email', {
    p_user_id: user.id,
  });
  if (claimError) {
    if (claimError.code === 'PT429' || claimError.message === 'rate_limited') {
      return json({ error: 'rate_limited' }, 429);
    }
    console.error('Welcome email claim RPC failed.');
    return json({ error: 'email_service_unavailable' }, 503);
  }
  const claimStatus = typeof claimData === 'string' ? claimData : (claimData as { status?: string } | null)?.status;
  if (claimStatus === 'already_sent') {
    return json({ sent: false, alreadySent: true });
  }
  if (claimStatus === 'rate_limited') {
    return json({ error: 'rate_limited' }, 429);
  }

  const releaseClaim = async () => {
    const { error: relErr } = await admin.rpc('release_welcome_email_claim', { p_user_id: user.id });
    if (relErr) console.error('Welcome email claim release failed.');
  };

  const safeName = escapeHtml(String(user.user_metadata?.display_name ?? user.user_metadata?.full_name ?? ''));
  const greeting = safeName ? `Hi ${safeName},` : 'Welcome,';
  let response: Response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [user.email],
        subject: 'Your Nepal Sport League account is ready',
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#163326"><h1>Welcome to Nepal Sport League</h1><p>${greeting}</p><p>Your account was created successfully and your email is verified. You can now log in and find your next match.</p><p>— Nepal Sport League</p></div>`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    await releaseClaim();
    console.error('Email provider request failed or timed out.');
    return json({ error: 'email_delivery_failed' }, 502);
  }

  if (!response.ok) {
    // Provider response bodies can echo recipient or account data; keep them
    // out of edge logs and expose only the generic delivery failure.
    void response.body?.cancel().catch(() => {});
    await releaseClaim();
    console.error('Email provider rejected the welcome email:', response.status);
    return json({ error: 'email_delivery_failed' }, 502);
  }

  return json({ sent: true });
});
