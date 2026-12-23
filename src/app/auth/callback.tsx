
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { usePostAuthRedirect } from '@/hooks/use-post-auth-redirect';
import * as WebBrowser from 'expo-web-browser';
import { syncProviderDisplayName } from '@/lib/auth-profile';
import { useTheme } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { getInitialAuthUrlParams, readHashParams } from '@/lib/auth-links';
import { APP_HOME, AUTH_HOME } from '@/lib/navigation-back';
import { exchangeOAuthCodeOnce } from '@/lib/oauth-callback';
import { Screen, Skeleton, ErrorState } from '@/components/ui';

WebBrowser.maybeCompleteAuthSession();

function one(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

// Expected, user-facing problems with the link itself. The screen shows these
// inline, so they are not reported as application errors.
class LinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LinkError';
  }
}

const OTP_TYPES = [
  'signup',
  'email',
  'recovery',
  'email_change',
  'invite',
  'magiclink',
] as const;

type OtpType = (typeof OTP_TYPES)[number];

const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/;

/**
 * Supabase email links (recovery, invite, confirmation) deliver their tokens in
 * the URL fragment, which the router does not always surface as search params.
 * `readHashParams` (from `@/lib/auth-links`) reads the fragment directly, which
 * also keeps a stray "&" out of the token value.
 *
 * Supabase can send links with the type in different formats:
 * - As a query param: ?type=recovery
 * - In the fragment: #type=recovery
 * - As part of the URL path for some flows
 */
function clearHash() {
  if (typeof window === 'undefined' || !window.location.hash) return;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
}

async function repairProviderProfileName() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (data.user) await syncProviderDisplayName(data.user);
}

/**
 * Waits for a session that was created by an earlier attempt.
 *
 * The callback can be opened twice for the same sign-in (deep link plus an
 * explicit navigation, or a page reload). The second attempt exchanges an
 * already consumed code and fails, even though the first attempt created a
 * valid session.
 */
async function waitForSession(timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const { data } = await supabase.auth.getSession();
    if (data.session) return data.session;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return null;
}

