import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { usePostAuthRedirect } from '@/hooks/use-post-auth-redirect';
import { syncProviderDisplayName } from '@/lib/auth-profile';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { getInitialAuthUrlParams, readHashParams } from '@/lib/auth-links';
import { Skeleton, SkeletonBlock } from '@/components/shimmer';
import { Button } from '@/components/ui';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

WebBrowser.maybeCompleteAuthSession();

function one(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

class LinkError extends Error {
  i18nKey?: string;
  constructor(message: string, i18nKey?: string) {
    super(message);
    this.name = 'LinkError';
    this.i18nKey = i18nKey;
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

const SENSITIVE_QUERY_KEYS = [
  'code',
  'token_hash',
  'token',
  'access_token',
  'refresh_token',
  'provider_token',
  'provider_refresh_token',
] as const;

const codeExchanges = new Map<string, Promise<void>>();
const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/;

/**
 * Removes sensitive OAuth/email tokens from both the URL fragment and query
 * string so they are not leaked via browser history or Referer headers.
 */
function clearSensitiveUrlParams() {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.hash) {
      url.hash = '';
      changed = true;
    }
    for (const key of SENSITIVE_QUERY_KEYS) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      const next = `${url.pathname}${url.search}`;
      window.history.replaceState(null, '', next);
    }
  } catch {
    if (window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }
}

function exchangeOAuthCode(code: string) {
  let exchange = codeExchanges.get(code);
  if (!exchange) {
    exchange = supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (error) throw error;
    });
    codeExchanges.set(code, exchange);
  }
  return exchange;
}

async function repairProviderProfileName() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (data.user) await syncProviderDisplayName(data.user);
}

