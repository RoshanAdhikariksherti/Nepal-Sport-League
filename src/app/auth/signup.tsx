import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Keyboard,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Screen, Input } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { passwordSchema } from '@/lib/schemas';
import { BrandLogo } from '@/components/brand-logo';
import { PasswordRequirements } from '@/components/auth/PasswordRequirements';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const INVITE_6_RE = /^[A-Z0-9]{6}$/;
const INVITE_REFERRAL_RE = /^NSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function firstParam(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function SignupScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams<{
    invitationCode?: string | string[];
    code?: string | string[];
  }>();
  const { signUpWithEmail, signInWithGoogle, verifyInvitationCode, isLoading, error, clearError } = useAuth();

  const incomingCode = (firstParam(params.invitationCode) || firstParam(params.code)).trim().toUpperCase();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [invitationCodeOverride, setInvitationCodeOverride] = useState<string | null>(null);
  const invitationCode = invitationCodeOverride ?? incomingCode;
  const setInvitationCode = (next: string) => setInvitationCodeOverride(next);
  const [verifiedInviter, setVerifiedInviter] = useState<string | null>(null);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const inviteRef = useRef<TextInput>(null);

  const resetErrors = () => {
    if (fieldError) setFieldError(null);
    if (error) clearError();
  };

  const handleCheckCode = async () => {
    const cleanCode = invitationCode.trim().toUpperCase();
    if (!cleanCode) {
      setFieldError('Enter a referral or invitation code to check.');
      return;
    }
    if (!INVITE_6_RE.test(cleanCode) && !INVITE_REFERRAL_RE.test(cleanCode)) {
      setFieldError('Referral codes use format NSL-XXXX-XXXX or 6 alphanumeric characters.');
      return;
    }
    resetErrors();
    setVerifiedInviter(null);
    setVerifyingCode(true);
    try {
      const res = await verifyInvitationCode(cleanCode);
      if (res.success && res.invitationData) {
        const inv = res.invitationData as { inviter_name?: string | null; recipient_name?: string | null };
        setVerifiedInviter(inv.inviter_name || 'Verified inviter');
      } else {
        setFieldError(res.error || 'Invalid or expired invitation code.');
      }
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleSignup = async () => {
    Keyboard.dismiss();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = invitationCode.trim().toUpperCase();

    if (!cleanName || cleanName.length < 2) {
      setFieldError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setFieldError('Enter a valid email address.');
      return;
    }
    const passwordResult = passwordSchema.safeParse(password);
    if (!passwordResult.success) {
      setFieldError(
        passwordResult.error.issues[0]?.message ??
          'Choose a password with at least 10 characters, upper/lower case letters, and a number.',
      );
      return;
    }
    if (!confirmPassword || password !== confirmPassword) {
      setFieldError('Passwords do not match.');
      return;
    }
    if (cleanCode && !INVITE_6_RE.test(cleanCode) && !INVITE_REFERRAL_RE.test(cleanCode)) {
      setFieldError('Referral codes are format NSL-XXXX-XXXX or 6 characters.');
      return;
    }

    resetErrors();
    setSubmitting(true);
    try {
      await signUpWithEmail(cleanEmail, password, cleanName, cleanCode || undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    resetErrors();
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } finally {
      setGoogleLoading(false);
    }
  };

  const anyBusy = submitting || googleLoading || verifyingCode || isLoading;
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
          <Text style={[styles.headerTitle, { color: tc.cardText }]}>Create Account</Text>
          <View style={styles.headerSpacer} />
        </View>
      }
    >
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <View style={styles.content}>
          <View style={styles.logoContainer}>
            <BrandLogo size={88} caption="Create your account" />
          </View>

          <View style={styles.form}>
            <ConfigNotice feature="Account signup" />

            <Input
              label="Full Name"
              value={name}
              onChangeText={(text) => {
                setName(text);
                resetErrors();
              }}
              placeholder="Suman Gurung"
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => emailRef.current?.focus()}
              leftIcon="person-outline"
            />

            <Input
              ref={emailRef}
              label="Email"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                resetErrors();
              }}
              placeholder="your@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              textContentType="emailAddress"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => passwordRef.current?.focus()}
              leftIcon="mail-outline"
            />

            <Input
              ref={passwordRef}
              label="Password"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                resetErrors();
              }}
              placeholder="10+ chars, upper/lower & number"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="new-password"
              autoCorrect={false}
              textContentType="newPassword"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => confirmRef.current?.focus()}
              rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
              onRightIconPress={() => setShowPassword((prev) => !prev)}
              leftIcon="lock-closed-outline"
            />

            <Input
              ref={confirmRef}
              label="Confirm Password"
              value={confirmPassword}
              onChangeText={(text) => {
                setConfirmPassword(text);
                resetErrors();
              }}
              placeholder="Re-enter your password"
              secureTextEntry={!showConfirmPassword}
              autoCapitalize="none"
              autoComplete="new-password"
              autoCorrect={false}
              textContentType="newPassword"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => inviteRef.current?.focus()}
              rightIcon={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
              onRightIconPress={() => setShowConfirmPassword((prev) => !prev)}
              leftIcon="lock-closed-outline"
            />

            {(password.length > 0 || confirmPassword.length > 0) && (
              <PasswordRequirements password={password} confirmPassword={confirmPassword} />
            )}

            <View style={styles.inviteRow}>
              <View style={styles.inviteInputWrap}>
                <Input
                  ref={inviteRef}
                  label="Referral / Invitation Code (Optional)"
                  value={invitationCode}
                  onChangeText={(text) => {
                    setInvitationCode(text.toUpperCase());
                    setVerifiedInviter(null);
                    resetErrors();
                  }}
                  placeholder="NSL-8K7P-X92M"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleSignup()}
                  leftIcon="ticket-outline"
                  maxLength={14}
                />
              </View>
              {invitationCode.trim().length > 0 && (
                <TouchableOpacity
                  style={[
                    styles.checkCodeBtn,
                    { backgroundColor: tc.glassSubtle, borderColor: tc.border },
                  ]}
                  onPress={() => void handleCheckCode()}
                  disabled={anyBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Verify invitation code"
                >
                  {verifyingCode ? (
                    <ActivityIndicator size="small" color={tc.primary} />
                  ) : (
                    <Text style={[styles.checkCodeText, { color: tc.primary }]}>Check</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>

            {verifiedInviter && (
              <View style={[styles.successContainer, { backgroundColor: tc.successSoft }]}>
                <Ionicons name="checkmark-circle" size={16} color={tc.success} />
                <Text style={[styles.errorText, { color: tc.success }]}>
                  Code verified — invited by {verifiedInviter}. +50 bonus points after setup!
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
              label="Create Account"
              variant="primary"
              size="lg"
              onPress={() => void handleSignup()}
              loading={submitting}
              disabled={anyBusy}
            />

            <View style={styles.loginLink}>
              <Text style={[styles.loginText, { color: tc.mutedText }]}>Already have an account? </Text>
              <TouchableOpacity onPress={() => router.push('/auth/login')} accessibilityRole="button">
                <Text style={[styles.loginLinkText, { color: tc.primary }]}>Sign in</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.divider}>
            <View style={[styles.dividerLine, { backgroundColor: tc.border }]} />
            <Text style={[styles.dividerText, { color: tc.mutedText }]}>or continue with</Text>
            <View style={[styles.dividerLine, { backgroundColor: tc.border }]} />
          </View>

          <View style={styles.socialButtons}>
            <TouchableOpacity
              style={[
                styles.socialButton,
                { backgroundColor: tc.glassSubtle, borderColor: tc.border, opacity: anyBusy && !googleLoading ? 0.6 : 1 },
              ]}
              onPress={() => void handleGoogleSignIn()}
              disabled={anyBusy}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
            >
              {googleLoading ? (
                <ActivityIndicator size="small" color={tc.primary} />
              ) : (
                <Ionicons name="logo-google" size={20} color={tc.primary} />
              )}
              <Text style={[styles.socialButtonText, { color: tc.cardText }]}>
                {googleLoading ? 'Connecting…' : 'Continue with Google'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.socialButton,
                { backgroundColor: tc.glassSubtle, borderColor: tc.border, opacity: anyBusy ? 0.6 : 1 },
              ]}
              onPress={() => router.push('/auth/verify-whatsapp')}
              disabled={anyBusy}
              accessibilityRole="button"
              accessibilityLabel="Continue with WhatsApp"
            >
              <Ionicons name="logo-whatsapp" size={20} color={tc.primary} />
              <Text style={[styles.socialButtonText, { color: tc.cardText }]}>
                Continue with WhatsApp
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.enterInviteLink}
            onPress={() => router.push('/auth/enter-invitation-code')}
            accessibilityRole="button"
          >
            <Ionicons name="ticket-outline" size={14} color={tc.primary} />
            <Text style={[styles.loginLinkText, { color: tc.primary }]}>Have an invitation code?</Text>
          </TouchableOpacity>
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
  form: {
    gap: 14,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  inviteInputWrap: {
    flex: 1,
  },
  checkCodeBtn: {
    height: 50,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCodeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  successContainer: {
    flexDirection: 'row',
    alignItems: 'center',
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
  loginLink: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 10,
  },
  enterInviteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 16,
    paddingVertical: 4,
  },
  loginText: {
    fontSize: 14,
    fontWeight: '500',
  },
  loginLinkText: {
    fontSize: 14,
    fontWeight: '700',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: '500',
    marginHorizontal: 12,
  },
  socialButtons: {
    gap: 12,
  },
  socialButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 14,
    borderWidth: 1,
    borderRadius: 12,
  },
  socialButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});