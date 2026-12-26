import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { passwordSchema } from '@/lib/schemas';
import { formColumn } from '@/lib/responsive';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { readHashParams } from '@/lib/auth-links';
import { BackButton } from '@/components/ui';
import { showToast } from '@/components/ui/Toast';
import { PasswordRequirements } from '@/components/auth/PasswordRequirements';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

function clearRecoveryUrlTokens() {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.hash) {
      url.hash = '';
      changed = true;
    }
    for (const key of ['access_token', 'refresh_token', 'token_hash', 'token', 'code']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
  } catch {
    if (window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }
}

export default function SetNewPasswordScreen() {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    flex: { flex: 1 },
    content: { flexGrow: 1, padding: 24, justifyContent: 'center' },
    title: { color: colors.text, fontSize: 22, fontWeight: 'bold' },
    sub: { color: colors.textMuted, marginBottom: 20, marginTop: 8, lineHeight: 20 },
    label: { color: colors.textSecondary, marginBottom: 6, marginTop: 8 },
    input: commonStyles.input,
    passwordRow: { position: 'relative', justifyContent: 'center' },
    passwordInput: { paddingRight: 48, width: '100%' },
    visibilityButton: { position: 'absolute', right: 6, top: 0, height: 48, width: 40, alignItems: 'center', justifyContent: 'center' },
    btn: commonStyles.primaryButton,
    btnText: commonStyles.primaryButtonText,
    disabled: { opacity: 0.6 },
    errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: colors.dangerSoft, padding: 12, borderRadius: 10, marginTop: 12 },
    errorText: { flex: 1, color: colors.danger, fontSize: 12.5, fontWeight: '500', lineHeight: 18 },
    spacer: { marginTop: 12 },
  }), [colors]);

  const router = useRouter();
  const params = useLocalSearchParams<{ recovery?: string }>();
  const confirmRef = useRef<TextInput>(null);

  const hashParams = useMemo(() => readHashParams(), []);
  const hasAccessToken = Boolean(hashParams.access_token && hashParams.refresh_token);

  const [recoveryReady, setRecoveryReady] = useState(params.recovery === 'verified');
  const [checkingSession, setCheckingSession] = useState(isSupabaseConfigured);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldError, setFieldError] = useState<{ key?: string; raw?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let authEventSeen = false;

    if (!isSupabaseConfigured) {
      return;
    }

    if (hasAccessToken) {
      void (async () => {
        try {
          const { error } = await supabase.auth.setSession({
            access_token: hashParams.access_token!,
            refresh_token: hashParams.refresh_token!,
          });
          clearRecoveryUrlTokens();
          if (!active) return;
          if (!error) {
            setRecoveryReady(true);
          } else {
            setFieldError({ raw: friendlyError(error) });
          }
        } catch (err) {
          clearRecoveryUrlTokens();
          if (!active) return;
          setFieldError({ raw: friendlyError(err) });
        } finally {
          if (active) setCheckingSession(false);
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
      if (!error && data.session && params.recovery === 'verified') {
        setRecoveryReady(true);
      } else if (params.recovery === 'verified' && !data.session) {
        setRecoveryReady(false);
      }
      if (!authEventSeen) setCheckingSession(false);
    }).catch(() => {
      if (active && !authEventSeen) setCheckingSession(false);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [params.recovery, hasAccessToken, hashParams]);

  const updatePassword = async () => {
    const passwordResult = passwordSchema.safeParse(password);
    if (!passwordResult.success) {
      setFieldError({ key: 'auth.validation.passwordStrong' });
      return;
    }
    if (password !== confirm) {
      setFieldError({ key: 'auth.validation.passwordsMismatch' });
      return;
    }
    if (busy || !isSupabaseConfigured || !recoveryReady) return;
    setFieldError(null);
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      // Revoke all sessions across devices after a password reset; fall back to
      // local sign-out only if the global call fails so the user is never trapped.
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'global' });
      if (signOutError) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      }
      showToast.success(t('auth.setNewPassword.toastBody'), t('auth.setNewPassword.toastTitle'));
      router.replace('/auth/login');
    } catch (error) {
      setFieldError({ raw: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  const resolvedError = fieldError?.key ? t(fieldError.key) : fieldError?.raw ?? null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={[{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8 }, formColumn]}>
        <BackButton fallback="/auth/login" />
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>
            {recoveryReady
              ? t('auth.setNewPassword.titleReady')
              : t('auth.setNewPassword.titleUnavailable')}
          </Text>
          {!recoveryReady && (
            <Text style={styles.sub}>
              {checkingSession
                ? t('auth.setNewPassword.checkingSession')
                : t('auth.setNewPassword.sessionExpired')}
            </Text>
          )}
          <ConfigNotice feature={t('auth.setNewPassword.feature')} />
          {recoveryReady && (
            <>
              <Text style={styles.sub}>{t('auth.setNewPassword.requirementsHint')}</Text>
              <Text style={styles.label}>{t('auth.forgot.newPasswordLabel')}</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  placeholder={t('auth.forgot.newPasswordPlaceholder')}
                  placeholderTextColor={colors.textPlaceholder}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={(value) => { setPassword(value); if (fieldError) setFieldError(null); }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="newPassword"
                  autoComplete="new-password"
                  returnKeyType="next"
                  onSubmitEditing={() => confirmRef.current?.focus()}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? t('auth.password.hide') : t('auth.password.show')
                  }
                  style={styles.visibilityButton}
                  onPress={() => setShowPassword((visible) => !visible)}
                >
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={21} color={colors.accent} />
                </TouchableOpacity>
              </View>
              <Text style={styles.label}>{t('auth.common.confirmPassword')}</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  ref={confirmRef}
                  style={[styles.input, styles.passwordInput]}
                  placeholder={t('auth.setNewPassword.confirmPlaceholder')}
                  placeholderTextColor={colors.textPlaceholder}
                  secureTextEntry={!showConfirm}
                  value={confirm}
                  onChangeText={(value) => { setConfirm(value); if (fieldError) setFieldError(null); }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="newPassword"
                  autoComplete="new-password"
                  returnKeyType="done"
                  onSubmitEditing={() => void updatePassword()}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    showConfirm ? t('auth.password.hideConfirm') : t('auth.password.showConfirm')
                  }
                  style={styles.visibilityButton}
                  onPress={() => setShowConfirm((visible) => !visible)}
                >
                  <Ionicons name={showConfirm ? 'eye-off-outline' : 'eye-outline'} size={21} color={colors.accent} />
                </TouchableOpacity>
              </View>
              <View style={styles.spacer}>
                <PasswordRequirements password={password} confirmPassword={confirm} />
              </View>
              {resolvedError && (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
                  <Text style={styles.errorText}>{resolvedError}</Text>
                </View>
              )}
              <TouchableOpacity
                style={[styles.btn, (busy || !isSupabaseConfigured || checkingSession) && styles.disabled]}
                disabled={busy || !isSupabaseConfigured || checkingSession}
                onPress={() => void updatePassword()}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={styles.btnText}>{t('auth.setNewPassword.submitBtn')}</Text>
                )}
              </TouchableOpacity>
            </>
          )}
          {!recoveryReady && !checkingSession && (
            <TouchableOpacity style={[styles.btn, styles.spacer]} onPress={() => router.replace('/auth/forgot-password')}>
              <Text style={styles.btnText}>{t('auth.setNewPassword.getCodeBtn')}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={{ alignItems: 'center', marginTop: 16 }} onPress={() => router.replace('/auth/login')}>
            <Text style={{ color: colors.accent, fontWeight: '600' }}>
              {t('auth.common.backToSignIn')}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

