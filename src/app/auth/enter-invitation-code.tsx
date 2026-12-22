import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useTheme } from '@/theme/theme-context';
import { Button, Screen, ScreenHeader, IconButton, Input, useToast, ErrorState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useLanguage } from '@/lib/i18n';

export default function EnterInvitationCodeScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const router = useRouter();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { verifyInvitationCode, isLoading, error } = useAuth();

  const [invitationCode, setInvitationCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleVerifyCode = async () => {
    const clean = invitationCode.trim();
    if (!clean) {
      setLocalError(tx('Please enter your invitation code.', 'कृपया आफ्नो निमन्त्रणा कोड लेख्नुहोस्।'));
      return;
    }
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to verify the code.', 'तपाईं अफलाइन हुनुहुन्छ। कोड पुष्टि गर्न पुनः जोडिनुहोस्।'));
      return;
    }
    setLocalError(null);

    let result: Awaited<ReturnType<typeof verifyInvitationCode>>;
    try {
      result = await verifyInvitationCode(clean);
    } catch (err) {
      const message = err instanceof Error ? err.message : tx('Could not verify the code. Please try again.', 'कोड पुष्टि गर्न सकिएन। फेरि प्रयास गर्नुहोस्।');
      setLocalError(message);
      toast.error(message, tx('Verify Code', 'कोड पुष्टि गर्नुहोस्'));
      return;
    }

    if (result.success) {
      router.push({
        pathname: '/auth/signup',
        params: { invitationCode: clean },
      });
    } else {
      setLocalError(result.error || tx('Invalid code', 'अमान्य कोड'));
    }
  };

  const displayError = localError || error;

  if (!isSupabaseConfigured) {
    return (
      <Screen contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}>
        <ErrorState
          title={tx('Service unavailable', 'सेवा अनुपलब्ध')}
          message={tx('Invitation verification is temporarily unavailable. Please try again later.', 'निमन्त्रणा पुष्टि अहिलेका लागि अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।')}
        />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title={tx('Enter invitation code', 'निमन्त्रणा कोड लेख्नुहोस्')}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/auth/login'))}
            />
          }
        />
      }
      contentStyle={{ justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) }}
    >
      <View style={styles.hero}>
        <Ionicons name="ticket-outline" size={64} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text, fontSize: fontSize.h1, fontWeight: fontWeight.extrabold }]}>
          {tx('Invitation Code', 'निमन्त्रणा कोड')}
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary, fontSize: fontSize.body }]}>
          {tx('Enter the invitation code you received on WhatsApp', 'WhatsApp मा प्राप्त गरेको निमन्त्रणा कोड लेख्नुहोस्')}
        </Text>
      </View>

      <View style={styles.form}>
        <Input
          label={tx('Referral / Invitation Code', 'रेफरल / निमन्त्रणा कोड')}
          value={invitationCode}
          onChangeText={(text) => {
            setInvitationCode(text.toUpperCase());
            if (localError) setLocalError(null);
          }}
          placeholder="NSL-8K7P-X92M"
          autoCapitalize="characters"
          autoCorrect={false}
          leftIcon="ticket-outline"
          maxLength={14}
        />

        {displayError ? (
          <View
            style={[styles.notice, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm2 }]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Text style={[styles.noticeText, { color: colors.danger, fontSize: fontSize.note }]}>
              {displayError}
            </Text>
          </View>
        ) : null}

        <Button
          label={tx('Verify Code', 'कोड पुष्टि गर्नुहोस्')}
          variant="primary"
          size="lg"
          block
          onPress={() => void handleVerifyCode()}
          loading={isLoading}
          disabled={isLoading}
        />
      </View>

      <View style={styles.skipRow}>
        <Text style={{ color: colors.textSecondary, fontSize: fontSize.body }}>
          {tx("Don't have an invitation code?", 'निमन्त्रणा कोड छैन?')}
        </Text>
        <Button
          label={tx('Continue anyway', 'जारी राख्नुहोस्')}
          variant="ghost"
          size="sm"
          onPress={() => router.replace('/auth/signup')}
        />
      </View>

      <View
        style={[styles.infoBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderRadius: radii.md }]}
      >
        <Ionicons name="information-circle-outline" size={24} color={colors.primary} />
        <Text style={[styles.infoText, { color: colors.textSecondary, fontSize: fontSize.note }]}>
          {tx('Enter the referral code (e.g. NSL-XXXX-XXXX) or 6-digit invitation code you received via WhatsApp to continue. Inviters receive 50 points (1 point = Rs 1).', 'जारी राख्न WhatsApp मा प्राप्त गरेको रेफरल कोड (जस्तै NSL-XXXX-XXXX) वा ६ अङ्कको निमन्त्रणा कोड लेख्नुहोस्। निमन्त्रणा गर्नेले ५० अंक पाउँछन् (१ अंक = रु १)।')}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginBottom: 32 },
  title: { marginTop: 12 },
  subtitle: { marginTop: 8, textAlign: 'center' },
  form: { gap: 16 },
  notice: { padding: 12 },
  noticeText: { lineHeight: 18 },
  skipRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 24, gap: 2 },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, borderWidth: 1, marginTop: 24 },
  infoText: { flex: 1, lineHeight: 18 },
});
