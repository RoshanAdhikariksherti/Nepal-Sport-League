/**
 * NSL — WhatsApp OTP proxy (Cloudflare Worker)
 * -----------------------------------------------------------------------------
 * WHY: `send-whatsapp-otp` and `verify-whatsapp-otp` require a trusted client IP
 * for per-IP rate limiting / anti-abuse. They call trustedClientIp() and return
 * 503 unless the request carries:
 *   - `x-otp-proxy-secret`: equal to the function's OTP_TRUSTED_PROXY_SECRET
 *   - `cf-connecting-ip`  : the real client IP (IPv4/IPv6)
 * The mobile/web client cannot hold that secret safely, so this Worker sits in
 * front: the app calls the Worker, and the Worker forwards to Supabase with
 * those two headers injected. Cloudflare guarantees `cf-connecting-ip` on the
 * inbound request (clients cannot spoof it — CF overwrites it).
 *
 * This Worker is NOT an open proxy: it only relays the two allowlisted OTP
 * endpoints to one fixed Supabase host.
 *
 * Deploy: see proxy/README.md. Required config:
 *   vars   : SUPABASE_FUNCTIONS_URL  (e.g. https://<ref>.supabase.co)
 *            ALLOWED_ORIGINS         (comma-separated https origins, for web CORS)
 *   secret : OTP_TRUSTED_PROXY_SECRET  (MUST equal the value set via
 *            `supabase secrets set OTP_TRUSTED_PROXY_SECRET=...`)
 */

const OTP_FUNCTIONS = new Set(['send-whatsapp-otp', 'verify-whatsapp-otp']);

function corsHeaders(origin, allowed) {
  const headers = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'authorization, apikey, content-type, x-client-info, x-csrf-token, x-requested-with',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

const MAX_BODY_BYTES = 4096;

function bad(status, message, extraHeaders = {}) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

export default {
  async fetch(request, env) {
    const target = new URL(request.url);
    const match = target.pathname.match(/^\/functions\/v1\/([a-z0-9-]+)\/?$/i);
    const fnName = match ? match[1] : '';

    const allowedOrigins = (env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const origin = request.headers.get('origin');
    const cHeaders = corsHeaders(origin, allowedOrigins);

    // Only the two OTP functions, nothing else.
    if (!OTP_FUNCTIONS.has(fnName)) return bad(404, 'not_found', cHeaders);

    // Answer browser preflight here; the edge function only accepts POST.
    if (request.method === 'OPTIONS') {
      if (origin && !allowedOrigins.includes(origin)) return bad(403, 'origin_not_allowed');
      return new Response(null, { status: 204, headers: cHeaders });
    }
    if (request.method !== 'POST') return bad(405, 'method_not_allowed', cHeaders);

    // Reject disallowed browser origins before proxying upstream.
    if (origin && !allowedOrigins.includes(origin)) {
      return bad(403, 'origin_not_allowed');
    }

    // Config guards.
    if (!env.SUPABASE_FUNCTIONS_URL || !env.OTP_TRUSTED_PROXY_SECRET) {
      return bad(500, 'proxy_misconfigured', cHeaders);
    }
    if (env.OTP_TRUSTED_PROXY_SECRET.length < 32) {
      return bad(500, 'proxy_secret_too_short', cHeaders);
    }

    // Require Cloudflare-attested client IP (no spoofable x-forwarded-for fallback).
    const clientIp = request.headers.get('cf-connecting-ip')?.trim();
    if (!clientIp) return bad(502, 'missing_client_ip', cHeaders);

    // Enforce small JSON body cap.
    const declaredLen = Number(request.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
      return bad(413, 'payload_too_large', cHeaders);
    }
    let bodyText;
    try {
      bodyText = await request.text();
    } catch {
      return bad(400, 'invalid_body', cHeaders);
    }
    if (new TextEncoder().encode(bodyText).byteLength > MAX_BODY_BYTES) {
      return bad(413, 'payload_too_large', cHeaders);
    }

    // Build the upstream request: same path, forwarded body + auth/apikey,
    // with the two trusted headers injected. Never forward hop-by-hop headers.
    const upstreamUrl = `${env.SUPABASE_FUNCTIONS_URL.replace(/\/$/, '')}/functions/v1/${fnName}`;

    const fwdHeaders = new Headers();
    for (const [key, value] of request.headers.entries()) {
      const k = key.toLowerCase();
      if (['host', 'cf-connecting-ip', 'x-otp-proxy-secret', 'content-length', 'connection'].includes(k)) continue;
      fwdHeaders.set(key, value);
    }
    fwdHeaders.set('cf-connecting-ip', clientIp);
    fwdHeaders.set('x-otp-proxy-secret', env.OTP_TRUSTED_PROXY_SECRET);

    let upstreamResponse;
    try {
      upstreamResponse = await fetch(upstreamUrl, {
        method: 'POST',
        headers: fwdHeaders,
        body: bodyText,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      return bad(502, 'upstream_unreachable', cHeaders);
    }

    // Pass the function's body/status through, and merge CORS headers so the
    // browser accepts the response (the function adds its own CORS too).
    const outHeaders = new Headers(upstreamResponse.headers);
    for (const [k, v] of Object.entries(cHeaders)) outHeaders.set(k, v);

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: outHeaders,
    });
  },
};
