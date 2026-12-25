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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useLanguage } from '@/lib/i18n';
import { passwordSchema } from '@/lib/schemas';
import { BrandLogo } from '@/components/brand-logo';
import { PasswordRequirements } from '@/components/auth/PasswordRequirements';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

const EMAIL_RE = /^\S+@\S+\.\S+$/;

function firstParam(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function ForgotPasswordScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const { sendRecoveryOTP, completePasswordRecovery, isLoading, error, clearError } = useAuth();

  const paramEmail = firstParam(params.email);
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? paramEmail;
  const setEmail = (next: string) => setEmailOverride(next);
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [resentNotice, setResentNotice] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [fieldErrorKey, setFieldErrorKey] = useState<string | null>(null);

  const otpRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const resetErrors = () => {
    if (fieldErrorKey) setFieldErrorKey(null);
    if (error) clearError();
  };

  const handleSendCode = async (isResend = false) => {
    Keyboard.dismiss();
    if (codeSent && resendCooldown > 0) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setFieldErrorKey('auth.validation.validEmail');
      return;
    }
    resetErrors();
    setResentNotice(false);
    if (await sendRecoveryOTP(cleanEmail)) {
      setCodeSent(true);
      setResendCooldown(60);
      if (isResend) setResentNotice(true);
    }
  };

  const handleResetPassword = async () => {
    Keyboard.dismiss();
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setFieldErrorKey('auth.validation.validEmail');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldErrorKey('auth.validation.emailOtpSent6Digits');
      return;
    }
    const parsedPassword = passwordSchema.safeParse(password);
    if (!parsedPassword.success) {
      setFieldErrorKey('auth.validation.passwordStrong');
      return;
    }
    if (password !== confirmPassword) {
      setFieldErrorKey('auth.validation.passwordsMismatch');
      return;
    }
    resetErrors();
    if (await completePasswordRecovery(cleanEmail, otp.trim(), password)) {
      setOtp('');
      setPassword('');
      setConfirmPassword('');
      setCompleted(true);
    }
  };

  const handleChangeEmail = () => {
    setCodeSent(false);
    setResentNotice(false);
    setOtp('');
    setPassword('');
    setConfirmPassword('');
    setResendCooldown(0);
    resetErrors();
  };

  const displayError = fieldErrorKey ? t(fieldErrorKey) : error;

  return (
    <Screen
      header={
        <View style={styles.header}>
          <BackButton fallback="/auth/login" />
          <Text style={[styles.headerTitle, { color: tc.cardText }]}>
            {t('auth.forgot.title')}
          </Text>
          <View style={styles.headerSpacer} />
        </View>
      }
    >
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <View style={styles.content}>
          <View style={styles.logoContainer}>
            <BrandLogo
              size={76}
              caption={
                completed
                  ? t('auth.forgot.captionCompleted')
                  : t('auth.forgot.captionPending')
              }
            />
          </View>

          <Text style={[styles.instruction, { color: tc.mutedText }]}>
            {completed
              ? t('auth.forgot.instructionCompleted')
              : codeSent
                ? t('auth.forgot.instructionCodeSent', {
                    email: email.trim().toLowerCase() || t('auth.forgot.yourEmailFallback'),
                  })
                : t('auth.forgot.instructionInitial')}
          </Text>

          {completed ? (
            <View style={[styles.successCard, { backgroundColor: tc.successSoft, borderColor: tc.success }]}>
              <Ionicons name="checkmark-circle" size={32} color={tc.success} />
              <Text style={[styles.successTitle, { color: tc.cardText }]}>
                {t('auth.forgot.successTitle')}
              </Text>
              <Text style={[styles.successBody, { color: tc.mutedText }]}>
                {t('auth.forgot.successBody')}
              </Text>
              <View style={styles.fullWidth}>
                <Button
                  label={t('auth.forgot.goToSignIn')}
                  variant="primary"
                  size="lg"
                  onPress={() =>
                    router.replace({
                      pathname: '/auth/login',
                      params: email.trim() ? { email: email.trim().toLowerCase() } : undefined,
                    })
                  }
                />
              </View>
            </View>
          ) : (
            <View style={styles.form}>
              <ConfigNotice feature={t('auth.forgot.feature')} />

              <Input
                label={t('auth.common.emailAddress')}
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  resetErrors();
                }}
                placeholder={t('auth.common.emailPlaceholder')}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                textContentType="emailAddress"
                returnKeyType={codeSent ? 'next' : 'done'}
                onSubmitEditing={() => {
                  if (codeSent) otpRef.current?.focus();
                  else void handleSendCode(false);
                }}
                leftIcon="mail-outline"
                editable={!codeSent}
              />

              {codeSent && (
                <>
                  <TouchableOpacity
                    style={styles.changeEmailLink}
                    onPress={handleChangeEmail}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.smallLinkText, { color: tc.primary }]}>
                      {t('auth.forgot.useDifferentEmail')}
                    </Text>
                  </TouchableOpacity>

                  <Input
                    ref={otpRef}
                    label={t('auth.forgot.emailCodeLabel')}
                    value={otp}
                    onChangeText={(value) => {
                      setOtp(value.replace(/\D/g, '').slice(0, 6));
                      resetErrors();
                    }}
                    placeholder="123456"
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    maxLength={6}
                    leftIcon="key-outline"
                  />

                  <Input
                    ref={passwordRef}
                    label={t('auth.forgot.newPasswordLabel')}
                    value={password}
                    onChangeText={(value) => {
                      setPassword(value);
                      resetErrors();
                    }}
                    placeholder={t('auth.forgot.newPasswordPlaceholder')}
                    secureTextEntry={!showPassword}
                    rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    onRightIconPress={() => setShowPassword((prev) => !prev)}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    autoCorrect={false}
                    textContentType="newPassword"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => confirmRef.current?.focus()}
                    leftIcon="lock-closed-outline"
                  />

                  <Input
                    ref={confirmRef}
                    label={t('auth.forgot.confirmNewPasswordLabel')}
                    value={confirmPassword}
                    onChangeText={(value) => {
                      setConfirmPassword(value);
                      resetErrors();
                    }}
                    placeholder={t('auth.forgot.confirmNewPasswordPlaceholder')}
                    secureTextEntry={!showConfirmPassword}
                    rightIcon={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                    onRightIconPress={() => setShowConfirmPassword((prev) => !prev)}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    autoCorrect={false}
                    textContentType="newPassword"
                    returnKeyType="done"
                    onSubmitEditing={() => void handleResetPassword()}
                    leftIcon="lock-closed-outline"
                  />

                  <PasswordRequirements password={password} confirmPassword={confirmPassword} />
                </>
              )}

              {resentNotice && (
                <View style={[styles.infoBanner, { backgroundColor: tc.successSoft }]}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={tc.success} />
                  <Text style={[styles.errorText, { color: tc.success }]}>
                    {t('auth.forgot.resentBanner')}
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
                label={
                  codeSent
                    ? t('auth.forgot.verifyAndUpdate')
                    : t('auth.forgot.sendRecoveryCode')
                }
                variant="primary"
                size="lg"
                onPress={() => void (codeSent ? handleResetPassword() : handleSendCode(false))}
                loading={isLoading}
                disabled={isLoading}
              />

              {codeSent ? (
                <TouchableOpacity
                  style={styles.resendLink}
                  onPress={() => void handleSendCode(true)}
                  disabled={isLoading || resendCooldown > 0}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.backText,
                      { color: tc.primary, opacity: resendCooldown > 0 ? 0.5 : 1 },
                    ]}
                  >
                    {resendCooldown > 0
                      ? t('auth.forgot.resendIn', { seconds: resendCooldown })
                      : t('auth.forgot.resend')}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.resendLink}
                  onPress={() => {
                    if (!EMAIL_RE.test(email.trim())) {
                      setFieldErrorKey('auth.validation.enterEmailThenCode');
                      return;
                    }
                    resetErrors();
                    setCodeSent(true);
                  }}
                  accessibilityRole="button"
                >
                  <Text style={[styles.smallLinkText, { color: tc.primary }]}>
                    {t('auth.forgot.alreadyHaveCode')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {!completed && (
            <TouchableOpacity
              style={styles.backLink}
              onPress={() => router.replace('/auth/login')}
              accessibilityRole="button"
            >
              <Text style={[styles.backText, { color: tc.primary }]}>
                {t('auth.common.backToSignInArrow')}
              </Text>
            </TouchableOpacity>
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
    marginBottom: 20,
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
  changeEmailLink: {
    alignSelf: 'flex-end',
    marginTop: -6,
  },
  smallLinkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
    flex: 1,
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
    marginBottom: 6,
  },
  fullWidth: {
    width: '100%',
  },
  backLink: {
    alignItems: 'center',
    marginTop: 18,
  },
  resendLink: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