export default function AuthCallbackScreen() {
  const { colors } = useTheme();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);

  const params = useLocalSearchParams<{
    code?: string | string[];
    token_hash?: string | string[];
    token?: string | string[];
    type?: string | string[];
    access_token?: string | string[];
    refresh_token?: string | string[];
    flow?: string | string[];
    error?: string | string[];
    error_code?: string | string[];
    error_description?: string | string[];
  }>();

  const router = useRouter();

  const [message, setMessage] = useState(
    tx('Completing secure sign-in…', 'सुरक्षित साइन-इन पूरा गर्दै…'),
  );

  const [authComplete, setAuthComplete] = useState(false);
  const [recoveryFlow, setRecoveryFlow] = useState(false);
  const [signupFlow, setSignupFlow] = useState(false);
  const [failed, setFailed] = useState(false);

  // The authenticated routes are only registered once a session exists, so the
  // redirect waits for the session instead of firing in the same tick. The
  // recovery screen is always registered and therefore does not need a session.
  usePostAuthRedirect(
    recoveryFlow
      ? { pathname: '/setnewpasswordscreen', params: { recovery: 'verified' } }
      : signupFlow
        ? '/sportsselectscreen'
        : '/(tabs)/home',
    authComplete,
    !recoveryFlow,
  );

  useEffect(() => {
    let active = true;
    let redirectTimer: ReturnType<typeof setTimeout> | undefined;

    const finishAuthentication = async () => {
      try {
        const hash = readHashParams();
        const initialParams = await getInitialAuthUrlParams();

        const code = one(params.code) ?? hash.code ?? initialParams.code;
        const tokenHash =
          one(params.token_hash) ??
          hash.token_hash ??
          initialParams.token_hash ??
          one(params.token) ??
          hash.token ??
          initialParams.token;
        const type = one(params.type) ?? hash.type ?? initialParams.type;
        const accessToken =
          one(params.access_token) ??
          hash.access_token ??
          initialParams.access_token;
        const refreshToken =
          one(params.refresh_token) ??
          hash.refresh_token ??
          initialParams.refresh_token;
        const flow = one(params.flow) ?? hash.flow ?? initialParams.flow;
        const authError = one(params.error) ?? hash.error ?? initialParams.error;
        const errorCode =
          one(params.error_code) ?? hash.error_code ?? initialParams.error_code;
        const errorDescription =
          one(params.error_description) ??
          hash.error_description ??
          initialParams.error_description;

        // Handle errors returned by the OAuth provider.
        if (authError || errorCode || errorDescription) {
          throw new LinkError(
            errorDescription ||
              authError ||
              errorCode ||
              'Authentication was unsuccessful.',
          );
        }

        // A session that already exists means the sign-in already completed
        // (duplicate callback, page reload, or a previous attempt that only
        // failed at the very last step). Exchanging the code again would fail
        // with "flow state not found" and send the user back to the login
        // screen even though everything worked.
        const { data: existingSession } = await supabase.auth.getSession();

        if (!active) return;

        if (existingSession.session) {
          try {
            await repairProviderProfileName();
          } catch (error) {
            void writeDiagnosticLog('auth.profile.name-sync', error);
          }
          clearHash();
          // Check both type and flow to determine if this is a recovery flow
          if (type === 'recovery' || flow === 'recovery') {
            setRecoveryFlow(true);
          } else if (type === 'signup' || flow === 'signup') {
            setSignupFlow(true);
          }
          setAuthComplete(true);
          return;
        }

        // 1. PKCE authorization-code exchange (Google OAuth and others).
        if (code) {
          await exchangeOAuthCodeOnce(code);
        }

        // 2. Supabase email confirmation, password recovery,
        // invitation, email change, or magic-link verification.
        else if (tokenHash) {
          const otpType: OtpType = OTP_TYPES.includes(type as OtpType)
            ? (type as OtpType)
            : (flow === 'recovery' || type === 'recovery' ? 'recovery' : 'email');
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType,
          });

          if (error) throw error;
        }

        // 3. Token-based callback (Supabase email links with access_token in fragment).
        else if (accessToken && refreshToken) {
          // GoTrue decodes the JWT payload internally; a token truncated by a
          // malformed link surfaces as a raw JSON SyntaxError. Reject it here
          // so the screen explains what happened instead.
          if (!JWT_PATTERN.test(accessToken)) {
            throw new LinkError('This link is incomplete or has expired. Please request a new link and try again.');
          }

          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (error) throw error;
        }

        // 4. Reject incomplete or unsupported callbacks.
        else {
          throw new LinkError(
            'This link is incomplete or has expired. Please request a new link and try again.',
          );
        }

        if (!active) return;

        try {
          await repairProviderProfileName();
        } catch (error) {
          // Profile creation is handled by the auth.users trigger. This client
          // repair only fills a generated placeholder and must not block login.
          void writeDiagnosticLog('auth.profile.name-sync', error);
        }

        clearHash();

        // Preserve password-recovery navigation.
        // Check both type from URL and flow param to ensure recovery flow is detected
        if (type === 'recovery' || flow === 'recovery') {
          setRecoveryFlow(true);
        } else if (type === 'signup' || flow === 'signup') {
          setSignupFlow(true);
        }

        // The redirect itself is handled by `usePostAuthRedirect`, which waits
        // for the session to be published before navigating. Navigating here
        // would target a route that is not registered yet and get dropped.
        setAuthComplete(true);
      } catch (err) {
        if (!active) return;

        const errorMessage = friendlyError(err);

        void writeDiagnosticLog('auth.callback', err);
        setMessage(errorMessage);
        setFailed(true);

        // A session may already exist (for example when only the final step
        // failed, or when the code was already exchanged by an earlier
        // attempt). In that case the login screen is not registered and the
        // user has to be sent to the home tab instead.
        const session = await waitForSession();

        if (!active) return;

        if (session) {
          setAuthComplete(true);
          return;
        }

        redirectTimer = setTimeout(() => {
          if (!active) return;
          // A session can appear during the 4s window (a slower PKCE exchange, or
          // the duplicate callback attempt finishing first). `/auth/login` is
          // unmounted once a session exists, so replacing there would throw; the
          // destination is chosen from the session that actually exists now.
          void supabase.auth.getSession().then(({ data }) => {
            if (!active) return;
            router.replace(data.session ? APP_HOME : AUTH_HOME);
          }).catch(() => {
            if (active) router.replace(AUTH_HOME);
          });
        }, 4000);
      }
    };

    void finishAuthentication();

    return () => {
      active = false;

      if (redirectTimer !== undefined) {
        clearTimeout(redirectTimer);
      }
    };
  }, [
    params.access_token,
    params.code,
    params.error,
    params.error_code,
    params.error_description,
    params.flow,
    params.refresh_token,
    params.token,
    params.token_hash,
    params.type,
    router,
  ]);

  return (
    <Screen
      scroll={false}
      contentStyle={{ alignItems: 'center', justifyContent: 'center', gap: 14 }}
    >
      {failed ? (
        <View style={styles.errorWrap}>
          <ErrorState
            title={tx('Sign-in could not be completed', 'साइन-इन पूरा गर्न सकिएन')}
            message={message}
          />
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            {tx('Taking you back to sign in…', 'तपाईंलाई साइन-इनमा फर्काउँदै…')}
          </Text>
        </View>
      ) : (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Skeleton variant="circle" width={44} height={44} />
          <Skeleton lines={1} width={220} />
          <Text style={[styles.message, { color: colors.textSecondary }]}>{message}</Text>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loadingWrap: { alignItems: 'center', gap: 14, maxWidth: 480 },
  errorWrap: { width: '100%', maxWidth: 480, alignItems: 'center', gap: 12 },
  message: { textAlign: 'center', lineHeight: 21 },
  hint: { fontSize: 12, opacity: 0.75, textAlign: 'center' },
});

