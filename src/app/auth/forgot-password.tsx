import React, { useState } from 'react';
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

export default function ForgotPasswordScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const { resetPassword, isLoading, error } = useAuth();
  
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const handleReset = async () => {
    if (!email.trim()) {
      setFieldError('Enter the email address on your account.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError('Enter a valid email address.');
      return;
    }
    setFieldError(null);
    const ok = await resetPassword(email.trim());
    if (ok) setSent(true);
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Forgot Password</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Logo/Brand */}
            <View style={styles.logoContainer}>
              <Ionicons name="lock-closed-outline" size={64} color={tc.primary} />
              <Text style={[styles.title, { color: tc.cardText }]}>Forgot Password</Text>
            </View>

            {/* Instructions */}
            <Text style={[styles.instruction, { color: tc.mutedText }]}>
              {sent
                ? 'We\u2019ve sent a password reset link to your email. Open it on this device to set a new password.'
                : 'Enter your email address and we\u2019ll send you a link to reset your password.'}
            </Text>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label="Email Address"
                value={email}
                onChangeText={setEmail}
                placeholder="your@email.com"
                keyboardType="email-address"
                autoCapitalize="none"
                leftIcon="mail-outline"
                editable={!sent}
              />

              {(error || fieldError) && (
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorText, { color: tc.danger }]}>{error ?? fieldError}</Text>
                </View>
              )}

              <Button
                label={sent ? 'Resend Link' : 'Send Reset Link'}
                variant="primary"
                size="lg"
                onPress={handleReset}
                loading={isLoading}
                disabled={isLoading}
              />
            </View>

            {/* Back to login */}
            <TouchableOpacity 
              style={styles.backLink}
              onPress={() => router.push('/auth/login')}
            >
              <Text style={[styles.backText, { color: tc.primary }]}>← Back to Sign In</Text>
            </TouchableOpacity>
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
  backLink: {
    alignItems: 'center',
    marginTop: 16,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
});