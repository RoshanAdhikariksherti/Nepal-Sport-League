import { friendlyError } from '@/lib/errors';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { duplicatePhoneMessage, isDuplicatePhoneError } from '@/lib/auth-errors';
import { useTheme } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { Button, Screen, ScreenHeader, Input, useToast, useConfirm } from '@/components/ui';
import { BrandLogo } from '@/components/brand-logo';

export default function VerificationCodeScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const toast = useToast();
  const { confirm } = useConfirm();
  const { isOnline } = useNetworkStatus();
  const styles = useMemo(() => StyleSheet.create({
    wrap: { justifyContent: 'center', paddingTop: Math.max(insets.top, spacing.base) },
    logoWrap: { alignItems: 'center', marginBottom: spacing.xl },
    instruction: { fontSize: fontSize.body, color: colors.textSecondary, lineHeight: 20, textAlign: 'center', marginBottom: spacing.xl },
    form: { gap: spacing.base },
    notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radii.sm2 },
    noticeText: { fontSize: fontSize.note, fontWeight: fontWeight.medium, color: colors.danger, flex: 1, lineHeight: 18 },
    resendRow: { alignItems: 'center', marginTop: spacing.xs },
    verifyLabel: { color: colors.onPrimary, fontSize: fontSize.body, fontWeight: fontWeight.bold },
  }), [colors, spacing, radii, fontSize, fontWeight, insets.top]);

  const navigation = useAppNavigation();
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  const [token, setToken] = useState('');
  const [working, setWorking] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const verify = async () => {
    if (!phone || !/^\d{6}$/.test(token)) {
      setFieldError(tx('Enter the 6-digit code sent to your phone.', 'तपाईंको फोनमा पठाइएको ६ अंकको कोड लेख्नुहोस्।'));
      return;
    }
    if (!isSupabaseConfigured) {
      toast.error(tx('Phone verification is temporarily unavailable. Please try again later.', 'फोन प्रमाणीकरण अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।'), tx('Service unavailable', 'सेवा उपलब्ध छैन'));
      return;
    }
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to verify.', 'तपाईं अफलाइन हुनुहुन्छ। पुष्टि गर्न पुनः जोडिनुहोस्।'));
      return;
    }
    setFieldError(null);
    setWorking(true);
    let otpError: unknown;
    try {
      const { error } = await supabase.auth.verifyOtp({ phone, token, type: 'phone_change' });
      otpError = error;
    } catch (cause) {
      setWorking(false);
      toast.error(friendlyError(cause), tx('Could not verify', 'प्रमाणित गर्न सकिएन'));
      return;
    }
    setWorking(false);
    if (otpError) {
      setFieldError(isDuplicatePhoneError(otpError) ? duplicatePhoneMessage() : friendlyError(otpError));
      return;
    }
    await confirm({
      title: tx('Number verified', 'नम्बर प्रमाणित भयो'),
      message: tx('Your phone number has been verified.', 'तपाईंको फोन नम्बर प्रमाणित भएको छ।'),
      confirmText: tx('Continue', 'जारी राख्नुहोस्'),
      cancelable: false,
    });
    navigation.goBack();
  };

  const resendCode = async () => {
    if (!phone || cooldown > 0 || working) return;
    if (!isOnline) {
      toast.error(tx('You are offline. Reconnect to resend the code.', 'तपाईं अफलाइन हुनुहुन्छ। कोड पठाउन पुनः जोडिनुहोस्।'));
      return;
    }
    setFieldError(null);
    setWorking(true);
    const { error } = await supabase.auth.updateUser({ phone });
    setWorking(false);
    if (error) {
      setFieldError(isDuplicatePhoneError(error) ? duplicatePhoneMessage() : friendlyError(error));
      return;
    }
    setCooldown(60);
    toast.success(tx('A new verification code was sent.', 'नयाँ प्रमाणीकरण कोड पठाइएको छ।'), tx('Code sent', 'कोड पठाइयो'));
  };

  return (
    <Screen header={<ScreenHeader title={tx('Verify number', 'नम्बर प्रमाणित गर्नुहोस्')} />}>
      <View style={styles.wrap}>
        <View style={styles.logoWrap}>
          <BrandLogo size={80} caption={tx('Enter your code', 'आफ्नो कोड लेख्नुहोस्')} />
        </View>

        <Text style={styles.instruction}>
          {phone ? `${tx('Enter the 6-digit code sent to', 'तपाईंको')} ${phone}${tx('.', 'मा पठाइएको ६ अंकको कोड लेख्नुहोस्।')}` : tx('Start phone verification again to receive a code.', 'कोड पाउन फोन प्रमाणीकरण फेरि सुरु गर्नुहोस्।')}
        </Text>

        <View style={styles.form}>
          <Input
            label={tx('Verification Code', 'प्रमाणीकरण कोड')}
            value={token}
            onChangeText={(value) => {
              setToken(value.replace(/\D/g, '').slice(0, 6));
              if (fieldError) setFieldError(null);
            }}
            placeholder="123456"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            autoCorrect={false}
            maxLength={6}
            leftIcon="key-outline"
            error={fieldError}
          />

          {fieldError && (
            <View style={styles.notice} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.noticeText}>{fieldError}</Text>
            </View>
          )}

          <Button
            variant="primary"
            size="lg"
            block
            onPress={() => void verify()}
            disabled={working || !phone}
            accessibilityLabel={tx('Verify phone number', 'फोन नम्बर प्रमाणित गर्नुहोस्')}
          >
            {working ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Text style={styles.verifyLabel}>{tx('Verify number', 'नम्बर प्रमाणित गर्नुहोस्')}</Text>
            )}
          </Button>

          <View style={styles.resendRow}>
            <Button
              label={cooldown > 0 ? `${tx('Resend code in', '')}${cooldown}${tx('s', ' सेकेन्डपछि कोड पुनः पठाउनुहोस्')}` : tx('Resend code', 'कोड पुनः पठाउनुहोस्')}
              variant="ghost"
              size="sm"
              onPress={() => void resendCode()}
              disabled={working || !phone || cooldown > 0}
              accessibilityLabel={tx('Resend verification code', 'प्रमाणीकरण कोड पुनः पठाउनुहोस्')}
            />
          </View>
        </View>
      </View>
    </Screen>
  );
}
