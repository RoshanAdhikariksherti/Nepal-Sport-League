import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { getInitialAuthUrlParams, readHashParams } from '@/lib/auth-links';
import { useLanguage } from '@/lib/i18n';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Screen } from '@/components/ui';
import { BrandLogo } from '@/components/brand-logo';

const CALLBACK_KEYS = [
  'code',
  'token_hash',
  'token',
  'access_token',
  'refresh_token',
  'error',
  'error_code',
  'error_description',
] as const;

function firstParam(value?: string | string[]): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

// Legacy recovery entry point. Preserves any tokens/code/error params from query
// string, fragment, or initial deep link and forwards them to /auth/callback so
// recovery tokens are never silently dropped during redirect.
export default function ResetPasswordScreen() {
  const tc = useThemeColors();
  const { t } = useLanguage();
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const [status, setStatus] = useState<'checking' | 'verified' | 'missing'>('checking');

  useEffect(() => {
    let active = true;

    const resolveLink = async () => {
      const hash = readHashParams();
      const initial = await getInitialAuthUrlParams();
      if (!active) return;

      const merged: Record<string, string> = {};
      for (const [k, v] of Object.entries(initial)) {
        if (typeof v === 'string' && v) merged[k] = v;
      }
      for (const [k, v] of Object.entries(params)) {
        const val = firstParam(v);
        if (val) merged[k] = val;
      }
      for (const [k, v] of Object.entries(hash)) {
        if (v) merged[k] = v;
      }

      const hasCallbackPayload = CALLBACK_KEYS.some((key) => Boolean(merged[key]));
      if (hasCallbackPayload) {
        if (!merged.type && !merged.flow) {
          merged.type = 'recovery';
          merged.flow = 'recovery';
        }
        router.replace({ pathname: '/auth/callback', params: merged } as any);
        return;
      }

      if (merged.recovery === 'verified') {
        setStatus('verified');
        return;
      }

      setStatus('missing');
    };

    void resolveLink();
    return () => {
      active = false;
    };
  }, [params, router]);

  if (status === 'verified') {
    return <Redirect href={{ pathname: '/setnewpasswordscreen', params: { recovery: 'verified' } }} />;
  }

  return (
    <Screen
      header={
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: tc.cardText }]}>
            {t('auth.resetHelper.title')}
          </Text>
        </View>
      }
    >
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <BrandLogo
          size={76}
          caption={
            status === 'checking'
              ? t('auth.resetHelper.captionChecking')
              : t('auth.resetHelper.captionReady')
          }
        />
        <Text style={[styles.message, { color: tc.mutedText }]}>
          {status === 'checking'
            ? t('auth.resetHelper.checkingMessage')
            : t('auth.resetHelper.missingMessage')}
        </Text>

        {status === 'missing' && (
          <View style={styles.actions}>
            <Button
              label={t('auth.callback.requestResetCode')}
              variant="primary"
              size="lg"
              onPress={() => router.replace('/auth/forgot-password')}
            />
            <Button
              label={t('auth.resetHelper.verifiedSessionBtn')}
              variant="soft"
              size="md"
              onPress={() => router.replace('/setnewpasswordscreen')}
            />
            <TouchableOpacity
              style={styles.backLink}
              onPress={() => router.replace('/auth/login')}
              accessibilityRole="button"
            >
              <Text style={[styles.backText, { color: tc.primary }]}>
                {t('auth.common.backToSignInArrow')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 32,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 20,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 420,
  },
  actions: {
    width: '100%',
    maxWidth: 360,
    gap: 12,
    marginTop: 8,
  },
  backLink: {
    alignItems: 'center',
    marginTop: 6,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
