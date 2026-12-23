import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Keyboard,
  TextInput,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Screen, Input } from '@/components/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { usePostAuthRedirect } from '@/hooks/use-post-auth-redirect';
import { normalizeNepalMobile } from '@/lib/phone';
import { BrandLogo } from '@/components/brand-logo';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

function firstParam(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function VerifyWhatsAppScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ phone?: string | string[] }>();
  const { verifyWhatsAppOTP, sendWhatsAppOTP, error, clearError } = useAuth();

  const paramPhone = firstParam(params.phone);
  const [phoneOverride, setPhoneOverride] = useState<string | null>(null);
  const phoneNumber = phoneOverride ?? paramPhone;
  const setPhoneNumber = (next: string) => setPhoneOverride(next);
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);

  const otpRef = useRef<TextInput>(null);

  usePostAuthRedirect('/(tabs)/home', verified, true);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const resetErrors = () => {
    if (fieldError) setFieldError(null);
    if (error) clearError();
  };

  const normalizedPhone = () => normalizeNepalMobile(phoneNumber);
  const currentNorm = normalizedPhone();
  const phoneChangedAfterSend = Boolean(sentTo && currentNorm && currentNorm !== sentTo);

  const handleSendOTP = async () => {
    Keyboard.dismiss();
    if (cooldown > 0) return;
    const phone = normalizedPhone();
    if (!phone) {
      setFieldError('Enter a valid Nepali mobile number (for example 98XXXXXXXX).');
      return;
    }
    resetErrors();
    setDevOtp(null);
    setSentTo(null);
    setSending(true);
    try {
      const result = await sendWhatsAppOTP(phone);
      if (result.ok) {
        setSentTo(phone);
        setCooldown(60);
        if (result.devOtp) setDevOtp(result.devOtp);
        otpRef.current?.focus();
      }
    } finally {
      setSending(false);
    }
  };

  const handleVerify = async () => {
    Keyboard.dismiss();
    const phone = normalizedPhone();
    if (!phone) {
      setFieldError('Enter a valid Nepali mobile number (for example 98XXXXXXXX).');
      return;
    }
    if (sentTo && phone !== sentTo) {
      setFieldError('The phone number changed. Request a new code for this number.');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldError('Enter the 6-digit verification code sent to your WhatsApp.');
      return;
    }
    resetErrors();
    setVerifying(true);
    try {
      const res = await verifyWhatsAppOTP(phone, otp.trim());
      if (res.success) {
        setVerified(true);
      }
    } finally {
      setVerifying(false);
    }
  };

  const anyBusy = sending || verifying || verified;
  const displayError = fieldError ?? error;

  return (
    <Screen
      header={
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/auth/login'))}
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={24} color={tc.accent} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: tc.cardText }]}>Verify Phone</Text>
          <View style={styles.headerSpacer} />
        </View>
      }
    >
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <View style={styles.content}>
          <View style={styles.logoContainer}>
            <BrandLogo size={80} caption={verified ? 'Verified' : 'Verify Your Phone'} />
          </View>

          {verified ? (
            <View style={[styles.successCard, { backgroundColor: tc.successSoft, borderColor: tc.success }]}>
              <Ionicons name="checkmark-circle" size={32} color={tc.success} />
              <Text style={[styles.successTitle, { color: tc.cardText }]}>Phone Verified!</Text>
              <Text style={[styles.successBody, { color: tc.mutedText }]}>
                Signing you in and opening Nepal Sport League…
              </Text>
            </View>
          ) : (
            <>
              <Text style={[styles.instruction, { color: tc.mutedText }]}>
                {sentTo
                  ? `We sent a 6-digit code to ${sentTo} via WhatsApp. Enter it below to verify and sign in.`
                  : 'Enter your Nepal WhatsApp number (+977) and we will send you a 6-digit verification code.'}
              </Text>

              <View style={styles.form}>
                <ConfigNotice feature="WhatsApp OTP sign-in" />

                {sentTo && !phoneChangedAfterSend && !displayError && (
                  <View style={[styles.infoBanner, { backgroundColor: tc.successSoft }]}>
                    <Ionicons name="logo-whatsapp" size={16} color={tc.success} />
                    <Text style={[styles.errorText, { color: tc.success }]}>
                      Code sent to {sentTo} on WhatsApp.
                    </Text>
                  </View>
                )}

                {phoneChangedAfterSend && (
                  <View style={[styles.infoBanner, { backgroundColor: tc.warningSoft }]}>
                    <Ionicons name="warning-outline" size={16} color={tc.warning} />
                    <Text style={[styles.errorText, { color: tc.cardText }]}>
                      Phone number changed after sending. Request a new code for this number.
                    </Text>
                  </View>
                )}

                <Input
                  label="Phone Number (+977)"
                  value={phoneNumber}
                  onChangeText={(value) => {
                    setPhoneNumber(value);
                    resetErrors();
                  }}
                  placeholder="98XXXXXXXX"
                  hint="Enter a 10-digit Nepali mobile number (98/97/96...)"
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => {
                    if (!sentTo) void handleSendOTP();
                    else otpRef.current?.focus();
                  }}
                  leftIcon="call-outline"
                />

                <Input
                  ref={otpRef}
                  label="Verification Code"
                  value={otp}
                  onChangeText={(value) => {
                    setOtp(value.replace(/\D/g, '').slice(0, 6));
                    resetErrors();
                  }}
                  placeholder="123456"
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  returnKeyType="done"
                  onSubmitEditing={() => void handleVerify()}
                  maxLength={6}
                  leftIcon="key-outline"
                />

                {__DEV__ && devOtp && (
                  <View style={[styles.infoBanner, { backgroundColor: tc.warningSoft }]}>
                    <Ionicons name="flask-outline" size={16} color={tc.warningAccent} />
                    <Text style={[styles.errorText, { color: tc.warningAccent }]}>
                      Dev mode — your code is {devOtp}
                    </Text>
                  </View>
                )}

                {displayError && (
                  <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                    <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                    <Text style={[styles.errorText, { color: tc.danger }]}>{displayError}</Text>
                  </View>
                )}

                <Button
                  label={cooldown > 0 ? `Resend Code (${cooldown}s)` : sentTo ? 'Resend Code' : 'Send OTP'}
                  variant={sentTo && !phoneChangedAfterSend ? 'soft' : 'primary'}
                  size="lg"
                  onPress={() => void handleSendOTP()}
                  loading={sending}
                  disabled={anyBusy || cooldown > 0}
                  accessibilityLabel={
                    cooldown > 0
                      ? `Resend Code in ${cooldown} seconds`
                      : 'Send OTP code via WhatsApp'
                  }
                />

                <Button
                  label="Verify & Sign In"
                  variant={sentTo && !phoneChangedAfterSend ? 'primary' : 'soft'}
                  size="lg"
                  onPress={() => void handleVerify()}
                  loading={verifying}
                  disabled={anyBusy || otp.trim().length < 6}
                  accessibilityLabel="Verify WhatsApp OTP code"
                />
              </View>

              <TouchableOpacity
                style={styles.backLink}
                onPress={() => router.replace('/auth/login')}
                accessibilityRole="button"
                accessibilityLabel="Back to sign in screen"
              >
                <Text style={[styles.backText, { color: tc.primary }]}>← Back to Sign In</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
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
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 16,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  instruction: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
  },
  form: {
    gap: 14,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
  },
  successCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  successTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  successBody: {
    fontSize: 13,
    textAlign: 'center',
  },
  backLink: {
    alignItems: 'center',
    marginTop: 18,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
});