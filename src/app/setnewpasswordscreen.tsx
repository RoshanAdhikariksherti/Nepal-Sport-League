import { friendlyError } from '@/lib/errors';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { passwordSchema } from '@/lib/schemas';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme/theme-context';
import { Button, Screen, ScreenHeader, Input, useToast } from '@/components/ui';
import { useLanguage } from '@/lib/i18n';
import { BrandLogo } from '@/components/brand-logo';
import { readHashParams } from '@/lib/auth-links';

export default function SetNewPasswordScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const toast = useToast();
  const styles = useMemo(() => StyleSheet.create({
    wrap: { justifyContent: 'center', paddingTop: spacing.base },
    logoWrap: { alignItems: 'center', marginBottom: spacing.xl },
    instruction: { fontSize: fontSize.body, color: colors.textSecondary, lineHeight: 20, textAlign: 'center', marginBottom: spacing.xl },
    form: { gap: spacing.base },
    notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radii.sm2 },
    noticeText: { fontSize: fontSize.note, fontWeight: fontWeight.medium, flex: 1, lineHeight: 18 },
    backRow: { alignItems: 'center', marginTop: spacing.xl },
  }), [colors, spacing, radii, fontSize, fontWeight]);

  const router = useRouter();
  const params = useLocalSearchParams<{ recovery?: string }>();

  // Handle a deep link whose tokens live in the URL fragment (recovery link).
  const hashParams = useMemo(() => readHashParams(), []);
  const hasAccessToken = Boolean(hashParams.access_token && hashParams.refresh_token);

  const [recoveryReady, setRecoveryReady] = useState(params.recovery === 'verified' || hasAccessToken);
  const [checkingSession, setCheckingSession] = useState(!hasAccessToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let authEventSeen = false;

    if (hasAccessToken) {
      void (async () => {
        try {
          const { error } = await supabase.auth.setSession({
            access_token: hashParams.access_token!,
            refresh_token: hashParams.refresh_token!,
          });
          if (!active) return;
          if (!error) setRecoveryReady(true);
          setCheckingSession(false);
        } catch (error) {
          console.error('[setnewpassword] setSession from recovery link failed', error);
          if (!active) return;
          setCheckingSession(false);
        }
      })();
      return;
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' && session) setRecoveryReady(true);
      if (event === 'SIGNED_OUT') setRecoveryReady(false);
      authEventSeen = true;
      setCheckingSession(false);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (!error && data.session && params.recovery === 'verified') setRecoveryReady(true);
      if (!authEventSeen) setCheckingSession(false);
    }).catch((error) => {
      console.error('[setnewpassword] getSession check failed', error);
      if (active && !authEventSeen) setCheckingSession(false);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [params.recovery, hasAccessToken, hashParams]);

  const updatePassword = async () => {
    const passwordResult = passwordSchema.safeParse(password);
    if (!passwordResult.success) {
      setFieldError(passwordResult.error.issues[0]?.message ?? tx('Use a stronger password (10+ chars with upper, lower & a number).', 'अझ बलियो पासवर्ड प्रयोग गर्नुहोस् (ठूला-साना अक्षर र अंक सहित १०+ अक्षर)।'));
      return;
    }
    if (password !== confirm) {
      setFieldError(tx('Passwords do not match. Enter the same password in both fields.', 'पासवर्ड मिलेन। दुवै ठाउँमा एउटै पासवर्ड लेख्नुहोस्।'));
      return;
    }
    if (busy || !isSupabaseConfigured || !recoveryReady) return;
    setFieldError(null);
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) throw signOutError;
      toast.success(tx('Password updated. Log in with your new password.', 'पासवर्ड अद्यावधिक भयो। आफ्नो नयाँ पासवर्डले लग इन गर्नुहोस्।'));
      router.replace('/auth/login');
    } catch (error) {
      setFieldError(friendlyError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<ScreenHeader title={tx('Set new password', 'नयाँ पासवर्ड राख्नुहोस्')} back={{ fallback: '/auth/login' }} />}>
      <View style={styles.wrap}>
        <View style={styles.logoWrap}>
          <BrandLogo size={80} caption={tx('Secure your account', 'आफ्नो खाता सुरक्षित गर्नुहोस्')} />
        </View>

        <Text style={styles.instruction}>
          {checkingSession
            ? tx('Checking your verification session…', 'तपाईंको प्रमाणीकरण सेसन जाँचिँदै…')
            : recoveryReady
              ? tx('Choose a strong password with at least 10 characters, including uppercase, lowercase and a number.', 'ठूला-साना अक्षर र अंक सहित कम्तीमा १० अक्षरको बलियो पासवर्ड रोज्नुहोस्।')
              : tx('Your password reset verification is missing or expired. Request a new 6-digit email code to continue.', 'तपाईंको पासवर्ड रिसेट प्रमाणीकरण छैन वा म्याद सकिएको छ। अगाडि बढ्न नयाँ ६ अंकको इमेल कोड अनुरोध गर्नुहोस्।')}
        </Text>

        {recoveryReady ? (
          <View style={styles.form}>
            <Input
              label={tx('New password', 'नयाँ पासवर्ड')}
              value={password}
              onChangeText={(value) => { setPassword(value); if (fieldError) setFieldError(null); }}
              placeholder={tx('At least 10 characters', 'कम्तीमा १० अक्षर')}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              leftIcon="lock-closed-outline"
              rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
              onRightIconPress={() => setShowPassword((v) => !v)}
            />
            <Input
              label={tx('Confirm password', 'पासवर्ड पुष्टि गर्नुहोस्')}
              value={confirm}
              onChangeText={(value) => { setConfirm(value); if (fieldError) setFieldError(null); }}
              placeholder={tx('Re-enter your password', 'आफ्नो पासवर्ड फेरि लेख्नुहोस्')}
              secureTextEntry={!showConfirm}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              leftIcon="lock-closed-outline"
              rightIcon={showConfirm ? 'eye-off-outline' : 'eye-outline'}
              onRightIconPress={() => setShowConfirm((v) => !v)}
            />

            {fieldError && (
              <View
                style={[styles.notice, { backgroundColor: colors.dangerSoft }]}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
              >
                <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
                <Text style={[styles.noticeText, { color: colors.danger }]}>{fieldError}</Text>
              </View>
            )}

            {!isSupabaseConfigured && (
              <View style={[styles.notice, { backgroundColor: colors.warningSoft }]} accessibilityRole="alert">
                <Ionicons name="cloud-offline-outline" size={16} color={colors.warningAccent} />
                <Text style={[styles.noticeText, { color: colors.warningAccent }]}>
                  {tx('Password reset is temporarily unavailable. Please try again later.', 'पासवर्ड रिसेट अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।')}
                </Text>
              </View>
            )}

            <Button
              label={busy ? undefined : tx('Reset password', 'पासवर्ड रिसेट गर्नुहोस्')}
              variant="primary"
              size="lg"
              block
              onPress={() => void updatePassword()}
              disabled={busy || !isSupabaseConfigured || checkingSession}
            >
              {busy ? <ActivityIndicator size="small" color={colors.onPrimary} /> : null}
            </Button>
          </View>
        ) : !checkingSession ? (
          <Button
            label={tx('Get 6-digit reset code', '६ अंकको रिसेट कोड पाउनुहोस्')}
            variant="primary"
            size="lg"
            block
            onPress={() => router.replace('/auth/forgot-password')}
          />
        ) : null}

        <View style={styles.backRow}>
          <Button
            label={tx('Back to Sign In', 'साइन इनमा फर्कनुहोस्')}
            variant="ghost"
            size="sm"
            onPress={() => router.replace('/auth/login')}
          />
        </View>
      </View>
    </Screen>
  );
}
