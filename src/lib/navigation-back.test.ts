import {
  APP_HOME,
  AUTH_HOME,
  ALWAYS_REGISTERED_ROUTES,
  GUEST_ONLY_ROUTES,
  isRouteRegistered,
  isRootRoute,
  performGoBack,
  resolveBackFallback,
  type BackResult,
} from '@/lib/navigation-back';

function fakeRouter({ canGoBack }: { canGoBack: boolean }) {
  const calls: { action: 'back' | 'replace'; href?: unknown }[] = [];
  return {
    calls,
    router: {
      canGoBack: () => canGoBack,
      back: () => calls.push({ action: 'back' }),
      replace: (href: unknown) => calls.push({ action: 'replace', href }),
    },
  };
}

describe('navigation-back resolveBackFallback', () => {
  it('sends signed-out auth screens to the login screen, not the home tab', () => {
    expect(resolveBackFallback('/auth/forgot-password')).toBe(AUTH_HOME);
    expect(resolveBackFallback('/auth/verify-email')).toBe(AUTH_HOME);
    expect(resolveBackFallback('/auth/verify-whatsapp')).toBe(AUTH_HOME);
    expect(resolveBackFallback('/setnewpasswordscreen')).toBe(AUTH_HOME);
    expect(resolveBackFallback('/verifyaccountscreen')).toBe(AUTH_HOME);
  });

  it('sends authenticated secondary screens to the home tab', () => {
    expect(resolveBackFallback('/matchdetailsscreen')).toBe(APP_HOME);
    expect(resolveBackFallback('/teamplayerscreen')).toBe(APP_HOME);
    expect(resolveBackFallback('/appsettingsscreen')).toBe(APP_HOME);
    expect(resolveBackFallback('/sportsselectscreen')).toBe(APP_HOME);
  });

  it('honours an explicit fallback for nested flows', () => {
    expect(resolveBackFallback('/groundavailabilitiescreen', '/groundownerportalscreen')).toBe('/groundownerportalscreen');
  });

  it('ignores a fallback that equals the current screen so back cannot loop', () => {
    expect(resolveBackFallback('/matchdetailsscreen', '/matchdetailsscreen')).toBe(APP_HOME);
  });

  it('ignores non-string overrides such as a press event handed to a by-reference handler', () => {
    const event = { nativeEvent: { target: '1' }, type: 'press' } as unknown as string;
    expect(resolveBackFallback('/matchdetailsscreen', event)).toBe(APP_HOME);
    expect(resolveBackFallback('/matchdetailsscreen', 'matchdetailsscreen' as string)).toBe(APP_HOME);
  });

  it('returns null on root screens that must not navigate back', () => {
    expect(resolveBackFallback('/auth/login')).toBeNull();
    expect(resolveBackFallback('/auth/signup')).toBeNull();
    expect(resolveBackFallback('/auth/callback')).toBeNull();
    expect(resolveBackFallback('/splashscreen')).toBeNull();
    expect(resolveBackFallback('/(tabs)/home')).toBeNull();
    expect(resolveBackFallback('/')).toBeNull();
    expect(resolveBackFallback(undefined)).toBeNull();
  });
});

describe('navigation-back isRootRoute', () => {
  it('recognises tab roots with and without the route group', () => {
    expect(isRootRoute('/(tabs)/home')).toBe(true);
    expect(isRootRoute('/(tabs)/explore')).toBe(true);
    expect(isRootRoute('/(tabs)/profile')).toBe(true);
    expect(isRootRoute('/chats')).toBe(true);
    expect(isRootRoute('/post')).toBe(true);
  });

  it('recognises auth and launch roots', () => {
    expect(isRootRoute('/auth/login')).toBe(true);
    expect(isRootRoute('/auth/callback')).toBe(true);
    expect(isRootRoute('/splashscreen')).toBe(true);
    expect(isRootRoute('/index')).toBe(true);
  });

  it('treats secondary screens as non-root', () => {
    expect(isRootRoute('/matchdetailsscreen')).toBe(false);
    expect(isRootRoute('/userprofilescreen')).toBe(false);
    expect(isRootRoute('/auth/forgot-password')).toBe(false);
  });

  it('ignores query strings', () => {
    expect(isRootRoute('/(tabs)/home?tab=feed')).toBe(true);
  });
});

