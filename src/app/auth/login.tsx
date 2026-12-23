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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { usePostAuthRedirect } from '@/hooks/use-post-auth-redirect';
import { BrandLogo } from '@/components/brand-logo';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

const EMAIL_RE = /^\S+@\S+\.\S+$/;

function firstParam(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function LoginScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const { signInWithEmail, signInWithGoogle, isLoading, error, clearError } = useAuth();

  const paramEmail = firstParam(params.email);
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? paramEmail;
  const setEmail = (next: string) => setEmailOverride(next);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const passwordRef = useRef<TextInput>(null);

  // Smoothly retries redirect until the protected route is registered in the navigator
  usePostAuthRedirect('/(tabs)/home', loginSuccess, true);

  const resetErrors = () => {
    if (fieldError) setFieldError(null);
    if (error) clearError();
  };

  const handleLogin = async () => {
    Keyboard.dismiss();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setFieldError('Enter your email and password to sign in.');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setFieldError('Enter a valid email address.');
      return;
    }
    resetErrors();
    setEmailLoading(true);
    try {
      const res = await signInWithEmail(cleanEmail, password);
      if (res?.success) {
        setLoginSuccess(true);
      }
    } finally {
      setEmailLoading(false);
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

  const isSubmitting = emailLoading || loginSuccess;
  const anyBusy = isSubmitting || googleLoading || isLoading;
  const displayError = fieldError ?? error;
  const needsEmailVerification = Boolean(error && /verify|confirm|प्रमाणित/i.test(error));

  return (
    <Screen
      header={
        <View style={[styles.header, { borderBottomColor: tc.border }]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/onboardingscreen'))}
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={24} color={tc.accent} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: tc.cardText }]}>Sign In</Text>
          <View style={styles.headerSpacer} />
        </View>
      }
    >
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <View style={styles.content}>
          <View style={styles.logoContainer}>
            <BrandLogo size={92} caption="Welcome back" />
          </View>

          <View style={styles.form}>
            <ConfigNotice feature="Sign in" />

            <Input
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
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="password"
              autoCorrect={false}
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={() => void handleLogin()}
              rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
              onRightIconPress={() => setShowPassword((prev) => !prev)}
              leftIcon="lock-closed-outline"
            />

            {displayError && (
              <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                <View style={styles.errorBody}>
                  <Text style={[styles.errorText, { color: tc.danger }]}>{displayError}</Text>
                  {needsEmailVerification && (
                    <TouchableOpacity
                      style={styles.verifyLink}
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: '/auth/verify-email',
                          params: email.trim() ? { email: email.trim().toLowerCase() } : undefined,
                        })
                      }
                    >
                      <Text style={{ color: tc.primary, fontSize: 12, fontWeight: '700' }}>
                        Enter verification code →
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}

            <Button
              label={loginSuccess ? 'Signing you in…' : 'Sign In'}
              variant="primary"
              size="lg"
              onPress={() => void handleLogin()}
              loading={isSubmitting}
              disabled={anyBusy}
            />

            <TouchableOpacity
              style={styles.forgotPassword}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/auth/forgot-password',
                  params: email.trim() ? { email: email.trim().toLowerCase() } : undefined,
                })
              }
            >
              <Text style={[styles.forgotText, { color: tc.mutedText }]}>Forgot password?</Text>
            </TouchableOpacity>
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

          <View style={styles.signupContainer}>
            <Text style={[styles.signupText, { color: tc.mutedText }]}>Don&apos;t have an account? </Text>
            <TouchableOpacity onPress={() => router.push('/auth/signup')} accessibilityRole="button">
              <Text style={[styles.signupLink, { color: tc.primary }]}>Sign up</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.inviteLink}
            onPress={() => router.push('/auth/enter-invitation-code')}
            accessibilityRole="button"
          >
            <Ionicons name="ticket-outline" size={14} color={tc.primary} />
            <Text style={[styles.inviteLinkText, { color: tc.primary }]}>Have an invitation code?</Text>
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
    marginBottom: 28,
  },
  form: {
    gap: 14,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  errorBody: {
    flex: 1,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
  },
  verifyLink: {
    marginTop: 6,
  },
  forgotPassword: {
    alignItems: 'flex-end',
  },
  forgotText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 22,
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
  signupContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 22,
    gap: 4,
  },
  signupText: {
    fontSize: 14,
    fontWeight: '500',
  },
  signupLink: {
    fontSize: 14,
    fontWeight: '700',
  },
  inviteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 4,
  },
  inviteLinkText: {
    fontSize: 13,
    fontWeight: '600',
  },
});