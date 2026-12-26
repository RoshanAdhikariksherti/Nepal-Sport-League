// Shared security primitives for authenticated Supabase Edge Functions:
//   1. Strict origin allowlist CORS (no wildcard `*` on authenticated endpoints).
//   2. Server-side step-up re-authentication for sensitive account actions
//      (export-account-data, delete-account) via recent sign-in window or
//      server-verified password confirmation.

const BASE_ALLOWED_HEADERS =
  'authorization, apikey, content-type, x-client-info, x-csrf-token, x-requested-with';

export const DEFAULT_STEP_UP_MAX_AGE_SECONDS = 900; // 15 minutes

export function isLocalDevelopment(): boolean {
  const environment = Deno.env.get('ENVIRONMENT');
  const nodeEnv = Deno.env.get('NODE_ENV');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  if (
    Deno.env.get('DENO_DEPLOYMENT_ID') ||
    Deno.env.get('SB_REGION') ||
    Deno.env.get('SB_EXECUTION_ID') ||
    environment === 'production' ||
    nodeEnv === 'production' ||
    (environment !== 'development' && nodeEnv !== 'development') ||
    !supabaseUrl
  ) {
    return false;
  }

  try {
    return ['localhost', '127.0.0.1', '[::1]', 'kong'].includes(new URL(supabaseUrl).hostname);
  } catch {
    return false;
  }
}

function getAllowedOrigins(): string[] {
  const primary = Deno.env.get('ALLOWED_ORIGINS') ?? '';
  const fallback = primary.trim() ? '' : (Deno.env.get('WHATSAPP_ALLOWED_ORIGINS') ?? '');
  return `${primary},${fallback}`
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

/**
 * Validates the request Origin header against ALLOWED_ORIGINS.
 * - Requests without an Origin header (native mobile apps, server-to-server)
 *   receive base CORS headers without Access-Control-Allow-Origin.
 * - Browser requests must match an exact HTTPS origin in ALLOWED_ORIGINS
 *   (or localhost/127.0.0.1 strictly in local development).
 * - Disallowed origins return null so the caller responds 403.
 */
export function requestCors(
  request: Request,
  methods = 'POST, OPTIONS',
): Record<string, string> | null {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': BASE_ALLOWED_HEADERS,
    'Access-Control-Allow-Methods': methods,
    Vary: 'Origin',
  };

  const origin = request.headers.get('origin');
  if (!origin) return base;

  const allowed = getAllowedOrigins();
  try {
    const url = new URL(origin);
    const local = isLocalDevelopment() && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== origin) return null;
    if (!local && (url.protocol !== 'https:' || !allowed.includes(origin))) return null;
    return { ...base, 'Access-Control-Allow-Origin': origin };
  } catch {
    return null;
  }
}

