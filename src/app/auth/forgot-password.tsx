import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/theme/theme-context';
import { Button, Screen, ScreenHeader, Input, useToast, ErrorState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { passwordSchema } from '@/lib/schemas';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { BrandLogo } from '@/components/brand-logo';
import { useLanguage } from '@/lib/i18n';

export default function ForgotPasswordScreen() {
  const { colors, spacing, radii, fontSize } = useTheme();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const router = useRouter();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { sendRecoveryOTP, completePasswordRecovery, isLoading, error } = useAuth();
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleSendCode = async () => {
    if (codeSent && resendCooldown > 0) return;
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to send the code.', 'तपाईं अफलाइन हुनुहुन्छ। कोड पठाउन पुनः जोडिनुहोस्।'));
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError(tx('Enter a valid email address.', 'मान्य इमेल ठेगाना लेख्नुहोस्।'));
      return;
    }
    setFieldError(null);
    try {
      if (await sendRecoveryOTP(email.trim())) {
        setCodeSent(true);
        setResendCooldown(60);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Could not send the recovery code. Please try again.', 'रिकभरी कोड पठाउन सकिएन। फेरि प्रयास गर्नुहोस्।');
      setFieldError(message);
      toast.error(message, tx('Send recovery code', 'रिकभरी कोड पठाउनुहोस्'));
    }
  };

  const handleResetPassword = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldError(tx('Enter the 6-digit code sent to your email.', 'तपाईंको इमेलमा पठाइएको ६ अङ्कको कोड लेख्नुहोस्।'));
      return;
    }
    const parsedPassword = passwordSchema.safeParse(password);
    if (!parsedPassword.success) {
      setFieldError(parsedPassword.error.issues[0]?.message ?? tx('Choose a valid password.', 'मान्य पासवर्ड छान्नुहोस्।'));
      return;
    }
    if (password !== confirmPassword) {
      setFieldError(tx('Passwords do not match.', 'पासवर्डहरू मेल खाँदैनन्।'));
      return;
    }
    setFieldError(null);
    try {
      if (await completePasswordRecovery(email.trim(), otp.trim(), password)) setCompleted(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Could not update your password. Please try again.', 'पासवर्ड अद्यावधिक गर्न सकिएन। फेरि प्रयास गर्नुहोस्।');
      setFieldError(message);
      toast.error(message, tx('Update password', 'पासवर्ड अद्यावधिक गर्नुहोस्'));
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <Screen contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}>
        <ErrorState
          title={tx('Service unavailable', 'सेवा अनुपलब्ध')}
          message={tx('Password recovery is temporarily unavailable. Please try again later.', 'पासवर्ड रिकभरी अहिलेका लागि अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।')}
        />
      </Screen>
    );
  }

  return (
    <Screen
      header={<ScreenHeader title={tx('Forgot Password', 'पासवर्ड बिर्सनुभयो')} back={{ fallback: '/auth/login' }} />}
      contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}
    >
      <View style={styles.logoWrap}>
        <BrandLogo
          size={72}
          caption={completed ? tx('Password updated', 'पासवर्ड अद्यावधिक भयो') : tx('Forgot Password', 'पासवर्ड बिर्सनुभयो')}
        />
      </View>

      <Text style={[styles.instruction, { color: colors.textSecondary, fontSize: fontSize.body }]}>
        {completed
          ? tx('Your password has been changed. Sign in with your new password.', 'तपाईंको पासवर्ड परिवर्तन भयो। नयाँ पासवर्डले साइन इन गर्नुहोस्।')
          : codeSent
            ? tx(`Enter the 6-digit code sent to ${email}, then choose a new password.`, `${email} मा पठाइएको ६ अङ्कको कोड लेख्नुहोस्, त्यसपछि नयाँ पासवर्ड छान्नुहोस्।`)
            : tx('Enter your account email and we’ll send you a 6-digit recovery code.', 'आफ्नो खाताको इमेल लेख्नुहोस्, हामी तपाईंलाई ६ अङ्कको रिकभरी कोड पठाउनेछौं।')}
      </Text>

      {!completed && (
        <View style={styles.form}>
          <Input
            label={tx('Email Address', 'इमेल ठेगाना')}
            value={email}
            onChangeText={setEmail}
            placeholder="your@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            leftIcon="mail-outline"
            editable={!codeSent}
          />
          {codeSent && (
            <>
              <Input
                label={tx('Email verification code', 'इमेल प्रमाणीकरण कोड')}
                value={otp}
                onChangeText={(value) => setOtp(value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={6}
                leftIcon="key-outline"
              />
              <Input
                label={tx('New Password', 'नयाँ पासवर्ड')}
                value={password}
                onChangeText={(value) => { setPassword(value); if (fieldError) setFieldError(null); }}
                placeholder={tx('At least 10 characters', 'कम्तीमा १० अक्षर')}
                secureTextEntry={!showPassword}
                rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
                onRightIconPress={() => setShowPassword((prev) => !prev)}
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                leftIcon="lock-closed-outline"
              />
              <Input
                label={tx('Confirm Password', 'पासवर्ड पुष्टि गर्नुहोस्')}
                value={confirmPassword}
                onChangeText={(value) => { setConfirmPassword(value); if (fieldError) setFieldError(null); }}
                placeholder={tx('Re-enter your new password', 'नयाँ पासवर्ड फेरि लेख्नुहोस्')}
                secureTextEntry={!showConfirmPassword}
                rightIcon={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                onRightIconPress={() => setShowConfirmPassword((prev) => !prev)}
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                leftIcon="lock-closed-outline"
              />
            </>
          )}

          {(error || fieldError) && (
            <View
              style={[styles.errorBox, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm2 }]}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              <Text style={[styles.errorText, { color: colors.danger, fontSize: fontSize.note }]}>
                {fieldError ?? error}
              </Text>
            </View>
          )}

          <Button
            label={codeSent ? tx('Verify code & update password', 'कोड पुष्टि गरी पासवर्ड अद्यावधिक गर्नुहोस्') : tx('Send recovery code', 'रिकभरी कोड पठाउनुहोस्')}
            variant="primary"
            size="lg"
            block
            onPress={() => void (codeSent ? handleResetPassword() : handleSendCode())}
            loading={isLoading}
            disabled={isLoading}
          />

          {codeSent && (
            <Button
              label={resendCooldown > 0 ? tx(`Resend in ${resendCooldown}s`, `${resendCooldown} सेकेन्डमा फेरि पठाउनुहोस्`) : tx('Resend Code', 'कोड फेरि पठाउनुहोस्')}
              variant="ghost"
              size="sm"
              onPress={() => void handleSendCode()}
              disabled={isLoading || resendCooldown > 0}
            />
          )}
        </View>
      )}

      <View style={styles.backRow}>
        <Button
          label={completed ? tx('Back to Sign In', 'साइन इनमा फर्कनुहोस्') : tx('Back to Sign In', 'साइन इनमा फर्कनुहोस्')}
          variant="ghost"
          size="sm"
          onPress={() => router.replace('/auth/login')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logoWrap: { alignItems: 'center', marginBottom: 24 },
  instruction: { textAlign: 'center', marginBottom: 24, lineHeight: 20 },
  form: { gap: 16 },
  errorBox: { padding: 12 },
  errorText: { lineHeight: 18 },
  backRow: { alignItems: 'center', marginTop: 16 },
});
