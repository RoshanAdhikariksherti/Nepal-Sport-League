import { friendlyError } from '@/lib/errors';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { authCallbackUrl } from '@/lib/auth-links';
import { useAuthSession } from '@/lib/auth-session';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useTheme } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { Button, Screen, ScreenHeader, Input, useToast } from '@/components/ui';
import { BrandLogo } from '@/components/brand-logo';

export default function VerifyAccountScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const styles = useMemo(() => StyleSheet.create({
    wrap: { justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) },
    logoWrap: { alignItems: 'center', marginBottom: spacing.xl },
    instruction: { fontSize: fontSize.body, color: colors.textSecondary, lineHeight: 20, textAlign: 'center', marginBottom: spacing.xl },
    form: { gap: spacing.base },
    notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radii.sm2 },
    noticeText: { fontSize: fontSize.note, fontWeight: fontWeight.medium, color: colors.danger, flex: 1, lineHeight: 18 },
    divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl, marginBottom: spacing.base },
    dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    dividerText: { fontSize: fontSize.note, fontWeight: fontWeight.semibold, color: colors.textSecondary },
    methods: { gap: spacing.md },
    backRow: { alignItems: 'center', marginTop: spacing.xl },
  }), [colors, spacing, radii, fontSize, fontWeight, insets.top]);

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
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to resend the email.', 'तपाईं अफलाइन हुनुहुन्छ। इमेल पठाउन पुनः जोडिनुहोस्।'));
      return;
    }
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
      toast.success(tx('Open the latest link or enter your 6-digit verification code.', 'भर्खरैको लिंक खोल्नुहोस् वा आफ्नो ६ अंकको प्रमाणीकरण कोड लेख्नुहोस्।'), tx('Confirmation email sent', 'पुष्टिकरण इमेल पठाइयो'));
    } catch (error) {
      console.error('[verifyaccount] resend confirmation email failed', error);
      toast.error(friendlyError(error), tx('Could not resend email', 'इमेल पुनः पठाउन सकिएन'));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Screen header={<ScreenHeader title={tx('Verify account', 'खाता प्रमाणित गर्नुहोस्')} back />}>
      <View style={styles.wrap}>
        <View style={styles.logoWrap}>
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
            <View style={styles.notice} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.noticeText}>{fieldError}</Text>
            </View>
          )}

          <Button
            label={working ? undefined : cooldown > 0 ? `${tx('Resend in', '')}${cooldown}${tx('s', ' सेकेन्डपछि पुनः पठाउनुहोस्')}` : tx('Resend confirmation email', 'पुष्टिकरण इमेल पुनः पठाउनुहोस्')}
            variant="primary"
            size="lg"
            block
            onPress={() => void resendEmail()}
            disabled={working || !isSupabaseConfigured || cooldown > 0}
            accessibilityLabel={cooldown > 0 ? `${tx('Resend confirmation email in', '')}${cooldown}${tx(' seconds', ' सेकेन्डपछि पुष्टिकरण इमेल पुनः पठाउनुहोस्')}` : tx('Resend confirmation email', 'पुष्टिकरण इमेल पुनः पठाउनुहोस्')}
          >
            {working ? <ActivityIndicator size="small" color={colors.onPrimary} /> : null}
          </Button>
        </View>

        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>{tx('or verify another way', 'वा अर्को तरिकाले प्रमाणित गर्नुहोस्')}</Text>
          <View style={styles.dividerLine} />
        </View>

        {/* The code-entry and WhatsApp/SMS screens are mounted only while signed
            out (`Stack.Protected guard={!authenticated}`), and the WhatsApp flow
            provisions credentials that require an empty session. Offering them to
            a signed-in user navigates to an unmounted route and throws, so they
            are shown only in the state where they actually work. */}
        {!session ? (
          <View style={styles.methods}>
            <Button
              label={tx('Enter 6-digit email code', '६ अंकको इमेल कोड लेख्नुहोस्')}
              variant="soft"
              size="lg"
              block
              icon="mail-open-outline"
              onPress={() => router.push({ pathname: '/auth/verify-email', params: { email: email.trim() } })}
            />
            <Button
              label={tx('Verify with WhatsApp', 'WhatsApp बाट प्रमाणित गर्नुहोस्')}
              variant="soft"
              size="lg"
              block
              icon="logo-whatsapp"
              onPress={() => navigation.navigate('VerifyWhatsApp')}
            />
            <Button
              label={tx('Verify mobile number by SMS', 'SMS मार्फत मोबाइल नम्बर प्रमाणित गर्नुहोस्')}
              variant="soft"
              size="lg"
              block
              icon="chatbubble-ellipses-outline"
              onPress={() => navigation.navigate('VerifyWhatsApp')}
            />
          </View>
        ) : (
          <View style={styles.methods}>
            <Button
              label={tx('Verify phone number in Settings', 'सेटिङमा फोन नम्बर प्रमाणित गर्नुहोस्')}
              variant="soft"
              size="lg"
              block
              icon="call-outline"
              onPress={() => navigation.navigate('AppSettings')}
            />
          </View>
        )}

        <View style={styles.backRow}>
          {session ? (
            <Button
              label={tx('Continue to the app', 'एपमा जानुहोस्')}
              variant="ghost"
              size="sm"
              onPress={() => navigation.replace('Home')}
            />
          ) : (
            <Button
              label={tx('Back to log in', 'लग इनमा फर्कनुहोस्')}
              variant="ghost"
              size="sm"
              onPress={() => navigation.navigate('Login')}
            />
          )}
        </View>
      </View>
    </Screen>
  );
}
