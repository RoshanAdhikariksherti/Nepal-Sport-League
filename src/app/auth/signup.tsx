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
import { useLanguage } from '@/lib/i18n';

export default function SignupScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { signUpWithEmail, signInWithGoogle, isLoading, error } = useAuth();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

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
      setFieldError(tx('Enter your full name (at least 2 characters).', 'आफ्नो पूरा नाम लेख्नुहोस् (कम्तीमा २ अक्षर)।'));
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError(tx('Enter a valid email address.', 'मान्य इमेल ठेगाना लेख्नुहोस्।'));
      return;
    }
    const passwordResult = passwordSchema.safeParse(password);
    if (!passwordResult.success) {
      setFieldError(tx('Choose a password with at least 10 characters, including upper and lower case letters and a number.', 'कम्तीमा १० अक्षरको पासवर्ड रोज्नुहोस्, जसमा ठूलो र सानो अक्षर तथा एउटा अंक समावेश होस्।'));
      return;
    }
    if (!confirmPassword || password !== confirmPassword) {
      setFieldError(tx('Passwords do not match.', 'पासवर्डहरू मेल खाँदैनन्।'));
      return;
    }
    if (invitationCode) {
      const codeTrimmed = invitationCode.trim().toUpperCase();
      const is6Char = /^[A-Z0-9]{6}$/i.test(codeTrimmed);
      const isReferral = /^NSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(codeTrimmed);
      if (!is6Char && !isReferral) {
        setFieldError(tx('Referral codes are format NSL-XXXX-XXXX or 6 characters.', 'रेफरल कोड NSL-XXXX-XXXX ढाँचाको वा ६ अक्षरको हुनुपर्छ।'));
        return;
      }
    }
    setFieldError(null);
    await signUpWithEmail(email.trim(), password, name.trim(), invitationCode.trim().toUpperCase() || undefined);
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>{tx('Create Account', 'खाता बनाउनुहोस्')}</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Logo/Brand */}
            <View style={styles.logoContainer}>
              <BrandLogo size={96} caption={tx('Create your account', 'आफ्नो खाता बनाउनुहोस्')} />
            </View>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label={tx('Full Name', 'पूरा नाम')}
                value={name}
                onChangeText={setName}
                placeholder={tx('John Doe', 'रमेश श्रेष्ठ')}
                leftIcon="person-outline"
              />
              
              <Input
                label={tx('Email', 'इमेल')}
                value={email}
                onChangeText={setEmail}
                placeholder={tx('your@email.com', 'तपाईं@इमेल.com')}
                keyboardType="email-address"
                autoCapitalize="none"
                leftIcon="mail-outline"
              />
              
              <Input
                label={tx('Password', 'पासवर्ड')}
                value={password}
                onChangeText={setPassword}
                placeholder={tx('10+ chars, upper/lower & number', '१०+ अक्षर, ठूलो/सानो र अंक')}
                secureTextEntry={!showPassword}
                rightIcon={showPassword ? "eye-off-outline" : "eye-outline"}
                onRightIconPress={() => setShowPassword(!showPassword)}
                leftIcon="lock-closed-outline"
              />

              <Input
                label={tx('Confirm Password', 'पासवर्ड पुष्टि गर्नुहोस्')}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder={tx('Re-enter your password', 'पासवर्ड फेरि लेख्नुहोस्')}
                secureTextEntry={!showConfirmPassword}
                rightIcon={showConfirmPassword ? "eye-off-outline" : "eye-outline"}
                onRightIconPress={() => setShowConfirmPassword(!showConfirmPassword)}
                leftIcon="lock-closed-outline"
              />

              <Input
                label={tx('Referral / Invitation Code (Optional)', 'रेफरल / निमन्त्रणा कोड (वैकल्पिक)')}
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
                label={tx('Create Account', 'खाता बनाउनुहोस्')} 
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
                <Text style={[styles.loginText, { color: tc.mutedText }]}>{tx('Already have an account? ', 'पहिले नै खाता छ? ')}</Text>
                <Text style={[styles.loginLinkText, { color: tc.primary }]}>{tx('Sign in', 'साइन इन')}</Text>
              </TouchableOpacity>
            </View>

            {/* Divider */}
            <View style={styles.divider}>
              <View style={[styles.dividerLine, { backgroundColor: tc.border }]} />
              <Text style={[styles.dividerText, { color: tc.mutedText }]}>{tx('or continue with', 'वा यीबाट जारी राख्नुहोस्')}</Text>
              <View style={[styles.dividerLine, { backgroundColor: tc.border }]} />
            </View>

            {/* Social Login */}
            <View style={styles.socialButtons}>
              <TouchableOpacity
                style={[styles.socialButton, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}
                onPress={signInWithGoogle}
                disabled={isLoading}
              >
                <Ionicons name="logo-google" size={20} color={tc.primary} />
                <Text style={[styles.socialButtonText, { color: tc.cardText }]}>{tx('Continue with Google', 'Google बाट जारी राख्नुहोस्')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.socialButton, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}
                onPress={() => router.push('/auth/verify-whatsapp')}
                disabled={isLoading}
              >
                <Ionicons name="logo-whatsapp" size={20} color={tc.primary} />
                <Text style={[styles.socialButtonText, { color: tc.cardText }]}>{tx('Continue with WhatsApp', 'WhatsApp बाट जारी राख्नुहोस्')}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.loginLink}
              onPress={() => router.push('/auth/enter-invitation-code')}
            >
              <Text style={[styles.loginLinkText, { color: tc.primary }]}>{tx('Have an invitation code?', 'निमन्त्रणा कोड छ?')}</Text>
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