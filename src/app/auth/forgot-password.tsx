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
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { passwordSchema } from '@/lib/schemas';
import { BrandLogo } from '@/components/brand-logo';

export default function ForgotPasswordScreen() {
  const tc = useThemeColors();
  const router = useRouter();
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
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError('Enter a valid email address.');
      return;
    }
    setFieldError(null);
    if (await sendRecoveryOTP(email.trim())) {
      setCodeSent(true);
      setResendCooldown(60);
    }
  };

  const handleResetPassword = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldError('Enter the 6-digit code sent to your email.');
      return;
    }
    const parsedPassword = passwordSchema.safeParse(password);
    if (!parsedPassword.success) {
      setFieldError(parsedPassword.error.issues[0]?.message ?? 'Choose a valid password.');
      return;
    }
    if (password !== confirmPassword) {
      setFieldError('Passwords do not match.');
      return;
    }
    setFieldError(null);
    if (await completePasswordRecovery(email.trim(), otp.trim(), password)) setCompleted(true);
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Forgot Password</Text></View>}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            <View style={styles.logoContainer}>
              <BrandLogo size={72} caption={completed ? 'Password updated' : 'Forgot Password'} />
            </View>
            <Text style={[styles.instruction, { color: tc.mutedText }]}>
              {completed
                ? 'Your password has been changed. Sign in with your new password.'
                : codeSent
                  ? `Enter the 6-digit code sent to ${email}, then choose a new password.`
                  : 'Enter your account email and we’ll send you a 6-digit recovery code.'}
            </Text>
            {!completed && <View style={styles.form}>
              <Input
                label="Email Address"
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
              {codeSent && <>
                <Input
                  label="Email verification code"
                  value={otp}
                  onChangeText={(value) => setOtp(value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  maxLength={6}
                  leftIcon="key-outline"
                />
                <Input
                  label="New password"
                  value={password}
                  onChangeText={(value) => { setPassword(value); if (fieldError) setFieldError(null); }}
                  placeholder="At least 10 characters"
                  secureTextEntry={!showPassword}
                  rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  onRightIconPress={() => setShowPassword((prev) => !prev)}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  autoCorrect={false}
                  leftIcon="lock-closed-outline"
                />
                <Input
                  label="Confirm new password"
                  value={confirmPassword}
                  onChangeText={(value) => { setConfirmPassword(value); if (fieldError) setFieldError(null); }}
                  placeholder="Re-enter your new password"
                  secureTextEntry={!showConfirmPassword}
                  rightIcon={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                  onRightIconPress={() => setShowConfirmPassword((prev) => !prev)}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  autoCorrect={false}
                  leftIcon="lock-closed-outline"
                />
              </>}
              {(error || fieldError) && (
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorText, { color: tc.danger }]}>{fieldError ?? error}</Text>
                </View>
              )}
              <Button
                label={codeSent ? 'Verify code & update password' : 'Send recovery code'}
                variant="primary"
                size="lg"
                onPress={() => void (codeSent ? handleResetPassword() : handleSendCode())}
                loading={isLoading}
                disabled={isLoading}
              />
              {codeSent && <TouchableOpacity style={styles.resendLink} onPress={() => void handleSendCode()} disabled={isLoading || resendCooldown > 0}>
                <Text style={[styles.backText, { color: tc.primary, opacity: resendCooldown > 0 ? 0.5 : 1 }]}>
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
                </Text>
              </TouchableOpacity>}
            </View>}
            <TouchableOpacity style={styles.backLink} onPress={() => router.replace('/auth/login')}>
              <Text style={[styles.backText, { color: tc.primary }]}>{completed ? 'Back to Sign In' : '← Back to Sign In'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  container: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
  content: { flex: 1, justifyContent: 'center' },
  logoContainer: { alignItems: 'center', marginBottom: 24 },
  title: { fontSize: 24, fontWeight: '800', marginTop: 12 },
  instruction: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 24 },
  form: { gap: 16 },
  errorContainer: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 8 },
  errorText: { fontSize: 12, fontWeight: '500', flex: 1 },
  backLink: { alignItems: 'center', marginTop: 16 },
  resendLink: { alignItems: 'center', paddingVertical: 4 },
  backText: { fontSize: 14, fontWeight: '600' },
});
