import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { passwordSchema } from '@/lib/schemas';
import { formColumn } from '@/lib/responsive';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

import { readHashParams } from '@/lib/auth-links';

export default function SetNewPasswordScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  flex: { flex: 1 },
  content: { flexGrow: 1, padding: 24, justifyContent: 'center' },
  title: { color: colors.text, fontSize: 22, fontWeight: 'bold' },
  sub: { color: colors.textMuted, marginBottom: 20, marginTop: 8 },
  label: { color: colors.textSecondary, marginBottom: 6 },
  input: commonStyles.input,
  passwordRow: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 48, width: '100%' },
  visibilityButton: { position: 'absolute', right: 6, top: 0, height: 48, width: 40, alignItems: 'center', justifyContent: 'center' },
  btn: commonStyles.primaryButton,
  btnText: commonStyles.primaryButtonText,
  disabled: { opacity: 0.6 },
  notice: { color: colors.warning, textAlign: 'center', marginBottom: 14, lineHeight: 19 },
}), [colors]);

  const router = useRouter();
  const params = useLocalSearchParams<{ recovery?: string }>();
  
  // Check if we were navigated here directly with a deep link containing tokens in the fragment
  const hashParams = useMemo(() => readHashParams(), []);
  const hasAccessToken = Boolean(hashParams.access_token && hashParams.refresh_token);
  
  const [recoveryReady, setRecoveryReady] = useState(params.recovery === 'verified' || hasAccessToken);
  const [checkingSession, setCheckingSession] = useState(!hasAccessToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let authEventSeen = false;
    
    // If we have tokens in the URL fragment, try to process them immediately
    if (hasAccessToken) {
      void (async () => {
        try {
          const { error } = await supabase.auth.setSession({
            access_token: hashParams.access_token!,
            refresh_token: hashParams.refresh_token!,
          });
          
          if (!active) return;
          
          if (!error) {
            setRecoveryReady(true);
          }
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
      Alert.alert('Check your password', passwordResult.error.issues[0]?.message ?? 'Use a stronger password.');
      return;
    }
    if (password !== confirm) {
      Alert.alert('Passwords do not match', 'Enter the same password in both fields.');
      return;
    }
    if (busy || !isSupabaseConfigured || !recoveryReady) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) throw signOutError;
      Alert.alert('Password updated', 'Log in with your new password.');
      router.replace('/auth/login');
    } catch (error) {
      Alert.alert('Could not update password', friendlyError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8 }, formColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/auth/login'))}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{recoveryReady ? 'Set a new password' : 'Reset session unavailable'}</Text>
        {!recoveryReady && <Text style={styles.sub}>{checkingSession ? 'Checking your verification session…' : 'Your password reset verification is missing or expired. Request a new 6-digit email code to continue.'}</Text>}
        {recoveryReady && <>
        <Text style={styles.sub}>Use at least 10 characters with uppercase, lowercase, and a number.</Text>
        <Text style={styles.label}>New password</Text>
        <View style={styles.passwordRow}>
          <TextInput style={[styles.input, styles.passwordInput]} placeholder="At least 10 characters" placeholderTextColor={colors.textPlaceholder} secureTextEntry={!showPassword} value={password} onChangeText={setPassword} autoCapitalize="none" autoCorrect={false} textContentType="newPassword" autoComplete="new-password" />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} style={styles.visibilityButton} onPress={() => setShowPassword((visible) => !visible)}><Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={21} color={colors.accent} /></TouchableOpacity>
        </View>
        <Text style={styles.label}>Confirm password</Text>
        <View style={styles.passwordRow}>
          <TextInput style={[styles.input, styles.passwordInput]} placeholder="Re-enter password" placeholderTextColor={colors.textPlaceholder} secureTextEntry={!showConfirm} value={confirm} onChangeText={setConfirm} autoCapitalize="none" autoCorrect={false} textContentType="newPassword" autoComplete="new-password" />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={showConfirm ? 'Hide confirmation password' : 'Show confirmation password'} style={styles.visibilityButton} onPress={() => setShowConfirm((visible) => !visible)}><Ionicons name={showConfirm ? 'eye-off-outline' : 'eye-outline'} size={21} color={colors.accent} /></TouchableOpacity>
        </View>
        {!isSupabaseConfigured && <Text style={styles.notice}>Password reset is temporarily unavailable. Please try again later.</Text>}
        <TouchableOpacity style={[styles.btn, (busy || !isSupabaseConfigured) && styles.disabled]} disabled={busy || !isSupabaseConfigured || checkingSession} onPress={() => void updatePassword()}>
          {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.btnText}>Reset password</Text>}
        </TouchableOpacity>
        </>}
        {!recoveryReady && !checkingSession && <TouchableOpacity style={styles.btn} onPress={() => router.replace('/auth/forgot-password')}><Text style={styles.btnText}>Get 6-digit reset code</Text></TouchableOpacity>}
        <TouchableOpacity style={{ alignItems: 'center', marginTop: 16 }} onPress={() => router.replace('/auth/login')}>
          <Text style={{ color: colors.accent, fontWeight: '600' }}>Back to Sign In</Text>
        </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

