/**
 * Back-navigation resolution shared by every screen.
 *
 * A back action has two distinct failure modes this module removes:
 * 1. Blind `router.back()` on a screen that was cold-opened (deep link, push
 *    notification, web URL, app restart). The navigator has no entry to pop,
 *    so nothing happens and the user is stranded.
 * 2. Falling back to a route that is not currently registered. Authenticated
 *    screens live behind `Stack.Protected guard={authenticated}` and the auth
 *    screens behind `guard={!authenticated}`, so replacing to the wrong family
 *    is silently dropped by React Navigation — again a stranded user.
 *
 * `performGoBack` therefore pops only when the navigator really can, and
 * otherwise replaces to a fallback chosen from the *current* route family.
 */

/** Route registered for signed-in users. */
export const APP_HOME = '/(tabs)/home';

/** Route registered for signed-out users. */
export const AUTH_HOME = '/auth/login';

/** Screens that belong to the signed-out auth flow. */
const AUTH_FLOW_ROUTES = [
  '/auth/',
  '/setnewpasswordscreen',
  '/verifyaccountscreen',
];

/**
 * Routes registered *only* while signed out. They live inside
 * `Stack.Protected guard={!authenticated}` in `src/app/_layout.tsx`, so
 * navigating to one of them with an active session throws
 * "The action NAVIGATE … was not handled by any navigator", which surfaces as
 * the app-wide error screen.
 */
export const GUEST_ONLY_ROUTES = [
  '/auth/login',
  '/auth/signup',
  '/auth/verify-email',
  '/auth/verify-whatsapp',
  '/auth/enter-invitation-code',
];

/** Routes registered regardless of the auth state. */
export const ALWAYS_REGISTERED_ROUTES = [
  '/',
  '/index',
  '/splashscreen',
  '/onboardingscreen',
  '/auth/callback',
  '/auth/reset-password',
  '/auth/forgot-password',
  '/setnewpasswordscreen',
  '/verifyaccountscreen',
];

/**
 * True when `pathname` can actually be navigated to for the given auth state.
 *
 * Every route that is neither always registered nor guest-only sits behind
 * `guard={authenticated}`, so an unknown route is treated as signed-in only.
 * When `authenticated` is `undefined` the caller has no session information and
 * every route is considered reachable, which preserves the pre-existing
 * behaviour for callers such as the hardware-back guard.
 */
export function isRouteRegistered(pathname?: string | null, authenticated?: boolean): boolean {
  if (!pathname || authenticated === undefined) return true;
  const clean = pathname.split('?')[0];
  if (ALWAYS_REGISTERED_ROUTES.includes(clean)) return true;
  if (GUEST_ONLY_ROUTES.includes(clean)) return !authenticated;
  return authenticated;
}

/**
 * Screens that are full-stack roots: they own their own entry/exit behaviour
 * and must never offer a back affordance.
 */
const ROOT_ROUTES = [
  '/',
  '/index',
  '/splashscreen',
  '/auth/login',
  '/auth/signup',
  '/auth/callback',
];

/** Tab screens are roots of their own stack. */
const TAB_ROOTS = [
  '/(tabs)/home',
  '/(tabs)/explore',
  '/(tabs)/post',
  '/(tabs)/profile',
  '/(tabs)/chats',
];

/**
 * `usePathname` reports tab routes with or without the `(tabs)` group
 * depending on the expo-router version, so both spellings are compared.
 */
const TAB_NAMES = new Set(['home', 'explore', 'post', 'profile', 'chats']);

function stripGroup(pathname: string): string {
  return pathname.replace(/\/\(([^)]+)\)/g, '');
}

export type BackTarget = string;

/** True for screens that must not show a back button. */
export function isRootRoute(pathname?: string | null): boolean {
  if (!pathname) return false;
  const clean = pathname.split('?')[0];
  if (ROOT_ROUTES.includes(clean) || TAB_ROOTS.includes(clean)) return true;

  const segments = stripGroup(clean).split('/').filter(Boolean);
  return segments.length === 1 && TAB_NAMES.has(segments[0]);
}

/**
 * Screens call `goBack(fallback)` through `onPress`, and React Native hands the
 * press event to that first argument when a handler is passed by reference
 * (`onPress={navigation.goBack}`). Anything that is not an absolute route is
 * therefore ignored rather than replacing to a garbage href.
 */
function sanitizeOverride(override?: BackTarget): BackTarget | undefined {
  return typeof override === 'string' && override.startsWith('/') ? override : undefined;
}

/**
 * Picks the safe landing route for a back action that has no history.
 *
 * When the auth state is known, the fallback is taken from the routes that are
 * actually registered in that state — an authenticated user cannot land on the
 * login screen because it is not mounted, and a signed-out user cannot land on
 * the home tab for the same reason. An explicit `override` wins only while it is
 * reachable; otherwise it is ignored rather than throwing. A fallback that would
 * land on the current screen is rejected so a back press can never loop.
 */
export function resolveBackFallback(
  pathname?: string | null,
  override?: BackTarget,
  authenticated?: boolean,
): BackTarget | null {
  const clean = pathname ? pathname.split('?')[0] : '';
  const safeOverride = sanitizeOverride(override);

  if (safeOverride && safeOverride !== clean && isRouteRegistered(safeOverride, authenticated)) {
    return safeOverride;
  }

  // Without a known route there is no safe target to reason about.
  if (!clean) return null;

  // Root screens never navigate back: they are the entry point of their stack.
  if (isRootRoute(clean)) return null;

  if (authenticated === true) return APP_HOME;
  if (authenticated === false) return AUTH_HOME;

  if (clean.startsWith('/auth/') || AUTH_FLOW_ROUTES.includes(clean)) {
    return clean === AUTH_HOME ? null : AUTH_HOME;
  }

  return clean === APP_HOME ? null : APP_HOME;
}

export type BackRouterLike = {
  canGoBack(): boolean;
  back(): void;
  replace(href: unknown): void;
};

export type BackResult = 'popped' | 'replaced' | 'noop';

/**
 * Performs the back action for a screen.
 *
 * Returns what it did so callers (and tests) can assert behaviour instead of
 * relying on side effects.
 */
export function performGoBack(
  router: BackRouterLike,
  pathname?: string | null,
  override?: BackTarget,
  authenticated?: boolean,
): BackResult {
  if (router.canGoBack()) {
    router.back();
    return 'popped';
  }

  const target = resolveBackFallback(pathname, override, authenticated);
  if (!target) return 'noop';

  router.replace(target);
  return 'replaced';
}
