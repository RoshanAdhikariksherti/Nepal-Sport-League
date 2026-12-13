import { friendlyError } from '@/lib/errors';
import { useEffect, useState, useMemo } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn } from '@/lib/responsive';
import { authCallbackUrl } from '@/lib/auth-links';
import { useAuthSession } from '@/lib/auth-session';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

export default function VerifyAccountScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  title: { color: colors.text, fontSize: 22, fontWeight: 'bold' },
  sub: { color: colors.textMuted, marginTop: 8, marginBottom: 24, lineHeight: 20 },
  label: { color: colors.textSecondary, marginBottom: 6 },
  input: commonStyles.input,
  button: { backgroundColor: colors.accent, minHeight: 48, padding: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  buttonText: commonStyles.primaryButtonText,
  secondary: { alignItems: 'center', padding: 14 },
  secondaryText: { color: colors.accent, fontWeight: '600' },
  disabled: { opacity: 0.6 },
}), [colors]);

  const navigation = useAppNavigation();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { session } = useAuthSession();
  const [email, setEmail] = useState(params.email ?? session?.user.email ?? '');
  const [working, setWorking] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const resendEmail = async () => {
    if (cooldown > 0 || working) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      Alert.alert('Check your email', 'Enter a valid email address to resend the confirmation link.');
      return;
    }
    setWorking(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: { emailRedirectTo: authCallbackUrl('signup') },
      });
      if (error) throw error;
      setCooldown(60);
      Alert.alert('Confirmation email sent', 'Open the latest link on this device to verify your account.');
    } catch (error) {
      Alert.alert('Could not resend email', friendlyError(error));
    } finally {
      setWorking(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Verify your account</Text>
        <Text style={styles.sub}>We will send a confirmation link to your email. Open it on this device to finish signing in.</Text>
        <Text style={styles.label}>Email address</Text>
        <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="you@example.com" placeholderTextColor={colors.textPlaceholder} />
        <TouchableOpacity style={[styles.button, (working || !isSupabaseConfigured || cooldown > 0) && styles.disabled]} disabled={working || !isSupabaseConfigured || cooldown > 0} onPress={() => void resendEmail()}>
          {working ? <ActivityIndicator color={colors.background} /> : <Text style={styles.buttonText}>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend confirmation email'}</Text>}
        </TouchableOpacity>
        {!session ? <TouchableOpacity style={styles.secondary} onPress={() => router.push({ pathname: '/auth/verify-email', params: { email: email.trim() } })}><Text style={styles.secondaryText}>Enter 6-digit verification code</Text></TouchableOpacity> : null}
        {session ? <TouchableOpacity style={styles.secondary} onPress={() => navigation.navigate('SmsVerify')}><Text style={styles.secondaryText}>Verify mobile number instead</Text></TouchableOpacity> : null}
        {session ? <TouchableOpacity style={styles.secondary} onPress={() => navigation.navigate('VerifyWhatsApp')}><Text style={styles.secondaryText}>Verify with WhatsApp</Text></TouchableOpacity> : null}
        <TouchableOpacity style={styles.secondary} onPress={() => navigation.navigate('Login')}><Text style={styles.secondaryText}>Back to log in</Text></TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

