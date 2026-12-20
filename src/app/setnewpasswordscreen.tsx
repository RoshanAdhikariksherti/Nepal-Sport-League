import { friendlyError } from '@/lib/errors';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { passwordSchema } from '@/lib/schemas';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { Button, Screen, Input } from '@/components/ui';
import { BrandLogo } from '@/components/brand-logo';
import { readHashParams } from '@/lib/auth-links';

export default function SetNewPasswordScreen() {
  const tc = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12 },
    container: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
    content: { flex: 1, justifyContent: 'center' },
    logoContainer: { alignItems: 'center', marginBottom: 24 },
    instruction: {
      fontSize: 14,
      color: tc.mutedText,
      lineHeight: 20,
      textAlign: 'center',
      marginBottom: 24,
    },
    form: { gap: 16 },
    errorContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: 8,
      backgroundColor: tc.dangerSoft,
    },
    errorText: { fontSize: 12, fontWeight: '500', color: tc.danger, flex: 1 },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: 8,
      backgroundColor: tc.warningSoft,
    },
    noticeText: { fontSize: 12, fontWeight: '500', color: tc.warningAccent, flex: 1 },
    backLink: { alignItems: 'center', marginTop: 20 },
    backText: { fontSize: 14, fontWeight: '600', color: tc.primary },
  }), [tc]);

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
        } catch {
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
    }).catch(() => {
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
      Alert.alert(tx('Password updated', 'पासवर्ड अद्यावधिक भयो'), tx('Log in with your new password.', 'आफ्नो नयाँ पासवर्डले लग इन गर्नुहोस्।'));
      router.replace('/auth/login');
    } catch (error) {
      setFieldError(friendlyError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText, fontWeight: '700' }}>{tx('Set new password', 'नयाँ पासवर्ड राख्नुहोस्')}</Text></View>}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            <View style={styles.logoContainer}>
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
                  <View style={styles.errorContainer}>
                    <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                    <Text style={styles.errorText}>{fieldError}</Text>
                  </View>
                )}

                {!isSupabaseConfigured && (
                  <View style={styles.notice}>
                    <Ionicons name="cloud-offline-outline" size={16} color={tc.warningAccent} />
                    <Text style={styles.noticeText}>{tx('Password reset is temporarily unavailable. Please try again later.', 'पासवर्ड रिसेट अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।')}</Text>
                  </View>
                )}

                <Button
                  label={tx('Reset password', 'पासवर्ड रिसेट गर्नुहोस्')}
                  variant="primary"
                  size="lg"
                  onPress={() => void updatePassword()}
                  loading={busy}
                  disabled={busy || !isSupabaseConfigured || checkingSession}
                />
              </View>
            ) : !checkingSession ? (
              <Button
                label={tx('Get 6-digit reset code', '६ अंकको रिसेट कोड पाउनुहोस्')}
                variant="primary"
                size="lg"
                onPress={() => router.replace('/auth/forgot-password')}
              />
            ) : null}

            <TouchableOpacity
              style={styles.backLink}
              accessibilityRole="button"
              accessibilityLabel={tx('Back to sign in', 'साइन इनमा फर्कनुहोस्')}
              onPress={() => router.replace('/auth/login')}
            >
              <Text style={styles.backText}>{tx('← Back to Sign In', '← साइन इनमा फर्कनुहोस्')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
