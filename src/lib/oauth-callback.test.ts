import { supabase } from '@/lib/supabase';
import {
  __resetAuthCallbackGuardsForTests,
  consumeAuthCallbackUrl,
  exchangeOAuthCodeOnce,
  isAuthCallbackUrl,
} from '@/lib/oauth-callback';

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      exchangeCodeForSession: jest.fn(),
    },
  },
}));

const exchangeCodeForSession = supabase.auth.exchangeCodeForSession as jest.Mock;

const CALLBACK_URL =
  'myapp://auth/callback?code=abc123&flow=google';

describe('oauth-callback exchangeOAuthCodeOnce', () => {
  beforeEach(() => {
    __resetAuthCallbackGuardsForTests();
    exchangeCodeForSession.mockReset();
  });

  it('exchanges the same code exactly once across duplicate calls', async () => {
    exchangeCodeForSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });

    await Promise.all([
      exchangeOAuthCodeOnce('abc123'),
      exchangeOAuthCodeOnce('abc123'),
      exchangeOAuthCodeOnce('abc123'),
    ]);

    expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(exchangeCodeForSession).toHaveBeenCalledWith('abc123');
  });

  it('exchanges different codes separately', async () => {
    exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });

    await Promise.all([exchangeOAuthCodeOnce('one'), exchangeOAuthCodeOnce('two')]);

    expect(exchangeCodeForSession).toHaveBeenCalledTimes(2);
  });

  it('rejects when the exchange fails', async () => {
    exchangeCodeForSession.mockResolvedValue({ data: {}, error: new Error('flow state not found') });

    await expect(exchangeOAuthCodeOnce('bad')).rejects.toThrow('flow state not found');
  });

  it('allows a retry after a failed exchange instead of caching the rejection', async () => {
    exchangeCodeForSession
      .mockResolvedValueOnce({ data: {}, error: new Error('network down') })
      .mockResolvedValueOnce({ data: { session: {} }, error: null });

    await expect(exchangeOAuthCodeOnce('retry-me')).rejects.toThrow('network down');
    await expect(exchangeOAuthCodeOnce('retry-me')).resolves.toBeUndefined();

    expect(exchangeCodeForSession).toHaveBeenCalledTimes(2);
  });
});

describe('oauth-callback consumeAuthCallbackUrl', () => {
  beforeEach(() => {
    __resetAuthCallbackGuardsForTests();
  });

  it('returns parsed parameters the first time a callback URL is seen', () => {
    const parsed = consumeAuthCallbackUrl(CALLBACK_URL);

    expect(parsed).toEqual({ code: 'abc123', flow: 'google' });
  });

  it('returns null for a duplicate event with the same URL (deep link + tab result)', () => {
    expect(consumeAuthCallbackUrl(CALLBACK_URL)).not.toBeNull();
    expect(consumeAuthCallbackUrl(CALLBACK_URL)).toBeNull();
    expect(consumeAuthCallbackUrl(CALLBACK_URL)).toBeNull();
  });

  it('allows the same URL again after the dedupe window expires', () => {
    const nowSpy = jest.spyOn(Date, 'now');
    let time = 1_000_000;
    nowSpy.mockImplementation(() => time);

    try {
      expect(consumeAuthCallbackUrl(CALLBACK_URL)).not.toBeNull();
      expect(consumeAuthCallbackUrl(CALLBACK_URL)).toBeNull();

      // Advance past the 15s dedupe window (deliberate re-open of a link).
      time += 20_000;
      expect(consumeAuthCallbackUrl(CALLBACK_URL)).not.toBeNull();
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('treats different URLs as separate callbacks', () => {
    expect(consumeAuthCallbackUrl('myapp://auth/callback?code=one')).not.toBeNull();
    expect(consumeAuthCallbackUrl('myapp://auth/callback?code=two')).not.toBeNull();
  });
});

describe('oauth-callback isAuthCallbackUrl', () => {
  it('recognises all supported callback shapes', () => {
    expect(isAuthCallbackUrl('myapp://auth/callback?code=x')).toBe(true);
    expect(isAuthCallbackUrl('https://nsl.np/auth/callback#access_token=a')).toBe(true);
    expect(isAuthCallbackUrl('myapp://auth/callback#type=recovery')).toBe(true);
    expect(isAuthCallbackUrl('myapp://auth/callback?flow=recovery')).toBe(true);
    expect(isAuthCallbackUrl('myapp://auth/callback?type=signup')).toBe(true);
    expect(isAuthCallbackUrl('myapp://auth/callback?type=invite')).toBe(true);
    expect(isAuthCallbackUrl('myapp://auth/callback?type=email_change')).toBe(true);
  });

  it('ignores unrelated deep links', () => {
    expect(isAuthCallbackUrl('myapp://(tabs)/home')).toBe(false);
    expect(isAuthCallbackUrl('https://nsl.np/match/42')).toBe(false);
    expect(isAuthCallbackUrl('')).toBe(false);
  });
});
