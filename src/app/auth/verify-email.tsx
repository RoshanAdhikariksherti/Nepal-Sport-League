import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Screen, Input } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLocalSearchParams, useRouter } from 'expo-router';

export default function VerifyEmailScreen() {
  const tc = useThemeColors();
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
      setFieldError('Enter the email address you signed up with.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError('Enter a valid email address.');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldError('Enter the 6-digit code from the email.');
      return;
    }
    setFieldError(null);
    await verifyEmailOTP(email.trim(), otp.trim());
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    if (!(/^\S+@\S+\.\S+$/.test(email.trim()))) {
      setFieldError('Enter your email address first, then resend.');
      return;
    }
    setResent(false);
    const ok = await resendSignupEmail(email.trim());
    if (ok) {
      setResent(true);
      setResendCooldown(30);
    }
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Verify Email</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Logo/Brand */}
            <View style={styles.logoContainer}>
              <Ionicons name="mail-outline" size={64} color={tc.primary} />
              <Text style={[styles.title, { color: tc.cardText }]}>Verify Your Email</Text>
            </View>

            {/* Instructions */}
            <Text style={[styles.instruction, { color: tc.mutedText }]}>
              We&apos;ve sent a 6-digit code to your email address. Please enter it below to verify your account and continue.
            </Text>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label="Email Address"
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
                label="Verification Code"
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
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorText, { color: tc.danger }]}>{error ?? fieldError}</Text>
                </View>
              )}

              <Button 
                label="Verify & Continue" 
                variant="primary" 
                size="lg" 
                onPress={handleVerify}
                loading={isLoading}
                disabled={isLoading}
              />
            </View>

            {/* Resend OTP */}
            <TouchableOpacity
              style={styles.resendLink}
              accessibilityRole="button"
              accessibilityLabel="Resend verification code"
              disabled={resendCooldown > 0 || isLoading}
              onPress={() => void handleResend()}
            >
              <Text style={[styles.resendText, { color: tc.primary, opacity: resendCooldown > 0 ? 0.5 : 1 }]}>
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
              </Text>
            </TouchableOpacity>
            {resent && (
              <Text style={[styles.resendNote, { color: tc.mutedText }]}>A new code is on its way.</Text>
            )}

            {/* Navigation links */}
            <View style={styles.navRow}>
              <TouchableOpacity onPress={() => router.replace('/auth/signup')}>
                <Text style={[styles.navLinkText, { color: tc.mutedText }]}>
                  Need to change details? <Text style={{ color: tc.primary, fontWeight: '600' }}>Back to Sign up</Text>
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.navRow}>
              <TouchableOpacity onPress={() => router.replace('/auth/login')}>
                <Text style={[styles.navLinkText, { color: tc.mutedText }]}>
                  Already verified? <Text style={{ color: tc.primary, fontWeight: '600' }}>Sign in</Text>
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 12,
  },
  instruction: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 24,
  },
  form: {
    gap: 16,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 8,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  resendLink: {
    alignItems: 'center',
    marginTop: 16,
  },
  resendText: {
    fontSize: 14,
    fontWeight: '600',
  },
  resendNote: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
  },
  navRow: {
    alignItems: 'center',
    marginTop: 12,
  },
  navLinkText: {
    fontSize: 13,
  },
});