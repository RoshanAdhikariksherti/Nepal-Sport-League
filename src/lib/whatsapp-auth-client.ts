import { normalizeNepalMobile } from './phone';

export function whatsappFunctionUrl(name: 'send-whatsapp-otp' | 'verify-whatsapp-otp'): string {
  const base = process.env.EXPO_PUBLIC_WHATSAPP_PROXY_URL?.trim() || process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || '';
  const url = new URL(base);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new Error('WhatsApp authentication endpoint is not configured correctly.');
  }
  return `${url.origin}/functions/v1/${name}`;
}

export function localDevelopmentOtp(result: unknown): string | undefined {
  if (!__DEV__ || !result || typeof result !== 'object') return undefined;
  const response = result as Record<string, unknown>;
  const backend = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://invalid.local');
  const endpoint = new URL(whatsappFunctionUrl('send-whatsapp-otp'));
  const isLocal = (url: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return isLocal(backend) && isLocal(endpoint) && response.mock === true && typeof response.devOtp === 'string' && /^\d{6}$/.test(response.devOtp)
    ? response.devOtp : undefined;
}

export function whatsappCredentials(result: unknown, phone: string): { email: string; password: string; userId: string } {
  const normalized = normalizeNepalMobile(phone);
  const response = result && typeof result === 'object' ? result as Record<string, unknown> : {};
  const email = normalized ? `${normalized.slice(1)}@nsl.phone` : '';
  if (!email || response.verified !== true || response.email !== email
      || typeof response.temp_password !== 'string' || response.temp_password.length < 32
      || typeof response.user_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(response.user_id)) {
    throw new Error('Verification incomplete. Request a fresh code.');
  }
  return { email, password: response.temp_password, userId: response.user_id };
}
