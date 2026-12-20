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
import { useLocalSearchParams } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { duplicatePhoneMessage, isDuplicatePhoneError } from '@/lib/auth-errors';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { Button, Screen, Input } from '@/components/ui';
import { BrandLogo } from '@/components/brand-logo';

export default function VerificationCodeScreen() {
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
    resendLink: { alignItems: 'center', marginTop: 4 },
    resendText: { fontSize: 14, fontWeight: '600', color: tc.primary },
  }), [tc]);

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
      Alert.alert(tx('Service unavailable', 'सेवा उपलब्ध छैन'), tx('Phone verification is temporarily unavailable. Please try again later.', 'फोन प्रमाणीकरण अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।'));
      return;
    }
    setFieldError(null);
    setWorking(true);
    const { error } = await supabase.auth.verifyOtp({ phone, token, type: 'phone_change' });
    setWorking(false);
    if (error) {
      setFieldError(isDuplicatePhoneError(error) ? duplicatePhoneMessage() : friendlyError(error));
      return;
    }
    Alert.alert(tx('Number verified', 'नम्बर प्रमाणित भयो'), tx('Your phone number has been verified.', 'तपाईंको फोन नम्बर प्रमाणित भएको छ।'), [{ text: tx('Continue', 'जारी राख्नुहोस्'), onPress: navigation.goBack }]);
  };

  const resendCode = async () => {
    if (!phone || cooldown > 0 || working) return;
    setFieldError(null);
    setWorking(true);
    const { error } = await supabase.auth.updateUser({ phone });
    setWorking(false);
    if (error) {
      setFieldError(isDuplicatePhoneError(error) ? duplicatePhoneMessage() : friendlyError(error));
      return;
    }
    setCooldown(60);
    Alert.alert(tx('Code sent', 'कोड पठाइयो'), tx('A new verification code was sent.', 'नयाँ प्रमाणीकरण कोड पठाइएको छ।'));
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText, fontWeight: '700' }}>{tx('Verify number', 'नम्बर प्रमाणित गर्नुहोस्')}</Text></View>}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            <View style={styles.logoContainer}>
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
                <View style={styles.errorContainer}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={styles.errorText}>{fieldError}</Text>
                </View>
              )}

              <Button
                label={tx('Verify number', 'नम्बर प्रमाणित गर्नुहोस्')}
                variant="primary"
                size="lg"
                onPress={() => void verify()}
                loading={working}
                disabled={working || !phone}
                accessibilityLabel={tx('Verify phone number', 'फोन नम्बर प्रमाणित गर्नुहोस्')}
              />

              <TouchableOpacity
                style={styles.resendLink}
                accessibilityRole="button"
                accessibilityLabel={tx('Resend verification code', 'प्रमाणीकरण कोड पुनः पठाउनुहोस्')}
                disabled={working || !phone || cooldown > 0}
                onPress={() => void resendCode()}
              >
                <Text style={[styles.resendText, (cooldown > 0 || !phone) && { opacity: 0.5 }]}>
                  {cooldown > 0 ? `${tx('Resend code in', '')}${cooldown}${tx('s', ' सेकेन्डपछि कोड पुनः पठाउनुहोस्')}` : tx('Resend code', 'कोड पुनः पठाउनुहोस्')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
