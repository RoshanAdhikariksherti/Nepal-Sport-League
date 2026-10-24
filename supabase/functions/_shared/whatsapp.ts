// Shared helpers for WhatsApp-delivered OTPs and invitations.
// Delivery uses the Meta WhatsApp Cloud API; set MOCK_WHATSAPP=true to
// simulate sends during local development (the code is returned to the
// caller and logged instead of being delivered).

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

/** Normalise loose input (98XXXXXXXX, 97798..., +97798...) to E.164. */
export function normalizeE164(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    return /^\d{9,15}$/.test(digits) && !digits.startsWith('0') ? `+${digits}` : null;
  }

  const digits = trimmed.replace(/\D/g, '');
  // Bare Nepali mobile number.
  if (/^9\d{9}$/.test(digits)) return `+977${digits}`;
  // Nepali number with country code, no plus.
  if (/^9779\d{9}$/.test(digits)) return `+${digits}`;
  // Any other long national format — assume already national, reject leading zero.
  if (/^\d{10,14}$/.test(digits) && !digits.startsWith('0')) return `+${digits}`;
  return null;
}

export function isValidE164(value: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(value);
}

export function generateOtp(): string {
  // getRandomValues keeps the code cryptographically random in Deno.
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0] % 900000));
}

export async function hashOtp(code: string): Promise<string> {
  const pepper = Deno.env.get('OTP_HASH_SECRET') ?? '';
  const data = new TextEncoder().encode(`${code}.${pepper}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export type SendResult = { sent: true; mock: boolean; devOtp?: string } | { sent: false; error: string };

/**
 * Deliver a message over the WhatsApp Cloud API.
 * Requires WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID, or MOCK_WHATSAPP=true.
 */
export async function sendWhatsAppText(phoneE164: string, body: string, otp?: string): Promise<SendResult> {
  const isProd = Deno.env.get('ENVIRONMENT') === 'production' || Deno.env.get('NODE_ENV') === 'production';
  if (Deno.env.get('MOCK_WHATSAPP') === 'true' && !isProd) {
    console.warn(`[mock whatsapp] to=${phoneE164} body=${body}`);
    return { sent: true, mock: true, devOtp: otp };
  }

  const token = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
  const phoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneId) {
    return { sent: false, error: 'WhatsApp delivery is not configured on the server.' };
  }

  const to = phoneE164.replace(/^\+/, '');
  const templateName = Deno.env.get('WHATSAPP_TEMPLATE_NAME');

  // Pre-approved templates are required for the first message to a number.
  const payload = templateName
    ? {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: templateName,
          language: { code: Deno.env.get('WHATSAPP_TEMPLATE_LANG') ?? 'en' },
          components: otp
            ? [{ type: 'body', parameters: [{ type: 'text', text: otp }] }]
            : [],
        },
      }
    : { messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body } };

  const response = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const detail = await response.text();
    console.error('WhatsApp Cloud API rejected the message:', response.status, detail);
    return { sent: false, error: 'WhatsApp delivery failed. Please try again later.' };
  }

  return { sent: true, mock: false };
}

export function otpMessage(code: string): string {
  return `Your Nepal Sport League verification code is ${code}. It expires in 5 minutes. Never share this code.`;
}
