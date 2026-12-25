import { DarkTheme, Stack, ThemeProvider as NavigationThemeProvider, useGlobalSearchParams, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View, Platform, LogBox } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GlobalErrorBoundary } from '@/components/GlobalErrorBoundary';
import { BrandLogo } from '@/components/brand-logo';
import { HardwareBackGuard } from '@/components/hardware-back-guard';
import { reporting } from '@/lib/reporting';
import { AuthSessionProvider, useAuthSession } from '@/lib/auth-session';
import { LanguageProvider } from '@/lib/i18n';
import { layout } from '@/lib/responsive';
import { OfflineGate } from '@/components/offline-gate';
import { TermsAcceptanceGate } from '@/components/auth/TermsAcceptanceGate';
import { ThemeProvider, useTheme } from '@/theme/theme-context';
import { ThemedBackground } from '@/components/ui';
import { ToastProvider } from '@/components/ui/Toast';
import { ConfirmProvider } from '@/components/ui/ConfirmDialog';
import { ActionSheetProvider } from '@/components/ui/ActionSheet';

import '@/global.css';

import { consumeAuthCallbackUrl, isAuthCallbackUrl } from '@/lib/oauth-callback';
import { installRealtimeBfcacheRecovery } from '@/lib/realtime-bfcache';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { subscribeToNotificationResponses } from '@/lib/push-notifications';

// Keep the native launch screen visible until the React root has laid out.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Android OAuth fix: completes auth sessions dismissed when a deep link
// (nepalsportleague://auth/callback?code=...) opens the app itself instead of
// returning through the in-app browser tab. Must run once at the app root.
WebBrowser.maybeCompleteAuthSession();

LogBox.ignoreLogs([
  'Cannot connect to Expo CLI',
  'Cannot connect to Metro',
  'useNativeDriver',
  'native animated module is missing',
]);

if (!__DEV__ && typeof console !== 'undefined') {
  console.log = () => {};
  console.info = () => {};
  console.debug = () => {};
  console.trace = () => {};
}

if (Platform.OS === 'web' && typeof console !== 'undefined') {
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    const message = typeof args[0] === 'string' ? args[0] : '';
    if (
      (message.includes('useNativeDriver') && message.includes('native animated module is missing')) ||
      message.includes('Cannot connect to Expo CLI')
    ) {
      return;
    }
    originalWarn.apply(console, args);
  };
}

/**
 * Handles incoming deep links when the app is opened from an email.
 * Supabase sends recovery links like: nepalsportleague://auth/callback#type=recovery&access_token=...
 * This ensures the callback screen gets called even when the app was fully closed.
 */
function DeepLinkHandler() {
  const router = useRouter();
  const navigation = useAppNavigation();
  const { session, isLoading } = useAuthSession();
  const authenticated = !isLoading && Boolean(session);

  useEffect(() => {
    if (!authenticated) return;
    return subscribeToNotificationResponses((target) => {
      navigation.navigate(target.screen, target.params);
    });
  }, [authenticated, navigation]);
  
  useEffect(() => {
    let active = true;
    
    const handleAuthUrl = (url: string) => {
      if (!active || !url) return;
      // The root handler is the single router for auth deep links. The
      // shared `consumeAuthCallbackUrl` guard drops duplicate events (the
      // same link delivered via the auth-tab result AND Linking, or repeated
      // native events) so the callback screen is only navigated to once and
      // an authorization code is never exchanged twice.
      if (!isAuthCallbackUrl(url)) return;
      const parsed = consumeAuthCallbackUrl(url);
      if (!parsed) return;
      router.replace({
        pathname: '/auth/callback',
        params: parsed,
      } as any);
    };

    // Handle URL when app is already running
    const subscription = Linking.addEventListener('url', (event) => {
      handleAuthUrl(event.url);
    });
    
    // Handle initial URL when app is started from a closed state. The
    // navigator registers routes asynchronously, so an immediate replace can
    // be dropped; the 100ms delay mirrors the entry-route redirect below.
    void Linking.getInitialURL().then((url) => {
      if (!url || !active) return;
      setTimeout(() => {
        if (active) handleAuthUrl(url);
      }, 100);
    }).catch(() => {
      // Ignore errors - the app can still function without the initial URL
    });
    
    return () => {
      active = false;
      subscription.remove();
    };
  }, [router]);
  
  return null;
}

