import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/theme/theme-context';
import { Button, Screen, ScreenHeader, Input, useToast, ErrorState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { normalizeNepalMobile } from '@/lib/phone';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { BrandLogo } from '@/components/brand-logo';
import { useLanguage } from '@/lib/i18n';

export default function VerifyWhatsAppScreen() {
  const { colors, spacing, radii, fontSize } = useTheme();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const router = useRouter();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { verifyWhatsAppOTP, sendWhatsAppOTP, isLoading, error } = useAuth();

  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const normalizedPhone = () => normalizeNepalMobile(phoneNumber);

  const handleSendOTP = async () => {
    if (cooldown > 0) return;
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to send the code.', 'तपाईं अफलाइन हुनुहुन्छ। कोड पठाउन पुनः जोडिनुहोस्।'));
      return;
    }
    const phone = normalizedPhone();
    if (!phone) {
      setFieldError(tx('Enter a valid phone number (for example 98XXXXXXXX).', 'मान्य फोन नम्बर लेख्नुहोस् (उदाहरण 98XXXXXXXX)।'));
      return;
    }
    setFieldError(null);
    setDevOtp(null);
    setSentTo(null);
    try {
      const result = await sendWhatsAppOTP(phone);
      if (result.ok) {
        setSentTo(phone);
        setCooldown(60);
        if (result.devOtp) setDevOtp(result.devOtp);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Could not send the code. Please try again.', 'कोड पठाउन सकिएन। फेरि प्रयास गर्नुहोस्।');
      setFieldError(message);
      toast.error(message, tx('Send OTP', 'OTP पठाउनुहोस्'));
    }
  };

  const handleVerify = async () => {
    const phone = normalizedPhone();
    if (!phone) {
      setFieldError(tx('Enter a valid phone number (for example 98XXXXXXXX).', 'मान्य फोन नम्बर लेख्नुहोस् (उदाहरण 98XXXXXXXX)।'));
      return;
    }
    if (sentTo && phone !== sentTo) {
      setFieldError(tx('The phone number changed. Request a code for this number.', 'फोन नम्बर परिवर्तन भयो। यस नम्बरका लागि कोड अनुरोध गर्नुहोस्।'));
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldError(tx('Enter the 6-digit verification code sent to your WhatsApp.', 'तपाईंको WhatsApp मा पठाइएको ६ अङ्कको प्रमाणीकरण कोड लेख्नुहोस्।'));
      return;
    }
    setFieldError(null);
    try {
      await verifyWhatsAppOTP(phone, otp.trim());
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Verification failed. Please try again.', 'पुष्टि असफल भयो। फेरि प्रयास गर्नुहोस्।');
      setFieldError(message);
      toast.error(message, tx('Verify', 'पुष्टि गर्नुहोस्'));
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <Screen contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}>
        <ErrorState
          title={tx('Service unavailable', 'सेवा अनुपलब्ध')}
          message={tx('Phone verification is temporarily unavailable. Please try again later.', 'फोन पुष्टि अहिलेका लागि अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।')}
        />
      </Screen>
    );
  }

  return (
    <Screen
      header={<ScreenHeader title={tx('Verify Phone', 'फोन पुष्टि गर्नुहोस्')} back={{ fallback: '/auth/login' }} />}
      contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}
    >
      <View style={styles.logoWrap}>
        <BrandLogo size={80} caption={tx('Verify Your Phone', 'आफ्नो फोन पुष्टि गर्नुहोस्')} />
      </View>

      <Text style={[styles.instruction, { color: colors.textSecondary, fontSize: fontSize.body }]}>
        {sentTo
          ? tx(`We sent a 6-digit code to ${sentTo} via WhatsApp. Enter it below to verify your account.`, `${sentTo} मा WhatsApp मार्फत ६ अङ्कको कोड पठायौं। खाता पुष्टि गर्न तल लेख्नुहोस्।`)
          : tx('Enter your WhatsApp number and we will send you a 6-digit verification code.', 'आफ्नो WhatsApp नम्बर लेख्नुहोस्, हामी तपाईंलाई ६ अङ्कको प्रमाणीकरण कोड पठाउनेछौं।')}
      </Text>

      <View style={styles.form}>
        <Input
          label={tx('Phone Number', 'फोन नम्बर')}
          value={phoneNumber}
          onChangeText={(value) => {
            setPhoneNumber(value);
            if (fieldError) setFieldError(null);
          }}
          placeholder="98XXXXXXXX"
          keyboardType="phone-pad"
          autoComplete="tel"
          leftIcon="call-outline"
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
          maxLength={6}
          leftIcon="key-outline"
        />

        {__DEV__ && devOtp && (
          <View
            style={[styles.notice, { backgroundColor: colors.warningSoft, borderRadius: radii.sm2 }]}
            accessibilityRole="alert"
          >
            <Text style={[styles.noticeText, { color: colors.warningAccent, fontSize: fontSize.note }]}>
              {tx('Dev mode — your code is', 'डेभ मोड — तपाईंको कोड हो')} {devOtp}
            </Text>
          </View>
        )}

        {(error || fieldError) && (
          <View
            style={[styles.notice, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm2 }]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Text style={[styles.noticeText, { color: colors.danger, fontSize: fontSize.note }]}>
              {error ?? fieldError}
            </Text>
          </View>
        )}

        <Button
          label={cooldown > 0 ? tx(`Resend Code (${cooldown}s)`, `कोड फेरि पठाउनुहोस् (${cooldown} सेकेन्ड)`) : tx('Send OTP', 'OTP पठाउनुहोस्')}
          variant="primary"
          size="lg"
          block
          onPress={() => void handleSendOTP()}
          loading={isLoading}
          disabled={isLoading || cooldown > 0}
          accessibilityLabel={cooldown > 0 ? `Resend Code in ${cooldown} seconds` : 'Send OTP code via WhatsApp'}
        />

        <Button
          label={tx('Verify', 'पुष्टि गर्नुहोस्')}
          variant="soft"
          size="lg"
          block
          onPress={() => void handleVerify()}
          loading={isLoading}
          disabled={isLoading || !otp.trim()}
          accessibilityLabel="Verify WhatsApp OTP code"
        />
      </View>

      <View style={styles.backRow}>
        <Button
          label={tx('Back to Sign In', 'साइन इनमा फर्कनुहोस्')}
          variant="ghost"
          size="sm"
          onPress={() => router.push('/auth/login')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logoWrap: { alignItems: 'center', marginBottom: 24 },
  instruction: { textAlign: 'center', marginBottom: 24, lineHeight: 20 },
  form: { gap: 16 },
  notice: { padding: 12 },
  noticeText: { lineHeight: 18 },
  backRow: { alignItems: 'center', marginTop: 16 },
});
