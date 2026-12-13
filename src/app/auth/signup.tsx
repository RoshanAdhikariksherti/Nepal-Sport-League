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
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { passwordSchema } from '@/lib/schemas';
import { BrandLogo } from '@/components/brand-logo';

export default function SignupScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { signUpWithEmail, signInWithGoogle, isLoading, error } = useAuth();
  
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [invitationCode, setInvitationCode] = useState(params.invitationCode?.toString() || '');

  const handleSignup = async () => {
    if (!name.trim() || name.trim().length < 2) {
      setFieldError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError('Enter a valid email address.');
      return;
    }
    const passwordResult = passwordSchema.safeParse(password);
    if (!passwordResult.success) {
      setFieldError('Choose a password with at least 10 characters, including upper and lower case letters and a number.');
      return;
    }
    if (!confirmPassword || password !== confirmPassword) {
      setFieldError('Passwords do not match.');
      return;
    }
    if (invitationCode) {
      const codeTrimmed = invitationCode.trim().toUpperCase();
      const is6Char = /^[A-Z0-9]{6}$/i.test(codeTrimmed);
      const isReferral = /^NSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(codeTrimmed);
      if (!is6Char && !isReferral) {
        setFieldError('Referral codes are format NSL-XXXX-XXXX or 6 characters.');
        return;
      }
    }
    setFieldError(null);
    await signUpWithEmail(email.trim(), password, name.trim(), invitationCode.trim().toUpperCase() || undefined);
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Create Account</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Logo/Brand */}
            <View style={styles.logoContainer}>
              <BrandLogo size={96} caption="Create your account" />
            </View>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label="Full Name"
                value={name}
                onChangeText={setName}
                placeholder="John Doe"
                leftIcon="person-outline"
              />
              
              <Input
                label="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="your@email.com"
                keyboardType="email-address"
                autoCapitalize="none"
                leftIcon="mail-outline"
              />
              
              <Input
                label="Password"
                value={password}
                onChangeText={setPassword}
                placeholder="10+ chars, upper/lower & number"
                secureTextEntry={!showPassword}
                rightIcon={showPassword ? "eye-off-outline" : "eye-outline"}
                onRightIconPress={() => setShowPassword(!showPassword)}
                leftIcon="lock-closed-outline"
              />

              <Input
                label="Confirm Password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Re-enter your password"
                secureTextEntry={!showConfirmPassword}
                rightIcon={showConfirmPassword ? "eye-off-outline" : "eye-outline"}
                onRightIconPress={() => setShowConfirmPassword(!showConfirmPassword)}
                leftIcon="lock-closed-outline"
              />

              <Input
                label="Referral / Invitation Code (Optional)"
                value={invitationCode}
                onChangeText={(text) => setInvitationCode(text.toUpperCase())}
                placeholder="NSL-8K7P-X92M"
                autoCapitalize="characters"
                autoCorrect={false}
                leftIcon="ticket-outline"
                maxLength={14}
              />

              {(error || fieldError) && (
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorText, { color: tc.danger }]}>{error ?? fieldError}</Text>
                </View>
              )}

              <Button 
                label="Create Account" 
                variant="primary" 
                size="lg" 
                onPress={handleSignup}
                loading={isLoading}
                disabled={isLoading}
              />

              <TouchableOpacity
                style={styles.loginLink}
                onPress={() => router.push('/auth/login')}
              >
                <Text style={[styles.loginText, { color: tc.mutedText }]}>Already have an account? </Text>
                <Text style={[styles.loginLinkText, { color: tc.primary }]}>Sign in</Text>
              </TouchableOpacity>
            </View>

            {/* Divider */}
            <View style={styles.divider}>
              <View style={[styles.dividerLine, { backgroundColor: tc.border }]} />
              <Text style={[styles.dividerText, { color: tc.mutedText }]}>or continue with</Text>
              <View style={[styles.dividerLine, { backgroundColor: tc.border }]} />
            </View>

            {/* Social Login */}
            <View style={styles.socialButtons}>
              <TouchableOpacity
                style={[styles.socialButton, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}
                onPress={signInWithGoogle}
                disabled={isLoading}
              >
                <Ionicons name="logo-google" size={20} color={tc.primary} />
                <Text style={[styles.socialButtonText, { color: tc.cardText }]}>Continue with Google</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.socialButton, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}
                onPress={() => router.push('/auth/verify-whatsapp')}
                disabled={isLoading}
              >
                <Ionicons name="logo-whatsapp" size={20} color={tc.primary} />
                <Text style={[styles.socialButtonText, { color: tc.cardText }]}>Continue with WhatsApp</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.loginLink}
              onPress={() => router.push('/auth/enter-invitation-code')}
            >
              <Text style={[styles.loginLinkText, { color: tc.primary }]}>Have an invitation code?</Text>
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
    marginBottom: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 12,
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
  loginLink: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 16,
  },
  loginText: {
    fontSize: 14,
    fontWeight: '500',
  },
  loginLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 24,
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