function RootNavigator() {
  const { session, isLoading } = useAuthSession();
  const authenticated = !isLoading && Boolean(session);
  const segments = useSegments();
  const params = useGlobalSearchParams();
  const router = useRouter();
  const { colors } = useTheme();

  useEffect(() => {
    if (__DEV__) console.log('[boot-state]', { isLoading, authenticated, segments });
  }, [authenticated, isLoading, segments]);

  // Keep Supabase Realtime healthy across the browser Back-Forward Cache (web
  // only): close the socket cleanly on `freeze` so Chrome does not log a forced
  // WS abort, and reconnect on `resume`/`pageshow(persisted)` so live updates
  // survive a back/forward navigation without a manual reload.
  useEffect(() => installRealtimeBfcacheRecovery(), []);

  // Keep the native splash visible until the auth state has resolved. Hiding it
  // at first layout exposed the bare gradient background (deep purple, no
  // content) for the whole session-restore window — the launch "blank purple
  // screen". The splash is brand-green, so holding it a few hundred ms longer
  // reads as a normal launch instead of a crash-like empty screen.
  useEffect(() => {
    if (isLoading) return undefined;
    // One frame later so the resolved route is already mounted behind the splash.
    const timer = setTimeout(() => {
      void SplashScreen.hideAsync().catch(() => undefined);
    }, 60);
    return () => clearTimeout(timer);
  }, [isLoading]);

  // Safety: if session restore ever stalls, never trap the user behind the splash.
  useEffect(() => {
    const timer = setTimeout(() => {
      void SplashScreen.hideAsync().catch(() => undefined);
    }, 5000);
    return () => clearTimeout(timer);
  }, []);

  // Supabase email links deliver tokens in the URL fragment (after #), which
  // expo-router does not surface as search params. Read the fragment directly
  // for recovery flow detection.
  const [isRecoveryFromFragment] = useState(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace(/^#/, '');
      for (const pair of hash.split('&')) {
        const [key, value] = pair.split('=');
        if ((key === 'type' || key === 'flow') && value === 'recovery') {
          return true;
        }
      }
    }
    return false;
  });

  // Same fragment read for the signup flow: a confirmed-email link carries
  // type/flow=signup in the hash, and a verified signup must enter onboarding
  // (sport -> location) rather than landing straight on the home tab.
  const [isSignupFromFragment] = useState(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace(/^#/, '');
      for (const pair of hash.split('&')) {
        const [key, value] = pair.split('=');
        if ((key === 'type' || key === 'flow') && value === 'signup') {
          return true;
        }
      }
    }
    return false;
  });

  // `Stack.Protected` only registers the authenticated routes once a session
  // exists. The root index redirects to splash, which owns its session routing;
  // redirecting while segments are empty/index races that redirect and can leave
  // the native screen stack blank. Handle resolved auth entry routes here.
  useEffect(() => {
    if (!authenticated) return;

    // The root index route is not part of the typed-segments union; widen it
    // so the entry-route checks below compile and still cover '/'.
    const firstSegment = segments[0] as string | undefined;
    const isRecovery =
      params.flow === 'recovery' ||
      params.type === 'recovery' ||
      isRecoveryFromFragment;
    const isSignup =
      params.flow === 'signup' ||
      params.type === 'signup' ||
      isSignupFromFragment;

    const isEntryRoute =
      firstSegment === 'auth' && (segments as string[])[1] !== 'send-invitation';
    const isPasswordRecovery =
      firstSegment === 'auth' && (segments as string[])[1] === 'forgot-password';

    if (!isEntryRoute || isPasswordRecovery) return;
    if (isRecovery) return;

    // A verified signup (OTP screen or signup callback) enters onboarding
    // (sport -> location -> home); any other authenticated entry route lands
    // directly on the home tab.
    const isVerifyEmail =
      firstSegment === 'auth' && (segments as string[])[1] === 'verify-email';
    const target = isVerifyEmail || isSignup ? '/sportsselectscreen' : '/(tabs)/home';
    const timer = setTimeout(() => {
      router.replace(target);
    }, 100);

    return () => clearTimeout(timer);
  }, [authenticated, isRecoveryFromFragment, isSignupFromFragment, params.flow, params.type, router, segments]);

  // Mirror of the redirect above, for sign-out. `/auth/login` only registers
  // once the session is gone, so the replace issued by signOutAndRedirect may
  // land too early and get dropped. Once the provider publishes the signed-out
  // state, move anyone still sitting on a protected route to the login screen,
  // retrying briefly in case the navigator lags behind the state update.
  useEffect(() => {
    if (isLoading || authenticated) return;

    const firstSegment = segments[0] as string | undefined;
    const isEntryRoute =
      firstSegment === undefined ||
      firstSegment === 'index' ||
      firstSegment === 'auth' ||
      firstSegment === 'splashscreen' ||
      firstSegment === 'onboardingscreen' ||
      firstSegment === 'setnewpasswordscreen' ||
      firstSegment === 'verifyaccountscreen';
    if (isEntryRoute) return;

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const delay of [0, 200, 500, 1200]) {
      timers.push(
        setTimeout(() => {
          if (!cancelled) router.replace('/auth/login');
        }, delay),
      );
    }
    return () => {
      cancelled = true;
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [authenticated, isLoading, router, segments]);

  // Register routes only after restoring the session so protected deep links are not discarded.
  // Render a branded loader — never a bare blank background — in the rare case the
  // splash safety timeout fires before the session resolves.
  if (isLoading) {
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}
        accessibilityRole="progressbar"
        accessibilityLabel="Loading"
      >
        <BrandLogo size={96} caption="Nepal Sport League" />
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
    {/* Transparent scene background so the persistent global ThemedBackground
        (mounted behind this Stack in RootLayoutContent) stays visible during
        route transitions. Without this, react-navigation paints the incoming
        native scene with the theme's solid `background`/`card` (dark purple)
        before the screen's own content renders, producing a blank purple flash
        between screens. */}
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="splashscreen" />
      <Stack.Screen name="onboardingscreen" />
      <Stack.Screen name="auth/callback" />
      <Stack.Screen name="auth/reset-password" />
      <Stack.Screen name="auth/forgot-password" />
      <Stack.Screen name="setnewpasswordscreen" />
      <Stack.Screen name="verifyaccountscreen" />
      <Stack.Protected guard={!authenticated}>
        <Stack.Screen name="auth/login" />
        <Stack.Screen name="auth/signup" />
        <Stack.Screen name="auth/verify-email" />
        <Stack.Screen name="auth/verify-whatsapp" />
        <Stack.Screen name="auth/enter-invitation-code" />
      </Stack.Protected>
      <Stack.Protected guard={authenticated}>
        <Stack.Screen name="auth/send-invitation" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="appnotificationscreen" />
        <Stack.Screen name="appsettingsscreen" />
        <Stack.Screen name="asktoplayscreen" />
        <Stack.Screen name="blockedusersscreen" />
        <Stack.Screen name="challengedetailscreen" />
        <Stack.Screen name="chatslistscreen" />
        <Stack.Screen name="createpostmodalscreen" options={{ presentation: 'modal' }} />
        <Stack.Screen name="createteamscreen" />
        <Stack.Screen name="edituserprofilescreen" />
        <Stack.Screen name="findmatch" />
        <Stack.Screen name="groundownerportalscreen" />
        <Stack.Screen name="hirerequestsscreen" />
        <Stack.Screen name="joinrequestsscreen" />
        <Stack.Screen name="leaderboardscreen" />
        <Stack.Screen name="leaguescreen" />
        <Stack.Screen name="leaguestandingsscreen" />
        <Stack.Screen name="livescorescreen" />
        <Stack.Screen name="manageteamdetailsscreen" />
        <Stack.Screen name="mapviewscreen" />
        <Stack.Screen name="matchchatscreen" />
        <Stack.Screen name="matchhistoryscreen" />
        <Stack.Screen name="matchratingscreen" />
        <Stack.Screen name="matchresultsubmitscreen" />
        <Stack.Screen name="myfollowingscreen" />
        <Stack.Screen name="mymatcheslistscreen" />
        <Stack.Screen name="newchallengescreen" />
        <Stack.Screen name="playersdirectoryscreen" />
        <Stack.Screen name="playerprofilescreen" />
        <Stack.Screen name="playersneededscreen" />
        <Stack.Screen name="postopenspotsscreen" />
        <Stack.Screen name="rateindividualplayersscreen" />
        <Stack.Screen name="reportcontentscreen" />
        <Stack.Screen name="searchfiltersmodalscreen" options={{ presentation: 'modal' }} />
        <Stack.Screen name="shareteamsheetscreen" />
        <Stack.Screen name="singleplayerprofilescreen" />
        <Stack.Screen name="teamdetailedratingscreen" />
        <Stack.Screen name="teamdirectoryscreen" />
        <Stack.Screen name="teaminvitescreen" />
        <Stack.Screen name="teammanagementscreen" />
        <Stack.Screen name="teampostsfeedscreen" />
        <Stack.Screen name="teamprofiledetailscreen" />
        <Stack.Screen name="userprofilescreen" />
        <Stack.Screen name="verificationcodescreen" />
        <Stack.Screen name="sportsselectscreen" />
        <Stack.Screen name="rolesselectscreen" />
        <Stack.Screen name="locationselectscreen" />
        <Stack.Screen name="setupprofilescreen" />
        <Stack.Screen name="creatematchscreen" />
        <Stack.Screen name="createtournamentscreen" />
        <Stack.Screen name="fixturesscreen" />
        <Stack.Screen name="bracketscreen" />
        <Stack.Screen name="resultsscreen" />
        <Stack.Screen name="achievementsscreen" />
        <Stack.Screen name="reviewsscreen" />
        <Stack.Screen name="findtournscreen" />
        <Stack.Screen name="findvenuescreen" />
        <Stack.Screen name="matchdetailsscreen" />
        <Stack.Screen name="tournamentdetailsscreen" />
        <Stack.Screen name="upgradeprofilescreen" />
        <Stack.Screen name="bookgroundscreen" />
        <Stack.Screen name="myteamsscreen" />
        <Stack.Screen name="teamplayerscreen" />
        <Stack.Screen name="teammatchesscreen" />
        <Stack.Screen name="teamstatsscreen" />
        <Stack.Screen name="lineupscreen" />
        <Stack.Screen name="tournamentdashboardscreen" />
        <Stack.Screen name="calendarscreen" />
        <Stack.Screen name="openchallengesscreen" />
        <Stack.Screen name="groundlocationsscreen" />
        <Stack.Screen name="groundavailabilitiescreen" />
        <Stack.Screen name="admindashboardscreen" />
        <Stack.Screen name="adminownershipclaimsscreen" />
        <Stack.Screen name="adminreportsscreen" />
        <Stack.Screen name="adminauditlogscreen" />
        <Stack.Screen name="managegroundsscreen" />
        <Stack.Screen name="manageplayerscreen" />
        <Stack.Screen name="manageteamscreen" />
        <Stack.Screen name="managematchscreen" />
        <Stack.Screen name="managechallengesscreen" />
        <Stack.Screen name="managetournamentsscreen" />
      </Stack.Protected>
    </Stack>
    <DeepLinkHandler />
    <HardwareBackGuard />
    {/* Terms & Conditions acceptance gate: blocks every authenticated route
        until the signed-in user has accepted the current terms version. */}
    <TermsAcceptanceGate />
    </View>
  );
}

