import { friendlyError } from '@/lib/errors';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { authCallbackUrl } from '@/lib/auth-links';
import { useAuthSession } from '@/lib/auth-session';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { Button, Screen, Input } from '@/components/ui';
import { BrandLogo } from '@/components/brand-logo';

export default function VerifyAccountScreen() {
  const tc = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12 },
    container: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
    content: { flex: 1, justifyContent: 'center' },
    logoContainer: { alignItems: 'center', marginBottom: 24 },
    instruction: {
      fontSize: 14,
      color: tc.mutedText,
      lineHeight: 20,
      textAlign: 'center',
      marginBottom: 24,
    },
    form: { gap: 16 },
    errorContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: 8,
      backgroundColor: tc.dangerSoft,
    },
    errorText: { fontSize: 12, fontWeight: '500', color: tc.danger, flex: 1 },
    divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 28, marginBottom: 16 },
    dividerLine: { flex: 1, height: 1, backgroundColor: tc.border },
    dividerText: { fontSize: 12, fontWeight: '600', color: tc.mutedText },
    methods: { gap: 12 },
    backLink: { alignItems: 'center', marginTop: 20 },
    backText: { fontSize: 14, fontWeight: '600', color: tc.primary },
  }), [tc]);

  const navigation = useAppNavigation();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { session } = useAuthSession();
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const email = emailInput ?? params.email ?? session?.user?.email ?? '';
  const [working, setWorking] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const resendEmail = async () => {
    if (cooldown > 0 || working) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setFieldError(tx('Enter a valid email address to resend the confirmation link.', 'पुष्टिकरण लिंक पुनः पठाउन मान्य इमेल ठेगाना लेख्नुहोस्।'));
      return;
    }
    setFieldError(null);
    setWorking(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: { emailRedirectTo: authCallbackUrl('signup') },
      });
      if (error) throw error;
      setCooldown(60);
      Alert.alert(tx('Confirmation email sent', 'पुष्टिकरण इमेल पठाइयो'), tx('Open the latest link or enter your 6-digit verification code.', 'भर्खरैको लिंक खोल्नुहोस् वा आफ्नो ६ अंकको प्रमाणीकरण कोड लेख्नुहोस्।'));
    } catch (error) {
      Alert.alert(tx('Could not resend email', 'इमेल पुनः पठाउन सकिएन'), friendlyError(error));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText, fontWeight: '700' }}>{tx('Verify account', 'खाता प्रमाणित गर्नुहोस्')}</Text></View>}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            <View style={styles.logoContainer}>
              <BrandLogo size={80} caption={tx('Verify your account', 'आफ्नो खाता प्रमाणित गर्नुहोस्')} />
            </View>

            <Text style={styles.instruction}>
              {tx('We will send a confirmation link and a 6-digit code to your email. You can also verify by WhatsApp or SMS.', 'हामी तपाईंको इमेलमा पुष्टिकरण लिंक र ६ अंकको कोड पठाउनेछौं। तपाईं WhatsApp वा SMS मार्फत पनि प्रमाणित गर्न सक्नुहुन्छ।')}
            </Text>

            <View style={styles.form}>
              <Input
                label={tx('Email address', 'इमेल ठेगाना')}
                value={email}
                onChangeText={(value) => { setEmailInput(value); if (fieldError) setFieldError(null); }}
                placeholder="you@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                leftIcon="mail-outline"
                error={fieldError}
              />

              {fieldError && (
                <View style={styles.errorContainer}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={styles.errorText}>{fieldError}</Text>
                </View>
              )}

              <Button
                label={cooldown > 0 ? `${tx('Resend in', '')}${cooldown}${tx('s', ' सेकेन्डपछि पुनः पठाउनुहोस्')}` : tx('Resend confirmation email', 'पुष्टिकरण इमेल पुनः पठाउनुहोस्')}
                variant="primary"
                size="lg"
                onPress={() => void resendEmail()}
                loading={working}
                disabled={working || !isSupabaseConfigured || cooldown > 0}
                accessibilityLabel={cooldown > 0 ? `${tx('Resend confirmation email in', '')}${cooldown}${tx(' seconds', ' सेकेन्डपछि पुष्टिकरण इमेल पुनः पठाउनुहोस्')}` : tx('Resend confirmation email', 'पुष्टिकरण इमेल पुनः पठाउनुहोस्')}
              />
            </View>

            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{tx('or verify another way', 'वा अर्को तरिकाले प्रमाणित गर्नुहोस्')}</Text>
              <View style={styles.dividerLine} />
            </View>

            <View style={styles.methods}>
              {!session ? (
                <Button
                  label={tx('Enter 6-digit email code', '६ अंकको इमेल कोड लेख्नुहोस्')}
                  variant="soft"
                  size="lg"
                  block
                  icon="mail-open-outline"
                  onPress={() => router.push({ pathname: '/auth/verify-email', params: { email: email.trim() } })}
                />
              ) : null}
              {session ? (
                <Button
                  label={tx('Verify with WhatsApp', 'WhatsApp बाट प्रमाणित गर्नुहोस्')}
                  variant="soft"
                  size="lg"
                  block
                  icon="logo-whatsapp"
                  onPress={() => navigation.navigate('VerifyWhatsApp')}
                />
              ) : null}
              {session ? (
                <Button
                  label={tx('Verify mobile number by SMS', 'SMS मार्फत मोबाइल नम्बर प्रमाणित गर्नुहोस्')}
                  variant="soft"
                  size="lg"
                  block
                  icon="chatbubble-ellipses-outline"
                  onPress={() => navigation.navigate('VerifyWhatsApp')}
                />
              ) : null}
            </View>

            <TouchableOpacity
              style={styles.backLink}
              accessibilityRole="button"
              accessibilityLabel={tx('Back to log in', 'लग इनमा फर्कनुहोस्')}
              onPress={() => navigation.navigate('Login')}
            >
              <Text style={styles.backText}>{tx('← Back to log in', '← लग इनमा फर्कनुहोस्')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
