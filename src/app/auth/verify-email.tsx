import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme/theme-context';
import { Button, Screen, BackButton, Input } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BrandLogo } from '@/components/brand-logo';
import { useLanguage } from '@/lib/i18n';

export default function VerifyEmailScreen() {
  const { colors, radii, fontSize, fontWeight } = useTheme();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const router = useRouter();
  const { verifyEmailOTP, resendSignupEmail, isLoading, error } = useAuth();
  const params = useLocalSearchParams<{ email?: string | string[] }>();

  const paramEmail = Array.isArray(params.email) ? params.email[0] : (params.email ?? '');
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? paramEmail;
  const [otp, setOtp] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleVerify = async () => {
    if (!email.trim()) {
      setFieldError(tx('Enter the email address you signed up with.', 'सइन अप गर्दा प्रयोग गरेको इमेल ठेगाना लेख्नुहोस्।'));
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError(tx('Enter a valid email address.', 'मान्य इमेल ठेगाना लेख्नुहोस्।'));
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldError(tx('Enter the 6-digit code from the email.', 'इमेलबाट आएको ६ अङ्कको कोड लेख्नुहोस्।'));
      return;
    }
    setFieldError(null);
    await verifyEmailOTP(email.trim(), otp.trim());
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    if (!(/^\S+@\S+\.\S+$/.test(email.trim()))) {
      setFieldError(tx('Enter your email address first, then resend.', 'पहिले इमेल ठेगाना लेख्नुहोस्, त्यसपछि फेरि पठाउनुहोस्।'));
      return;
    }
    setResent(false);
    const ok = await resendSignupEmail(email.trim());
    if (ok) {
      setResent(true);
      setResendCooldown(30);
    }
  };

  const resendDisabled = resendCooldown > 0 || isLoading;

  return (
    <Screen
      contentStyle={{ justifyContent: 'center' }}
      header={
        <View style={styles.header}>
          <BackButton fallback="/auth/login" />
          <Text style={[styles.headerTitle, { color: colors.text, fontSize: fontSize.h3, fontWeight: fontWeight.bold }]}>
            {tx('Verify Email', 'इमेल पुष्टि गर्नुहोस्')}
          </Text>
        </View>
      }
    >
      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <BrandLogo size={80} caption={tx('Verify Your Email', 'आफ्नो इमेल पुष्टि गर्नुहोस्')} />
        </View>

        <Text style={[styles.instruction, { color: colors.textSecondary, fontSize: fontSize.body }]}>
          {tx('We\'ve sent a 6-digit code to your email address. Please enter it below to verify your account and continue.', 'तपाईंको इमेल ठेगानामा ६ अङ्कको कोड पठाइएको छ। खाता पुष्टि गरी जारी राख्न तल लेख्नुहोस्।')}
        </Text>

        <View style={styles.form}>
          <Input
            label={tx('Email Address', 'इमेल ठेगाना')}
            value={email}
            onChangeText={(val) => {
              setEmailOverride(val);
              if (fieldError) setFieldError(null);
            }}
            placeholder="your@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            leftIcon="mail-outline"
          />

          <Input
            label={tx('Verification Code', 'प्रमाणीकरण कोड')}
            value={otp}
            onChangeText={(value) => {
              setOtp(value.replace(/\D/g, '').slice(0, 6));
              if (fieldError) setFieldError(null);
            }}
            placeholder="123456"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            autoCorrect={false}
            maxLength={6}
            leftIcon="key-outline"
          />

          {(error || fieldError) && (
            <View
              style={[styles.errorContainer, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm2 }]}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger, fontSize: fontSize.note }]}>{error ?? fieldError}</Text>
            </View>
          )}

          <Button
            label={tx('Verify & Continue', 'पुष्टि गरी जारी राख्नुहोस्')}
            variant="primary"
            size="lg"
            block
            onPress={() => void handleVerify()}
            loading={isLoading}
            disabled={isLoading}
            accessibilityLabel={tx('Verify email and continue', 'इमेल पुष्टि गरी जारी राख्नुहोस्')}
          />
        </View>

        <Pressable
          onPress={() => void handleResend()}
          disabled={resendDisabled}
          accessibilityRole="button"
          accessibilityLabel={tx('Resend verification code', 'कोड फेरि पठाउनुहोस्')}
          hitSlop={8}
          style={({ pressed }) => [
            styles.resendLink,
            pressed && !resendDisabled && { opacity: 0.7 },
            resendDisabled && styles.disabled,
          ]}
        >
          <Text style={[styles.resendText, { color: colors.primary, fontSize: fontSize.body, fontWeight: fontWeight.semibold }]}>
            {resendCooldown > 0 ? tx(`Resend in ${resendCooldown}s`, `${resendCooldown} सेकेन्डमा फेरि पठाउनुहोस्`) : tx('Resend Code', 'कोड फेरि पठाउनुहोस्')}
          </Text>
        </Pressable>
        {resent && (
          <Text style={[styles.resendNote, { color: colors.textMuted, fontSize: fontSize.note }]}>{tx('A new code is on its way.', 'नयाँ कोड पठाइँदैछ।')}</Text>
        )}

        <View style={styles.navRow}>
          <Pressable
            onPress={() => router.replace('/auth/signup')}
            accessibilityRole="link"
            accessibilityLabel={tx('Back to Sign up', 'सइन अपमा फर्कनुहोस्')}
            hitSlop={8}
            style={({ pressed }) => [styles.navLink, pressed && { opacity: 0.7 }]}
          >
            <Text style={[styles.navLinkText, { color: colors.textMuted, fontSize: fontSize.note }]}>
              {tx('Need to change details?', 'विवरण परिवर्तन गर्नुपर्ने?')} <Text style={{ color: colors.primary, fontWeight: fontWeight.semibold }}>{tx('Back to Sign up', 'सइन अपमा फर्कनुहोस्')}</Text>
            </Text>
          </Pressable>
        </View>
        <View style={styles.navRow}>
          <Pressable
            onPress={() => router.replace('/auth/login')}
            accessibilityRole="link"
            accessibilityLabel={tx('Sign in', 'साइन इन')}
            hitSlop={8}
            style={({ pressed }) => [styles.navLink, pressed && { opacity: 0.7 }]}
          >
            <Text style={[styles.navLinkText, { color: colors.textMuted, fontSize: fontSize.note }]}>
              {tx('Already verified?', 'पहिले नै पुष्टि भइसकेको?')} <Text style={{ color: colors.primary, fontWeight: fontWeight.semibold }}>{tx('Sign in', 'साइन इन')}</Text>
            </Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { lineHeight: 24 },
  content: { flexGrow: 1, justifyContent: 'center' },
  logoContainer: { alignItems: 'center', marginBottom: 24 },
  instruction: { textAlign: 'center', marginBottom: 24, lineHeight: 20 },
  form: { gap: 16 },
  errorContainer: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  errorText: { flex: 1, lineHeight: 18 },
  resendLink: { alignItems: 'center', justifyContent: 'center', marginTop: 16, minHeight: 44 },
  resendText: { lineHeight: 20 },
  resendNote: { textAlign: 'center', marginTop: 6 },
  navRow: { alignItems: 'center', marginTop: 8 },
  navLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  navLinkText: { textAlign: 'center' },
  disabled: { opacity: 0.5 },
});