describe('navigation-back performGoBack', () => {
  it('pops when the navigator has history', () => {
    const { router, calls } = fakeRouter({ canGoBack: true });

    const result: BackResult = performGoBack(router, '/matchdetailsscreen');

    expect(result).toBe('popped');
    expect(calls).toEqual([{ action: 'back' }]);
  });

  it('replaces to the safe fallback when the screen was opened cold', () => {
    const { router, calls } = fakeRouter({ canGoBack: false });

    const result = performGoBack(router, '/matchdetailsscreen');

    expect(result).toBe('replaced');
    expect(calls).toEqual([{ action: 'replace', href: APP_HOME }]);
  });

  it('never replaces to an unregistered home tab from an auth screen', () => {
    const { router, calls } = fakeRouter({ canGoBack: false });

    performGoBack(router, '/auth/forgot-password');

    expect(calls[0]).toEqual({ action: 'replace', href: AUTH_HOME });
  });

  it('does nothing on a root screen with no history instead of exiting or looping', () => {
    const { router, calls } = fakeRouter({ canGoBack: false });

    const result = performGoBack(router, '/(tabs)/home');

    expect(result).toBe('noop');
    expect(calls).toEqual([]);
  });

  it('uses an explicit fallback when provided', () => {
    const { router, calls } = fakeRouter({ canGoBack: false });

    performGoBack(router, '/lineupscreen', '/manageteamdetailsscreen');

    expect(calls).toEqual([{ action: 'replace', href: '/manageteamdetailsscreen' }]);
  });

  it('still pops when an explicit fallback is supplied but history exists', () => {
    const { router, calls } = fakeRouter({ canGoBack: true });

    performGoBack(router, '/lineupscreen', '/manageteamdetailsscreen');

    expect(calls).toEqual([{ action: 'back' }]);
  });
});

describe('navigation-back isRouteRegistered', () => {
  it('treats every always-mounted route as reachable in both auth states', () => {
    for (const route of ALWAYS_REGISTERED_ROUTES) {
      expect(isRouteRegistered(route, true)).toBe(true);
      expect(isRouteRegistered(route, false)).toBe(true);
    }
  });

  it('unmounts the guest-only auth screens once a session exists', () => {
    for (const route of GUEST_ONLY_ROUTES) {
      expect(isRouteRegistered(route, false)).toBe(true);
      expect(isRouteRegistered(route, true)).toBe(false);
    }
  });

  it('requires a session for app routes', () => {
    expect(isRouteRegistered('/(tabs)/home', true)).toBe(true);
    expect(isRouteRegistered('/(tabs)/home', false)).toBe(false);
    expect(isRouteRegistered('/matchdetailsscreen', false)).toBe(false);
  });

  it('ignores query strings and reports everything reachable without auth state', () => {
    expect(isRouteRegistered('/auth/login?x=1', true)).toBe(false);
    expect(isRouteRegistered('/auth/login', undefined)).toBe(true);
    expect(isRouteRegistered(undefined, true)).toBe(true);
  });
});

describe('navigation-back auth-aware fallback', () => {
  it('refuses the login screen as a fallback for a signed-in user', () => {
    // This is the crash that produced the app-wide error screen: an
    // authenticated user on the verify-account screen cannot reach login.
    expect(resolveBackFallback('/verifyaccountscreen', '/auth/login', true)).toBe(APP_HOME);
    expect(resolveBackFallback('/auth/verify-whatsapp', '/auth/login', true)).toBe(APP_HOME);
  });

  it('keeps the login fallback for a signed-out user', () => {
    expect(resolveBackFallback('/verifyaccountscreen', '/auth/login', false)).toBe(AUTH_HOME);
  });

  it('refuses an app route as a fallback for a signed-out user', () => {
    expect(resolveBackFallback('/auth/forgot-password', APP_HOME, false)).toBe(AUTH_HOME);
  });

  it('honours an override that is registered in the current auth state', () => {
    expect(resolveBackFallback('/matchdetailsscreen', '/manageteamdetailsscreen', true)).toBe('/manageteamdetailsscreen');
  });

  it('never hands an authenticated user back to the home tab from an auth screen', () => {
    const { router, calls } = fakeRouter({ canGoBack: false });

    const result = performGoBack(router, '/verifyaccountscreen', '/auth/login', true);

    expect(result).toBe('replaced');
    expect(calls).toEqual([{ action: 'replace', href: APP_HOME }]);
  });

  it('sends a signed-out user to login when there is no history', () => {
    const { router, calls } = fakeRouter({ canGoBack: false });

    performGoBack(router, '/verifyaccountscreen', undefined, false);

    expect(calls).toEqual([{ action: 'replace', href: AUTH_HOME }]);
  });
});
