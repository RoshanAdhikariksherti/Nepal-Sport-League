import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Screen, Input } from '@/components/ui';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { usePostAuthRedirect } from '@/hooks/use-post-auth-redirect';
import { BrandLogo } from '@/components/brand-logo';

export default function LoginScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const { signInWithEmail, signInWithGoogle, isLoading, error } = useAuth();
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Smoothly retries redirect until the protected route is registered in the navigator
  usePostAuthRedirect('/(tabs)/home', loginSuccess, true);

  const handleLogin = async () => {
    Keyboard.dismiss();
    if (!email.trim() || !password) {
      setFieldError('Enter your email and password to sign in.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError('Enter a valid email address.');
      return;
    }
    setFieldError(null);
    setEmailLoading(true);
    try {
      const res = await signInWithEmail(email.trim(), password);
      if (res?.success) {
        setLoginSuccess(true);
        router.replace('/(tabs)/home');
      }
    } finally {
      setEmailLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } finally {
      setGoogleLoading(false);
    }
  };

  const isSubmitting = emailLoading || loginSuccess;

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Sign in</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Logo/Brand */}
            <View style={styles.logoContainer}>
              <BrandLogo size={96} caption="Welcome back" />
            </View>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label="Email"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (fieldError) setFieldError(null);
                }}
                placeholder="your@email.com"
                keyboardType="email-address"
                autoCapitalize="none"
                leftIcon="mail-outline"
              />
              
              <Input
                label="Password"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  if (fieldError) setFieldError(null);
                }}
                placeholder="••••••••"
                secureTextEntry={!showPassword}
                rightIcon={showPassword ? "eye-off-outline" : "eye-outline"}
                onRightIconPress={() => setShowPassword(!showPassword)}
                leftIcon="lock-closed-outline"
              />

              {(error || fieldError) && (
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.errorText, { color: tc.danger }]}>{error ?? fieldError}</Text>
                    {error && error.toLowerCase().includes('verify your email') && (
                      <TouchableOpacity 
                        style={{ marginTop: 6 }}
                        onPress={() => router.push({ pathname: '/auth/verify-email', params: { email: email.trim() } })}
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
                label="Sign In" 
                variant="primary" 
                size="lg" 
                onPress={handleLogin}
                loading={isSubmitting}
                disabled={isSubmitting}
              />

              <TouchableOpacity
                style={styles.forgotPassword}
                onPress={() => router.push('/auth/forgot-password')}
              >
                <Text style={[styles.forgotText, { color: tc.mutedText }]}>Forgot password?</Text>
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
                onPress={handleGoogleSignIn}
                disabled={isLoading || googleLoading}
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
                style={[styles.socialButton, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}
                onPress={() => router.push('/auth/verify-whatsapp')}
                disabled={isLoading || googleLoading}
              >
                <Ionicons name="logo-whatsapp" size={20} color={tc.primary} />
                <Text style={[styles.socialButtonText, { color: tc.cardText }]}>
                  Continue with WhatsApp
                </Text>
              </TouchableOpacity>
            </View>

            {/* Sign Up Link */}
            <View style={styles.signupContainer}>
              <Text style={[styles.signupText, { color: tc.mutedText }]}>Don&apos;t have an account? </Text>
              <TouchableOpacity onPress={() => router.push('/auth/signup')}>
                <Text style={[styles.signupLink, { color: tc.primary }]}>Sign up</Text>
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
  forgotPassword: {
    alignItems: 'flex-end',
  },
  forgotText: {
    fontSize: 12,
    fontWeight: '500',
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
  signupContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
    gap: 4,
  },
  signupText: {
    fontSize: 14,
    fontWeight: '500',
  },
  signupLink: {
    fontSize: 14,
    fontWeight: '600',
  },
});