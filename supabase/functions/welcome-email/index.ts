// Sends a one-time welcome message to the authenticated, auto-confirmed user.
// The Resend credential stays in Edge Function secrets, never in the app.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-csrf-token, x-requested-with',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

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
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'unauthenticated' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('WELCOME_EMAIL_FROM');
  if (!supabaseUrl || !anonKey || !resendKey || !from) {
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
  if (!user.email_confirmed_at) return json({ error: 'email_not_auto_confirmed' }, 409);

  const safeName = escapeHtml(String(user.user_metadata?.full_name ?? ''));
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
    console.error('Email provider request failed or timed out.');
    return json({ error: 'email_delivery_failed' }, 502);
  }

  if (!response.ok) {
    // Provider response bodies can echo recipient or account data; keep them
    // out of edge logs and expose only the generic delivery failure.
    console.error('Email provider rejected the welcome email:', response.status);
    return json({ error: 'email_delivery_failed' }, 502);
  }

  return json({ sent: true });
});
