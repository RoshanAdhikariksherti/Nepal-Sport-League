describe('resilientFetch Edge Function CORS headers', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    jest.resetModules();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.dontMock('./secureStorage');
    jest.dontMock('./diagnostics');
    jest.dontMock('./supabase-crypto-polyfill');
    jest.dontMock('react-native-url-polyfill/auto');
  });

  function loadResilientFetch(mockFetch: jest.Mock) {
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    jest.doMock('./supabase-crypto-polyfill', () => ({}));
    jest.doMock('react-native-url-polyfill/auto', () => ({}));
    jest.doMock('./secureStorage', () => ({
      secureStorage: {
        getItem: jest.fn().mockResolvedValue(null),
        setItem: jest.fn().mockResolvedValue(undefined),
        removeItem: jest.fn().mockResolvedValue(undefined),
      },
    }));
    jest.doMock('./diagnostics', () => ({
      writeDiagnosticLog: jest.fn(),
    }));
    let resilientFetch!: typeof import('./supabase').resilientFetch;
    jest.isolateModules(() => {
      ({ resilientFetch } = jest.requireActual<typeof import('./supabase')>('./supabase'));
    });
    return resilientFetch;
  }

  it('strips custom anti-CSRF and x-supabase-authorization headers on Edge Function calls', async () => {
    const mockFetch = jest.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const resilientFetch = loadResilientFetch(mockFetch);

    await resilientFetch('https://example.supabase.co/functions/v1/sign-cloudinary-upload', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-jwt',
        apikey: 'sb_publishable_test',
        'Content-Type': 'application/json',
        'X-Client-Info': 'supabase-js-web',
        'x-supabase-authorization': 'Bearer sb_publishable_test',
        'X-CSRF-Token': 'a'.repeat(32),
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ bucket: 'avatars' }),
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const sentHeaders = new Headers(mockFetch.mock.calls[0][1]?.headers);
    expect(sentHeaders.get('authorization')).toBe('Bearer user-jwt');
    expect(sentHeaders.get('apikey')).toBe('sb_publishable_test');
    expect(sentHeaders.get('content-type')).toBe('application/json');
    expect(sentHeaders.get('x-client-info')).toBe('supabase-js-web');
    expect(sentHeaders.get('x-csrf-token')).toBeNull();
    expect(sentHeaders.get('x-requested-with')).toBeNull();
    expect(sentHeaders.get('x-supabase-authorization')).toBeNull();
  });

  it('keeps anti-CSRF headers on state-changing REST RPC mutations', async () => {
    const mockFetch = jest.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const resilientFetch = loadResilientFetch(mockFetch);

    await resilientFetch('https://example.supabase.co/rest/v1/rpc/update_profile', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer user-jwt',
        apikey: 'sb_publishable_test',
      },
      body: JSON.stringify({}),
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const sentHeaders = new Headers(mockFetch.mock.calls[0][1]?.headers);
    expect(sentHeaders.get('x-csrf-token')).toBeTruthy();
    expect(sentHeaders.get('x-requested-with')).toBe('XMLHttpRequest');
  });
});