async function waitForSession(timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { data } = await supabase.auth.getSession();
    if (data.session) return data.session;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

function statusKeyForFlow(type?: string, flow?: string): string {
  if (type === 'recovery' || flow === 'recovery') return 'auth.callback.statusRecovery';
  if (type === 'signup' || flow === 'signup') return 'auth.callback.statusSignup';
  if (type === 'invite') return 'auth.callback.statusInvite';
  if (type === 'email_change') return 'auth.callback.statusEmailChange';
  return 'auth.callback.statusDefault';
}

export default function AuthCallbackScreen() {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          backgroundColor: colors.background,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          gap: 14,
        },
        message: {
          color: colors.textSecondary,
          textAlign: 'center',
          lineHeight: 21,
          maxWidth: 460,
          fontSize: 15,
        },
        hint: {
          color: colors.textMuted,
          fontSize: 12,
          textAlign: 'center',
        },
        actions: {
          width: '100%',
          maxWidth: 320,
          gap: 10,
          marginTop: 8,
        },
        noticeWrap: {
          width: '100%',
          maxWidth: 420,
        },
      }),
    [colors],
  );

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
  const completedRef = useRef(false);

  const [statusKey, setStatusKey] = useState<string>('auth.callback.statusDefault');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [authComplete, setAuthComplete] = useState(false);
  const [recoveryFlow, setRecoveryFlow] = useState(false);
  const [signupFlow, setSignupFlow] = useState(false);
  const [failed, setFailed] = useState(false);
  const [failedRecovery, setFailedRecovery] = useState(false);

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
    if (completedRef.current) return;
    let active = true;

    const finishAuthentication = async () => {
      try {
        if (!isSupabaseConfigured) {
          throw new LinkError(
            'The backend is not configured yet. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to continue.',
            'auth.callback.notConfigured',
          );
        }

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

        const isRecovery = type === 'recovery' || flow === 'recovery';
        const isSignup = type === 'signup' || flow === 'signup';
        if (active) {
          setStatusKey(statusKeyForFlow(type, flow));
          if (isRecovery) setFailedRecovery(true);
        }

        if (authError || errorCode || errorDescription) {
          clearSensitiveUrlParams();
          throw new LinkError(
            errorDescription ||
              authError ||
              errorCode ||
              'Authentication was unsuccessful.',
            errorDescription || authError || errorCode ? undefined : 'auth.callback.unsuccessful',
          );
        }

        const { data: existingSession } = await supabase.auth.getSession();
        if (!active) return;

        // Fresh token_hash or different access_token must override an older session.
        const hasFreshTokenHash = Boolean(tokenHash);
        const hasDifferentAccessToken = Boolean(
          accessToken &&
            refreshToken &&
            existingSession.session?.access_token !== accessToken,
        );

        if (existingSession.session && !hasFreshTokenHash && !hasDifferentAccessToken) {
          try {
            await repairProviderProfileName();
          } catch (error) {
            void writeDiagnosticLog('auth.profile.name-sync', error);
          }
          clearSensitiveUrlParams();
          completedRef.current = true;
          if (isRecovery) setRecoveryFlow(true);
          else if (isSignup) setSignupFlow(true);
          setAuthComplete(true);
          return;
        }

        if (code) {
          await exchangeOAuthCode(code);
        } else if (tokenHash) {
          const otpType: OtpType = OTP_TYPES.includes(type as OtpType)
            ? (type as OtpType)
            : isRecovery
              ? 'recovery'
              : 'email';
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType,
          });
          if (error) throw error;
        } else if (accessToken && refreshToken) {
          if (!JWT_PATTERN.test(accessToken)) {
            throw new LinkError(
              'This link is incomplete or has expired. Please request a new link and try again.',
              'auth.callback.linkExpired',
            );
          }
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
        } else {
          throw new LinkError(
            'This link is incomplete or has expired. Please request a new link and try again.',
            'auth.callback.linkExpired',
          );
        }

        if (!active) return;

        try {
          await repairProviderProfileName();
        } catch (error) {
          void writeDiagnosticLog('auth.profile.name-sync', error);
        }

        clearSensitiveUrlParams();
        completedRef.current = true;

        if (isRecovery) {
          setRecoveryFlow(true);
        } else if (isSignup) {
          setSignupFlow(true);
        }

        setAuthComplete(true);
      } catch (err) {
        if (!active) return;

        clearSensitiveUrlParams();
        const linkErrorKey = err instanceof LinkError ? err.i18nKey : undefined;
        const resolvedError = linkErrorKey ? null : friendlyError(err);
        void writeDiagnosticLog('auth.callback', err);

        // If a session was actually established by a duplicate attempt, proceed.
        if (isSupabaseConfigured) {
          const session = await waitForSession();
          if (!active) return;
          if (session) {
            completedRef.current = true;
            setAuthComplete(true);
            return;
          }
        }

        if (linkErrorKey) {
          setStatusKey(linkErrorKey);
          setErrorMessage(null);
        } else {
          setErrorMessage(resolvedError);
        }
        setFailed(true);
      }
    };

    void finishAuthentication();

    return () => {
      active = false;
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

  const displayedMessage = errorMessage ?? t(statusKey);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.container}>
      {failed ? (
        <Ionicons
          name="alert-circle-outline"
          size={44}
          color={colors.dangerText}
          accessibilityLabel={t('auth.callback.errorIconA11y')}
        />
      ) : (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={t('auth.callback.progressA11y')}
        >
          <Skeleton style={{ alignItems: 'center' }}>
            <SkeletonBlock width={44} height={44} radius={22} />
          </Skeleton>
        </View>
      )}
      <Text style={styles.message} accessibilityLiveRegion="polite">{displayedMessage}</Text>
      {!isSupabaseConfigured && (
        <View style={styles.noticeWrap}>
          <ConfigNotice feature={t('auth.callback.feature')} />
        </View>
      )}
      {failed && (
        <View style={styles.actions}>
          {failedRecovery && (
            <Button
              label={t('auth.callback.requestResetCode')}
              variant="primary"
              size="md"
              onPress={() => router.replace('/auth/forgot-password')}
            />
          )}
          <Button
            label={t('auth.common.backToSignIn')}
            variant={failedRecovery ? 'soft' : 'primary'}
            size="md"
            onPress={() => router.replace('/auth/login')}
          />
          <TouchableOpacity
            onPress={() => router.replace('/auth/signup')}
            accessibilityRole="button"
            accessibilityLabel={t('auth.callback.needAccount')}
            style={{ alignItems: 'center', paddingVertical: 6 }}
          >
            <Text style={styles.hint}>{t('auth.callback.needAccount')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}