reporting.init();

function ThemedAppShell() {
  const { colors, isDark } = useTheme();

  const navigationTheme = useMemo(
    () => ({
      ...DarkTheme,
      dark: isDark,
      colors: {
        ...DarkTheme.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.backgroundDeep,
        text: colors.text,
        border: colors.surface,
        notification: colors.danger,
      },
    }),
    [colors, isDark],
  );

  const styles = useMemo(() => StyleSheet.create({
    viewport: { flex: 1, alignItems: 'center' },
    canvas: { flex: 1, width: '100%', maxWidth: layout.appMaxWidth },
  }), []);

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {/* The splash is hidden by RootNavigator once the auth state resolves
          (with a safety timeout) — hiding it here at first layout used to
          reveal the empty gradient background during session restore. */}
      <ThemedBackground style={styles.viewport}>
        <View style={styles.canvas}>
          <AuthSessionProvider>
            <LanguageProvider>
              <ToastProvider>
                <ConfirmProvider>
                  <ActionSheetProvider>
                    <OfflineGate>
                      <RootNavigator />
                    </OfflineGate>
                  </ActionSheetProvider>
                </ConfirmProvider>
              </ToastProvider>
            </LanguageProvider>
          </AuthSessionProvider>
        </View>
      </ThemedBackground>
    </NavigationThemeProvider>
  );
}

function RootLayoutContent() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ThemedAppShell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default function RootLayout() {
  return (
    <GlobalErrorBoundary>
      <RootLayoutContent />
    </GlobalErrorBoundary>
  );
}

