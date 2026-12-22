import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/theme/theme-context';
import { Button, Screen, Input, useToast, ErrorState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { usePostAuthRedirect } from '@/hooks/use-post-auth-redirect';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { BrandLogo } from '@/components/brand-logo';
import { useLanguage } from '@/lib/i18n';

export default function LoginScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { signInWithEmail, signInWithGoogle, isLoading, error } = useAuth();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Smoothly retries redirect until the protected route is registered in the navigator
  usePostAuthRedirect('/(tabs)/home', loginSuccess, true);

  const handleLogin = async () => {
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to sign in.', 'तपाईं अफलाइन हुनुहुन्छ। साइन इन गर्न पुनः जोडिनुहोस्।'));
      return;
    }
    if (!email.trim() || !password) {
      setFieldError(tx('Enter your email and password to sign in.', 'साइन इन गर्न इमेल र पासवर्ड लेख्नुहोस्।'));
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError(tx('Enter a valid email address.', 'मान्य इमेल ठेगाना लेख्नुहोस्।'));
      return;
    }
    setFieldError(null);
    setEmailLoading(true);
    try {
      const res = await signInWithEmail(email.trim(), password);
      if (res?.success) {
        setLoginSuccess(true);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Sign in failed. Please try again.', 'साइन इन असफल भयो। फेरि प्रयास गर्नुहोस्।');
      setFieldError(message);
      toast.error(message, tx('Sign in', 'साइन इन'));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to continue.', 'तपाईं अफलाइन हुनुहुन्छ। जारी राख्न पुनः जोडिनुहोस्।'));
      return;
    }
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Google sign-in failed. Please try again.', 'Google साइन इन असफल भयो। फेरि प्रयास गर्नुहोस्।');
      toast.error(message, tx('Google sign-in', 'Google साइन इन'));
    } finally {
      setGoogleLoading(false);
    }
  };

  const isSubmitting = emailLoading || loginSuccess;
  const socialDisabled = isLoading || googleLoading || isSubmitting;

  if (!isSupabaseConfigured) {
    return (
      <Screen contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}>
        <ErrorState
          title={tx('Service unavailable', 'सेवा अनुपलब्ध')}
          message={tx('Sign-in is temporarily unavailable. Please try again later.', 'साइन इन अहिलेका लागि अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।')}
        />
      </Screen>
    );
  }

  return (
    <Screen
      contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}
    >
      <View style={styles.logoWrap}>
        <BrandLogo size={96} caption={tx('Welcome back', 'फेरि स्वागत छ')} />
      </View>

      <View style={styles.form}>
        <Input
          label={tx('Email', 'इमेल')}
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            if (fieldError) setFieldError(null);
          }}
          placeholder={tx('your@email.com', 'तपाईं@इमेल.com')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          leftIcon="mail-outline"
        />

        <Input
          label={tx('Password', 'पासवर्ड')}
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            if (fieldError) setFieldError(null);
          }}
          placeholder="••••••••"
          secureTextEntry={!showPassword}
          autoComplete="password"
          rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
          onRightIconPress={() => setShowPassword(!showPassword)}
          leftIcon="lock-closed-outline"
        />

        {(error || fieldError) && (
          <View
            style={[styles.errorBox, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm2 }]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Text style={[styles.errorText, { color: colors.danger, fontSize: fontSize.note }]}>
              {error ?? fieldError}
            </Text>
            {error && error.toLowerCase().includes('verify your email') && (
              <Button
                label={tx('Enter verification code', 'पुष्टि कोड लेख्नुहोस्')}
                variant="ghost"
                size="sm"
                onPress={() => router.push({ pathname: '/auth/verify-email', params: { email: email.trim() } })}
              />
            )}
          </View>
        )}

        <Button
          label={tx('Sign In', 'साइन इन')}
          variant="primary"
          size="lg"
          block
          onPress={() => void handleLogin()}
          loading={isSubmitting}
          disabled={isSubmitting}
        />

        <View style={styles.forgotRow}>
          <Button
            label={tx('Forgot password?', 'पासवर्ड बिर्सनुभयो?')}
            variant="ghost"
            size="sm"
            onPress={() => router.push('/auth/forgot-password')}
          />
        </View>
      </View>

      <View style={styles.divider}>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        <Text style={[styles.dividerText, { color: colors.textSecondary, fontSize: fontSize.note }]}>
          {tx('or continue with', 'वा यीबाट जारी राख्नुहोस्')}
        </Text>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
      </View>

      <View style={styles.socialButtons}>
        <Button
          label={googleLoading ? tx('Connecting…', 'जोडिँदैछ…') : tx('Continue with Google', 'Google बाट जारी राख्नुहोस्')}
          variant="outline"
          size="lg"
          block
          icon="logo-google"
          onPress={() => void handleGoogleSignIn()}
          loading={googleLoading}
          disabled={socialDisabled}
        />
        <Button
          label={tx('Continue with WhatsApp', 'WhatsApp बाट जारी राख्नुहोस्')}
          variant="outline"
          size="lg"
          block
          icon="logo-whatsapp"
          onPress={() => router.push('/auth/verify-whatsapp')}
          disabled={socialDisabled}
        />
      </View>

      <View style={styles.signupRow}>
        <Text style={{ color: colors.textSecondary, fontSize: fontSize.body, fontWeight: fontWeight.medium }}>
          {tx("Don't have an account? ", 'खाता छैन? ')}
        </Text>
        <Button
          label={tx('Sign up', 'साइन अप')}
          variant="ghost"
          size="sm"
          onPress={() => router.push('/auth/signup')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logoWrap: { alignItems: 'center', marginBottom: 32 },
  form: { gap: 16 },
  errorBox: { padding: 12, gap: 6 },
  errorText: { lineHeight: 18 },
  forgotRow: { alignItems: 'flex-end' },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: 24 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { marginHorizontal: 12 },
  socialButtons: { gap: 12 },
  signupRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 24, gap: 2 },
});
