// Provider-independent ground booking payment verification webhook.
// Real provider-specific verification (e.g. eSewa / Khalti server-to-server API
// and signature format) plugs into PROVIDER_ADAPTERS once a provider is chosen.
//
// Security controls enforced here:
//   1. POST-only + fail-closed when required secrets are missing.
//   2. Request body size limit (16 KiB) to prevent payload exhaustion.
//   3. Provider adapter registry (default: hmac_generic using HMAC-SHA256 + timing-safe compare).
//   4. Optional replay protection via x-payment-timestamp (±300s window; required when
//      REQUIRE_WEBHOOK_TIMESTAMP=true).
//   5. Strict payload validation (positive finite amount, NPR currency, UUID, ref length).
//   6. Redaction of sensitive keys & size cap on raw_meta before persistence.
//   7. Delegates atomic amount check, expiry check & status-aware idempotency to
//      public.verify_ground_booking_payment (service_role only).

import { createClient } from 'npm:@supabase/supabase-js@2';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDER_RE = /^[a-z0-9_-]{2,40}$/i;
const MAX_BODY_BYTES = 16_384;
const MAX_META_BYTES = 4_096;
const MAX_CLOCK_SKEW_SECONDS = 300;
const SENSITIVE_META_KEYS = new Set([
  'password',
  'secret',
  'token',
  'access_token',
  'refresh_token',
  'authorization',
  'api_key',
  'apikey',
  'card_number',
  'pan',
  'cvv',
  'cvc',
  'pin',
  'signature',
]);

type VerifiedWebhookEvent = {
  bookingId: string;
  provider: string;
  externalRef: string;
  amountNpr: number;
  currency: string;
  rawMeta: Record<string, unknown>;
};

type PaymentVerificationAdapter = {
  name: string;
  verifyAndParse(req: Request, rawBody: string, secret: string, requireTimestamp: boolean): Promise<
    | { ok: true; event: VerifiedWebhookEvent }
    | { ok: false; status: number; error: string }
  >;
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left.length !== right.length || left.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

async function computeHmacSha256Hex(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function sanitizeMeta(value: unknown, depth = 0): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 2) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_META_KEYS.has(k.trim().toLowerCase())) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeMeta(v, depth + 1);
    } else if (
      v === null ||
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean'
    ) {
      out[k] = v;
    }
  }
  return out;
}

function normalizeMeta(raw: unknown): Record<string, unknown> {
  const sanitized = sanitizeMeta(raw);
  const encoded = new TextEncoder().encode(JSON.stringify(sanitized));
  return encoded.byteLength <= MAX_META_BYTES ? sanitized : {};
}

function parseTimestampSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{10,13}$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return trimmed.length === 13 ? Math.floor(num / 1000) : num;
}

const hmacGenericAdapter: PaymentVerificationAdapter = {
  name: 'hmac_generic',
  async verifyAndParse(req, rawBody, secret, requireTimestamp) {
    const signature = req.headers.get('x-payment-signature') ?? '';
    if (!signature) return { ok: false, status: 401, error: 'unauthorized' };

    const timestampHeader = req.headers.get('x-payment-timestamp')?.trim() ?? '';
    let signedPayload = rawBody;
    if (requireTimestamp && !timestampHeader) {
      return { ok: false, status: 401, error: 'missing_timestamp' };
    }
    if (timestampHeader) {
      const tsSeconds = parseTimestampSeconds(timestampHeader);
      if (tsSeconds === null) return { ok: false, status: 401, error: 'invalid_timestamp' };
      const nowSeconds = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSeconds - tsSeconds) > MAX_CLOCK_SKEW_SECONDS) {
        return { ok: false, status: 401, error: 'replay_detected' };
      }
      signedPayload = `${timestampHeader}.${rawBody}`;
    }

    const expected = await computeHmacSha256Hex(secret, signedPayload);
    if (!timingSafeEqualHex(signature, expected)) {
      return { ok: false, status: 401, error: 'invalid_signature' };
    }

    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, status: 400, error: 'invalid_json' };
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return { ok: false, status: 400, error: 'invalid_json' };
    }

    const bookingId = typeof body.booking_id === 'string' ? body.booking_id.trim() : '';
    const provider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    const externalRef = typeof body.external_ref === 'string' ? body.external_ref.trim() : '';
    const amountNpr = typeof body.amount_npr === 'number' ? body.amount_npr : Number(body.amount_npr);
    const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : 'NPR';
    const rawMeta = normalizeMeta(body.raw_meta);

    if (!UUID_RE.test(bookingId)) return { ok: false, status: 400, error: 'invalid_booking_id' };
    if (!PROVIDER_RE.test(provider)) return { ok: false, status: 400, error: 'invalid_provider' };
    if (externalRef.length < 3 || externalRef.length > 128) return { ok: false, status: 400, error: 'invalid_external_ref' };
    if (!Number.isFinite(amountNpr) || amountNpr <= 0) return { ok: false, status: 400, error: 'invalid_amount' };
    if (currency !== 'NPR') return { ok: false, status: 400, error: 'invalid_currency' };

    return {
      ok: true,
      event: { bookingId, provider, externalRef, amountNpr, currency, rawMeta },
    };
  },
};

export const PROVIDER_ADAPTERS: Record<string, PaymentVerificationAdapter> = {
  hmac_generic: hmacGenericAdapter,
};

export async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return json(405, { error: 'method_not_allowed' });
  }

  // P0-04 launch guard: fail closed until a real eSewa/Khalti integration is
  // completed, tested, and explicitly enabled via PAYMENTS_ENABLED=true.
  const paymentsEnabled = Deno.env.get('PAYMENTS_ENABLED')?.trim().toLowerCase() === 'true';
  if (!paymentsEnabled) {
    return json(503, { error: 'payments_disabled' });
  }

  const webhookSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET')?.trim();
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  const requireTimestamp = Deno.env.get('REQUIRE_WEBHOOK_TIMESTAMP')?.trim().toLowerCase() === 'true';
  const adapterKey = (Deno.env.get('ACTIVE_PAYMENT_PROVIDER')?.trim().toLowerCase() || 'hmac_generic');

  if (!webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return json(503, { error: 'service_not_configured' });
  }

  const adapter = PROVIDER_ADAPTERS[adapterKey];
  if (!adapter) {
    return json(501, { error: 'provider_adapter_not_configured' });
  }

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_BODY_BYTES) {
      return json(413, { error: 'payload_too_large' });
    }
  }

  const rawBody = await req.text();
  if (!rawBody) {
    return json(401, { error: 'unauthorized' });
  }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return json(413, { error: 'payload_too_large' });
  }

  const parsed = await adapter.verifyAndParse(req, rawBody, webhookSecret, requireTimestamp);
  if (!parsed.ok) {
    return json(parsed.status, { error: parsed.error });
  }

  const { bookingId, provider, externalRef, amountNpr, currency, rawMeta } = parsed.event;

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.rpc('verify_ground_booking_payment', {
    p_booking_id: bookingId,
    p_provider: provider,
    p_external_ref: externalRef,
    p_amount_npr: amountNpr,
    p_raw_meta: rawMeta,
    p_currency: currency,
  });

  if (error) {
    return json(500, { error: 'verification_failed' });
  }

  if (data === 'needs_reconciliation') {
    return json(202, { ok: true, result: data });
  }
  if (data === 'amount_mismatch' || data === 'failed') {
    return json(422, { ok: false, error: data, result: data });
  }
  if (data === 'reference_conflict') {
    return json(409, { ok: false, error: 'reference_conflict', result: data });
  }

  return json(200, { ok: true, result: data });
}

Deno.serve(handler);