export function jsonResponse(
  body: unknown,
  status = 200,
  corsHeaders: Record<string, string> = {},
  extraHeaders: Record<string, string> = {},
  pretty = false,
): Response {
  const payload = pretty ? JSON.stringify(body, null, 2) : JSON.stringify(body);
  return new Response(payload, {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function getStepUpMaxAgeSeconds(): number {
  const raw = Number(Deno.env.get('STEP_UP_AUTH_MAX_AGE_SECONDS'));
  if (Number.isFinite(raw) && raw >= 60 && raw <= 3600) {
    return Math.floor(raw);
  }
  return DEFAULT_STEP_UP_MAX_AGE_SECONDS;
}

export function isSyntheticPhoneEmail(email?: string | null): boolean {
  return typeof email === 'string' && /@nsl\.phone$/i.test(email.trim());
}

export function derivePhoneFromUser(user: StepUpUser): string | null {
  if (typeof user.phone === 'string' && /^\+9779\d{9}$/.test(user.phone.trim())) {
    return user.phone.trim();
  }
  if (isSyntheticPhoneEmail(user.email)) {
    const digits = user.email!.trim().replace(/@nsl\.phone$/i, '');
    if (/^9779\d{9}$/.test(digits)) return `+${digits}`;
  }
  return null;
}

export type StepUpResult =
  | { ok: true; method: 'password' | 'whatsapp_otp' | 'recent_sign_in' }
  | { ok: false; status: number; error: 'reauthentication_required' | 'invalid_reauthentication'; maxAgeSeconds?: number };

export interface StepUpUser {
  id: string;
  email?: string | null;
  phone?: string | null;
  last_sign_in_at?: string | null;
}

export interface StepUpAuthClient {
  auth: {
    signInWithPassword: (credentials: { email: string; password: string }) => Promise<{
      data: { user: { id: string } | null };
      error: { message?: string } | null;
    }>;
  };
}

/**
 * Enforces server-side step-up re-authentication for sensitive account endpoints.
 * Succeeds if any of the following holds:
 *   1. Caller supplies a non-empty `password` that verifies against Supabase Auth
 *      for the authenticated user's email and resolves to the exact same `user.id`.
 *   2. Caller supplies a 6-digit WhatsApp `otp` verified via `verifyPhoneOtp` for a
 *      verified/synthetic phone account (`@nsl.phone`).
 *   3. The user's `last_sign_in_at` timestamp (from Auth server `getUser()`) is within
 *      `STEP_UP_AUTH_MAX_AGE_SECONDS` (default 15 minutes).
 */
export async function verifyStepUpAuth(params: {
  user: StepUpUser;
  password?: string;
  otp?: string;
  verifyPhoneOtp?: (phoneE164: string, otp: string) => Promise<boolean>;
  createAnonClient: () => StepUpAuthClient;
  nowMs?: number;
}): Promise<StepUpResult> {
  const { user, password, otp, verifyPhoneOtp, createAnonClient, nowMs = Date.now() } = params;
  const maxAgeSeconds = getStepUpMaxAgeSeconds();

  if (typeof otp === 'string' && otp.trim().length > 0) {
    const cleanOtp = otp.trim();
    const phone = derivePhoneFromUser(user);
    if (!/^\d{6}$/.test(cleanOtp) || !phone || !verifyPhoneOtp) {
      return { ok: false, status: 403, error: 'invalid_reauthentication' };
    }
    const verified = await verifyPhoneOtp(phone, cleanOtp);
    if (!verified) {
      return { ok: false, status: 403, error: 'invalid_reauthentication' };
    }
    return { ok: true, method: 'whatsapp_otp' };
  }

  if (typeof password === 'string' && password.length > 0) {
    if (!user.email || isSyntheticPhoneEmail(user.email)) {
      return { ok: false, status: 403, error: 'invalid_reauthentication' };
    }
    const verifier = createAnonClient();
    const { data, error } = await verifier.auth.signInWithPassword({
      email: user.email,
      password,
    });
    if (error || !data?.user || data.user.id !== user.id) {
      return { ok: false, status: 403, error: 'invalid_reauthentication' };
    }
    return { ok: true, method: 'password' };
  }

  if (typeof user.last_sign_in_at === 'string' && user.last_sign_in_at.trim().length > 0) {
    const signedInMs = Date.parse(user.last_sign_in_at);
    if (Number.isFinite(signedInMs)) {
      const ageMs = nowMs - signedInMs;
      if (ageMs >= -60_000 && ageMs <= maxAgeSeconds * 1000) {
        return { ok: true, method: 'recent_sign_in' };
      }
    }
  }

  return {
    ok: false,
    status: 403,
    error: 'reauthentication_required',
    maxAgeSeconds,
  };
}

/**
 * Safely reads an optional JSON body from a POST request without throwing on empty bodies.
 */
export async function readOptionalJsonBody(req: Request): Promise<Record<string, unknown>> {
  if (req.method !== 'POST') return {};
  try {
    const text = await req.text();
    if (!text.trim()) return {};
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}
