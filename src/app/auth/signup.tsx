import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/theme/theme-context';
import { Button, Screen, Input, useToast, ErrorState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { passwordSchema } from '@/lib/schemas';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { BrandLogo } from '@/components/brand-logo';
import { useLanguage } from '@/lib/i18n';

export default function SignupScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const params = useLocalSearchParams();
  const { signUpWithEmail, signInWithGoogle, isLoading, error } = useAuth();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [invitationCode, setInvitationCode] = useState(params.invitationCode?.toString() || '');

  const handleSignup = async () => {
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to create your account.', 'तपाईं अफलाइन हुनुहुन्छ। खाता बनाउन पुनः जोडिनुहोस्।'));
      return;
    }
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
    try {
      await signUpWithEmail(email.trim(), password, name.trim(), invitationCode.trim().toUpperCase() || undefined);
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Could not create your account. Please try again.', 'तपाईंको खाता बनाउन सकिएन। फेरि प्रयास गर्नुहोस्।');
      setFieldError(message);
      toast.error(message, tx('Create Account', 'खाता बनाउनुहोस्'));
    }
  };

  const handleGoogle = async () => {
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to continue.', 'तपाईं अफलाइन हुनुहुन्छ। जारी राख्न पुनः जोडिनुहोस्।'));
      return;
    }
    try {
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Google sign-in failed. Please try again.', 'Google साइन इन असफल भयो। फेरि प्रयास गर्नुहोस्।');
      toast.error(message, tx('Google sign-in', 'Google साइन इन'));
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <Screen contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}>
        <ErrorState
          title={tx('Service unavailable', 'सेवा अनुपलब्ध')}
          message={tx('Sign-up is temporarily unavailable. Please try again later.', 'साइन अप अहिलेका लागि अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।')}
        />
      </Screen>
    );
  }

  return (
    <Screen contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}>
      <View style={styles.logoWrap}>
        <BrandLogo size={96} caption={tx('Create your account', 'आफ्नो खाता बनाउनुहोस्')} />
      </View>

      <View style={styles.form}>
        <Input
          label={tx('Full Name', 'पूरा नाम')}
          value={name}
          onChangeText={setName}
          placeholder={tx('John Doe', 'रमेश श्रेष्ठ')}
          autoComplete="name"
          leftIcon="person-outline"
        />

        <Input
          label={tx('Email', 'इमेल')}
          value={email}
          onChangeText={setEmail}
          placeholder={tx('your@email.com', 'तपाईं@इमेल.com')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          leftIcon="mail-outline"
        />

        <Input
          label={tx('Password', 'पासवर्ड')}
          value={password}
          onChangeText={setPassword}
          placeholder={tx('10+ chars, upper/lower & number', '१०+ अक्षर, ठूलो/सानो र अंक')}
          secureTextEntry={!showPassword}
          autoComplete="new-password"
          autoCapitalize="none"
          rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
          onRightIconPress={() => setShowPassword(!showPassword)}
          leftIcon="lock-closed-outline"
        />

        <Input
          label={tx('Confirm Password', 'पासवर्ड पुष्टि गर्नुहोस्')}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder={tx('Re-enter your password', 'पासवर्ड फेरि लेख्नुहोस्')}
          secureTextEntry={!showConfirmPassword}
          autoComplete="new-password"
          autoCapitalize="none"
          rightIcon={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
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
          <View
            style={[styles.errorBox, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm2 }]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Text style={[styles.errorText, { color: colors.danger, fontSize: fontSize.note }]}>
              {error ?? fieldError}
            </Text>
          </View>
        )}

        <Button
          label={tx('Create Account', 'खाता बनाउनुहोस्')}
          variant="primary"
          size="lg"
          block
          onPress={() => void handleSignup()}
          loading={isLoading}
          disabled={isLoading}
        />

        <View style={styles.loginRow}>
          <Text style={{ color: colors.textSecondary, fontSize: fontSize.body, fontWeight: fontWeight.medium }}>
            {tx('Already have an account? ', 'पहिले नै खाता छ? ')}
          </Text>
          <Button
            label={tx('Sign in', 'साइन इन')}
            variant="ghost"
            size="sm"
            onPress={() => router.push('/auth/login')}
          />
        </View>
      </View>

      <View style={styles.divider}>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        <Text style={[styles.dividerText, { color: colors.textSecondary, fontSize: fontSize.note }]}>
          {tx('or continue with', 'वा यीबाट जारी राख्नुहोस्')}
        </Text>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
      </View>

      <View style={styles.socialButtons}>
        <Button
          label={tx('Continue with Google', 'Google बाट जारी राख्नुहोस्')}
          variant="outline"
          size="lg"
          block
          icon="logo-google"
          onPress={() => void handleGoogle()}
          disabled={isLoading}
        />
        <Button
          label={tx('Continue with WhatsApp', 'WhatsApp बाट जारी राख्नुहोस्')}
          variant="outline"
          size="lg"
          block
          icon="logo-whatsapp"
          onPress={() => router.push('/auth/verify-whatsapp')}
          disabled={isLoading}
        />
      </View>

      <View style={styles.inviteRow}>
        <Button
          label={tx('Have an invitation code?', 'निमन्त्रणा कोड छ?')}
          variant="ghost"
          size="sm"
          onPress={() => router.push('/auth/enter-invitation-code')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logoWrap: { alignItems: 'center', marginBottom: 32 },
  form: { gap: 16 },
  errorBox: { padding: 12 },
  errorText: { lineHeight: 18 },
  loginRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 2 },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: 24 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { marginHorizontal: 12 },
  socialButtons: { gap: 12 },
  inviteRow: { alignItems: 'center', marginTop: 16 },
});
