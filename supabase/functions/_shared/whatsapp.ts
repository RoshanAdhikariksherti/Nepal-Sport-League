// Shared helpers for WhatsApp-delivered OTPs and invitations.
// Delivery uses the Meta WhatsApp Cloud API; mock delivery is limited to local development.

// Inlined from src/lib/phone.ts so Edge Functions bundle cleanly inside supabase/functions/.
export function normalizeNepalMobile(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > 32 || !/^\+?[0-9]+(?:[ -][0-9]+)*$/.test(value)) return null;
  const compact = value.replace(/[ -]/g, '');
  if (/^9\d{9}$/.test(compact)) return `+977${compact}`;
  if (/^\+?9779\d{9}$/.test(compact)) return `+${compact.replace(/^\+/, '')}`;
  return null;
}

export const cors = {
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-csrf-token, x-requested-with',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'Retry-After',
  'Vary': 'Origin',
};

export function requestCors(request: Request): Record<string, string> | null {
  const origin = request.headers.get('origin');
  if (!origin) return { ...cors };
  const primary = Deno.env.get('ALLOWED_ORIGINS') ?? '';
  const secondary = Deno.env.get('WHATSAPP_ALLOWED_ORIGINS') ?? '';
  const allowed = `${primary},${secondary}`.split(',').map((value) => value.trim()).filter(Boolean);
  try {
    const url = new URL(origin);
    const local = isLocalDevelopment() && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== origin || (!local && (url.protocol !== 'https:' || !allowed.includes(origin)))) return null;
    return { ...cors, 'Access-Control-Allow-Origin': origin };
  } catch {
    return null;
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export const normalizeE164 = normalizeNepalMobile;

export function isValidE164(value: string): boolean {
  return normalizeNepalMobile(value) === value;
}

export function generateOtp(): string {
  const bytes = new Uint32Array(1);
  const ceiling = Math.floor(0x100000000 / 900000) * 900000;
  do {
    crypto.getRandomValues(bytes);
  } while (bytes[0] >= ceiling);
  return String(100000 + (bytes[0] % 900000));
}

export async function hashOtp(code: string): Promise<string> {
  const pepper = Deno.env.get('OTP_HASH_SECRET');
  if (!pepper || pepper.length < 32) {
    throw new Error('OTP_HASH_SECRET must be configured with at least 32 characters.');
  }
  const data = new TextEncoder().encode(`${code}.${pepper}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function otpFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const deadline = AbortSignal.timeout(10_000);
  const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
  return fetch(input, { ...init, signal });
}

export type SendResult =
  | { outcome: 'sent'; mock: boolean; devOtp?: string }
  | { outcome: 'failed'; error: string }
  | { outcome: 'unknown'; error: string };

export function isLocalDevelopment(): boolean {
  const environment = Deno.env.get('ENVIRONMENT');
  const nodeEnv = Deno.env.get('NODE_ENV');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  if (Deno.env.get('DENO_DEPLOYMENT_ID') || Deno.env.get('SB_REGION') || Deno.env.get('SB_EXECUTION_ID')
      || environment === 'production' || nodeEnv === 'production'
      || (environment !== 'development' && nodeEnv !== 'development') || !supabaseUrl) return false;

  try {
    return ['localhost', '127.0.0.1', '[::1]', 'kong'].includes(new URL(supabaseUrl).hostname);
  } catch {
    return false;
  }
}

export async function sendWhatsAppText(phoneE164: string, body: string, otp?: string): Promise<SendResult> {
  const mockEnabled = Deno.env.get('MOCK_WHATSAPP') === 'true';

  if (mockEnabled) {
    if (!isLocalDevelopment()) {
      console.error('MOCK_WHATSAPP is enabled outside local development.');
      return { outcome: 'failed', error: 'WhatsApp delivery is not configured on the server.' };
    }
    return { outcome: 'sent', mock: true, devOtp: otp };
  }

  const token = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
  const phoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneId) {
    return { outcome: 'failed', error: 'WhatsApp delivery is not configured on the server.' };
  }

  const to = phoneE164.replace(/^\+/, '');
  const otpTemplateName = Deno.env.get('WHATSAPP_OTP_TEMPLATE_NAME') ?? Deno.env.get('WHATSAPP_TEMPLATE_NAME');
  const inviteTemplateName = Deno.env.get('WHATSAPP_INVITE_TEMPLATE_NAME');
  const templateLang = Deno.env.get('WHATSAPP_TEMPLATE_LANG') ?? 'en';

  const payload = otp && otpTemplateName
    ? {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: otpTemplateName,
          language: { code: templateLang },
          components: [{ type: 'body', parameters: [{ type: 'text', text: otp }] }],
        },
      }
    : !otp && inviteTemplateName
      ? {
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: inviteTemplateName,
            language: { code: templateLang },
            components: [{ type: 'body', parameters: [{ type: 'text', text: body }] }],
          },
        }
      : { messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body } };

  let response: Response;
  try {
    response = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { outcome: 'unknown', error: 'WhatsApp delivery could not be confirmed. The code may still arrive; wait before requesting another.' };
  }

  if (!response.ok) {
    if (response.status >= 500 || response.status === 408 || response.status === 429) {
      return { outcome: 'unknown', error: 'WhatsApp delivery could not be confirmed. The code may still arrive; wait before requesting another.' };
    }
    void response.body?.cancel().catch(() => {});
    return { outcome: 'failed', error: 'WhatsApp delivery failed. Please try again later.' };
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    return { outcome: 'unknown', error: 'WhatsApp delivery could not be confirmed. The code may still arrive; wait before requesting another.' };
  }

  const messages = (result as { messages?: unknown })?.messages;
  if (!Array.isArray(messages) || !messages.some((message) => {
    const id = (message as { id?: unknown })?.id;
    return typeof id === 'string' && id.trim().length > 0;
  })) {
    return { outcome: 'unknown', error: 'WhatsApp delivery could not be confirmed. The code may still arrive; wait before requesting another.' };
  }

  return { outcome: 'sent', mock: false };
}

export function otpMessage(code: string): string {
  return `Your Nepal Sport League verification code is ${code}. It expires in 5 minutes. Never share this code.`;
}

export async function hashClientIp(ip: string): Promise<string> {
  const secret = Deno.env.get('OTP_HASH_SECRET');
  if (!secret || secret.length < 32) {
    throw new Error('OTP_HASH_SECRET must be configured with at least 32 characters.');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`otp-ip:${ip}.${secret}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function trustedClientIp(request: Request): string | null {
  if (isLocalDevelopment()) return '127.0.0.1';

  // The upstream must overwrite both headers; direct ingress cannot authenticate proxy metadata.
  const secret = Deno.env.get('OTP_TRUSTED_PROXY_SECRET');
  const suppliedSecret = request.headers.get('x-otp-proxy-secret');
  if (!secret || secret.length < 32 || !suppliedSecret || suppliedSecret.length !== secret.length) return null;
  let difference = 0;
  for (let i = 0; i < secret.length; i++) difference |= secret.charCodeAt(i) ^ suppliedSecret.charCodeAt(i);
  if (difference !== 0) return null;

  const connectingIp = request.headers.get('cf-connecting-ip');
  return connectingIp ? normalizeClientIp(connectingIp) : null;
}

function normalizeClientIp(value: string): string | null {
  const octets = value.split('.');
  if (octets.length === 4 && octets.every((octet) => /^(0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255)) {
    return value;
  }
  if (!value.includes(':') || !/^[a-f0-9:.]+$/i.test(value)) return null;
  try {
    return new URL(`http://[${value}]/`).hostname.slice(1, -1);
  } catch {
    return null;
  }
}
