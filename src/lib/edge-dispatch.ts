import { isSupabaseConfigured, supabase } from './supabase';
import { writeDiagnosticLog } from './diagnostics';

function functionsBaseUrl(): string | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  if (!url || !isSupabaseConfigured) return null;
  return `${url.replace(/\/$/, '')}/functions/v1`;
}

async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Best-effort welcome email trigger after signup/profile setup.
 * Never throws so onboarding/auth is never blocked if email config is absent.
 */
export async function triggerWelcomeEmail(): Promise<boolean> {
  try {
    const base = functionsBaseUrl();
    const token = await getAccessToken();
    if (!base || !token) return false;
    const response = await fetch(`${base}/welcome-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
      },
    });
    return response.ok;
  } catch (err) {
    void writeDiagnosticLog('edge.welcomeEmail', err);
    return false;
  }
}

/**
 * Best-effort push notification dispatch via `send-push-notification` Edge Function.
 */
export async function dispatchPushNotification(input: {
  userId?: string;
  userIds?: string[];
  title: string;
  body: string;
  kind?: string;
  data?: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const base = functionsBaseUrl();
    const token = await getAccessToken();
    if (!base || !token) return false;
    const response = await fetch(`${base}/send-push-notification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
      },
      body: JSON.stringify({
        user_id: input.userId,
        user_ids: input.userIds,
        title: input.title,
        body: input.body,
        kind: input.kind,
        data: input.data,
      }),
    });
    return response.ok;
  } catch (err) {
    void writeDiagnosticLog('edge.sendPush', err);
    return false;
  }
}

/**
 * Invokes `send-referral-invitation` Edge Function for WhatsApp referral delivery.
 */
export async function sendReferralInvitationViaEdge(recipientPhone: string): Promise<{
  ok: boolean;
  code?: string;
  status?: number;
  error?: string;
}> {
  try {
    const base = functionsBaseUrl();
    const token = await getAccessToken();
    if (!base || !token) return { ok: false };
    const response = await fetch(`${base}/send-referral-invitation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
      },
      body: JSON.stringify({ recipientPhone }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: typeof body?.error === 'string' ? body.error : undefined,
      };
    }
    return {
      ok: body?.sent === true,
      code: body?.referralCode ?? body?.code,
      status: response.status,
    };
  } catch (err) {
    void writeDiagnosticLog('edge.sendReferral', err);
    return { ok: false };
  }
}
