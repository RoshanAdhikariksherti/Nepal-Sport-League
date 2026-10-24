import { parseAuthUrlParams } from '@/lib/auth-links';

describe('auth-links parseAuthUrlParams', () => {
  it('returns empty object when given empty or null string', () => {
    expect(parseAuthUrlParams('')).toEqual({});
    expect(parseAuthUrlParams(undefined)).toEqual({});
    expect(parseAuthUrlParams(null)).toEqual({});
  });

  it('parses standard query string parameters', () => {
    const url = 'https://nsl.np/auth/callback?flow=recovery&code=12345';
    const params = parseAuthUrlParams(url);
    expect(params.flow).toBe('recovery');
    expect(params.code).toBe('12345');
  });

  it('parses URL fragment parameters from Supabase email redirect', () => {
    const url = 'https://nsl.np/auth/callback#access_token=test_token&refresh_token=test_refresh&type=recovery';
    const params = parseAuthUrlParams(url);
    expect(params.access_token).toBe('test_token');
    expect(params.refresh_token).toBe('test_refresh');
    expect(params.type).toBe('recovery');
  });

  it('parses both query string and hash fragment combined', () => {
    const url = 'https://nsl.np/auth/callback?flow=recovery#access_token=xyz&type=recovery';
    const params = parseAuthUrlParams(url);
    expect(params.flow).toBe('recovery');
    expect(params.access_token).toBe('xyz');
    expect(params.type).toBe('recovery');
  });

  it('handles URI encoded values correctly', () => {
    const url = 'myapp://callback#error_description=Invalid%20credentials%20provided';
    const params = parseAuthUrlParams(url);
    expect(params.error_description).toBe('Invalid credentials provided');
  });
});
