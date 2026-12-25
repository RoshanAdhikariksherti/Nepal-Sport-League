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
import { BackButton, Button, Screen, Input } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLanguage } from '@/lib/i18n';
import { usePostAuthRedirect } from '@/hooks/use-post-auth-redirect';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BrandLogo } from '@/components/brand-logo';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

const EMAIL_RE = /^\S+@\S+\.\S+$/;

function firstParam(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function VerifyEmailScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const { t } = useLanguage();
  const { verifyEmailOTP, resendSignupEmail, error, clearError } = useAuth();
  const params = useLocalSearchParams<{
    email?: string | string[];
    otp?: string | string[];
    token?: string | string[];
    sent?: string | string[];
  }>();

  const paramEmail = firstParam(params.email);
  const paramOtp = (firstParam(params.otp) || firstParam(params.token)).replace(/\D/g, '').slice(0, 6);
  const paramSent = firstParam(params.sent) === '1';

  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? paramEmail;
  const [otpOverride, setOtpOverride] = useState<string | null>(null);
  const otp = otpOverride ?? paramOtp;
  const setOtp = (next: string) => setOtpOverride(next);
  const [fieldErrorKey, setFieldErrorKey] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(paramSent ? 30 : 0);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [verified, setVerified] = useState(false);

  const otpRef = useRef<TextInput>(null);

  usePostAuthRedirect('/sportsselectscreen', verified, true);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const resetErrors = () => {
    if (fieldErrorKey) setFieldErrorKey(null);
    if (error) clearError();
  };

  const handleVerify = async () => {
    Keyboard.dismiss();
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.trim();
    if (!cleanEmail) {
      setFieldErrorKey('auth.validation.signupEmailRequired');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setFieldErrorKey('auth.validation.validEmail');
      return;
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      setFieldErrorKey('auth.validation.emailOtp6Digits');
      return;
    }
    resetErrors();
    setVerifying(true);
    try {
      const res = await verifyEmailOTP(cleanEmail, cleanOtp);
      if (res.success) {
        setVerified(true);
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    Keyboard.dismiss();
    if (resendCooldown > 0) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setFieldErrorKey('auth.validation.enterEmailThenResend');
      return;
    }
    resetErrors();
    setResent(false);
    setResending(true);
    try {
      const ok = await resendSignupEmail(cleanEmail);
      if (ok) {
        setResent(true);
        setResendCooldown(30);
      }
    } finally {
      setResending(false);
    }
  };

  const anyBusy = verifying || resending || verified;
  const displayError = fieldErrorKey ? t(fieldErrorKey) : error;

  return (
    <Screen
      header={
        <View style={styles.header}>
          <BackButton fallback="/auth/login" />
          <Text style={[styles.headerTitle, { color: tc.cardText }]}>
            {t('auth.verifyEmail.title')}
          </Text>
          <View style={styles.headerSpacer} />
        </View>
      }
    >
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <View style={styles.content}>
          <View style={styles.logoContainer}>
            <BrandLogo
              size={80}
              caption={
                verified
                  ? t('auth.verifyEmail.captionVerified')
                  : t('auth.verifyEmail.captionPending')
              }
            />
          </View>

          {verified ? (
            <View style={[styles.successCard, { backgroundColor: tc.successSoft, borderColor: tc.success }]}>
              <Ionicons name="checkmark-circle" size={32} color={tc.success} />
              <Text style={[styles.successTitle, { color: tc.cardText }]}>
                {t('auth.verifyEmail.successTitle')}
              </Text>
              <Text style={[styles.successBody, { color: tc.mutedText }]}>
                {t('auth.verifyEmail.successBody')}
              </Text>
            </View>
          ) : (
            <>
              <Text style={[styles.instruction, { color: tc.mutedText }]}>
                {t('auth.verifyEmail.instruction')}
              </Text>

              <View style={styles.form}>
                <ConfigNotice feature={t('auth.verifyEmail.feature')} />

                {(paramSent || resent) && !displayError && (
                  <View style={[styles.infoBanner, { backgroundColor: tc.successSoft }]}>
                    <Ionicons name="mail-open-outline" size={16} color={tc.success} />
                    <Text style={[styles.bannerText, { color: tc.success }]}>
                      {resent
                        ? t('auth.verifyEmail.resentBanner')
                        : email
                          ? t('auth.verifyEmail.sentBannerWithEmail', { email })
                          : t('auth.verifyEmail.sentBannerNoEmail')}
                    </Text>
                  </View>
                )}

                <Input
                  label={t('auth.common.emailAddress')}
                  value={email}
                  onChangeText={(val) => {
                    setEmailOverride(val);
                    resetErrors();
                  }}
                  placeholder={t('auth.common.emailPlaceholder')}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  textContentType="emailAddress"
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => otpRef.current?.focus()}
                  leftIcon="mail-outline"
                />

                <Input
                  ref={otpRef}
                  label={t('auth.common.verificationCode')}
                  value={otp}
                  onChangeText={(value) => {
                    setOtp(value.replace(/\D/g, '').slice(0, 6));
                    resetErrors();
                  }}
                  placeholder="123456"
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleVerify()}
                  maxLength={6}
                  leftIcon="key-outline"
                />

                {displayError && (
                  <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                    <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                    <Text style={[styles.errorText, { color: tc.danger }]}>{displayError}</Text>
                  </View>
                )}

                <Button
                  label={t('auth.verifyEmail.verifyAndContinue')}
                  variant="primary"
                  size="lg"
                  onPress={() => void handleVerify()}
                  loading={verifying}
                  disabled={anyBusy}
                />
              </View>

              <TouchableOpacity
                style={styles.resendLink}
                accessibilityRole="button"
                accessibilityLabel={t('auth.verifyEmail.resendA11y')}
                disabled={resendCooldown > 0 || anyBusy}
                onPress={() => void handleResend()}
              >
                <Text
                  style={[
                    styles.resendText,
                    { color: tc.primary, opacity: resendCooldown > 0 || anyBusy ? 0.5 : 1 },
                  ]}
                >
                  {resending
                    ? t('auth.verifyEmail.sendingCode')
                    : resendCooldown > 0
                      ? t('auth.verifyEmail.resendIn', { seconds: resendCooldown })
                      : t('auth.verifyEmail.resendCode')}
                </Text>
              </TouchableOpacity>

              <View style={styles.navRow}>
                <TouchableOpacity onPress={() => router.replace('/auth/signup')} accessibilityRole="button">
                  <Text style={[styles.navLinkText, { color: tc.mutedText }]}>
                    {t('auth.verifyEmail.changeDetailsPrompt')}
                    <Text style={{ color: tc.primary, fontWeight: '600' }}>
                      {t('auth.verifyEmail.backToSignup')}
                    </Text>
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={styles.navRow}>
                <TouchableOpacity onPress={() => router.replace('/auth/login')} accessibilityRole="button">
                  <Text style={[styles.navLinkText, { color: tc.mutedText }]}>
                    {t('auth.verifyEmail.alreadyVerifiedPrompt')}
                    <Text style={{ color: tc.primary, fontWeight: '600' }}>
                      {t('auth.common.signInLower')}
                    </Text>
                  </Text>
                </TouchableOpacity>
              </View>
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
  bannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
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
  resendLink: {
    alignItems: 'center',
    marginTop: 18,
  },
  resendText: {
    fontSize: 14,
    fontWeight: '600',
  },
  navRow: {
    alignItems: 'center',
    marginTop: 12,
  },
  navLinkText: {
    fontSize: 13,
  },
});