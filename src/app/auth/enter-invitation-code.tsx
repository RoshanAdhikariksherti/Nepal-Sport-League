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
import { useLanguage } from '@/lib/i18n';

export default function EnterInvitationCodeScreen() {
  const tc = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const router = useRouter();
  const { verifyInvitationCode, isLoading, error } = useAuth();
  
  const [invitationCode, setInvitationCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleVerifyCode = async () => {
    const clean = invitationCode.trim();
    if (!clean) {
      setLocalError(tx('Please enter your invitation code.', 'कृपया आफ्नो निमन्त्रणा कोड लेख्नुहोस्।'));
      return;
    }
    setLocalError(null);

    const result = await verifyInvitationCode(clean);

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

  return (
    <Screen header={
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/auth/login'))}
        >
          <Ionicons name="chevron-back" size={24} color={tc.accent} />
        </TouchableOpacity>
        <Text style={{ color: tc.cardText, fontSize: 16, fontWeight: '700' }}>{tx('Enter invitation code', 'निमन्त्रणा कोड लेख्नुहोस्')}</Text>
        <View style={{ width: 24 }} />
      </View>
    }>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Header */}
            <View style={styles.headerContainer}>
              <Ionicons name="ticket-outline" size={64} color={tc.primary} />
              <Text style={[styles.title, { color: tc.cardText }]}>{tx('Invitation Code', 'निमन्त्रणा कोड')}</Text>
              <Text style={[styles.subtitle, { color: tc.mutedText }]}>
                {tx('Enter the invitation code you received on WhatsApp', 'WhatsApp मा प्राप्त गरेको निमन्त्रणा कोड लेख्नुहोस्')}
              </Text>
            </View>

            {/* Form */}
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
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorText, { color: tc.danger }]}>{displayError}</Text>
                </View>
              ) : null}

              <Button
                label={tx('Verify Code', 'कोड पुष्टि गर्नुहोस्')}
                variant="primary"
                size="lg"
                onPress={handleVerifyCode}
                loading={isLoading}
                disabled={isLoading}
              />
            </View>

            {/* Skip Option */}
            <View style={styles.skipContainer}>
              <Text style={[styles.skipText, { color: tc.mutedText }]}>{tx('Don\'t have an invitation code?', 'निमन्त्रणा कोड छैन?')} </Text>
              <TouchableOpacity onPress={() => router.replace('/auth/signup')}>
                <Text style={[styles.skipLink, { color: tc.primary }]}>{tx('Continue anyway', 'जारी राख्नुहोस्')}</Text>
              </TouchableOpacity>
            </View>

            {/* Info Box */}
            <View style={[styles.infoBox, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
              <Ionicons name="information-circle-outline" size={24} color={tc.primary} />
              <Text style={[styles.infoText, { color: tc.mutedText }]}>
                {tx('Enter the referral code (e.g. NSL-XXXX-XXXX) or 6-digit invitation code you received via WhatsApp to continue. Inviters receive 50 points (1 point = Rs 1).', 'जारी राख्न WhatsApp मा प्राप्त गरेको रेफरल कोड (जस्तै NSL-XXXX-XXXX) वा ६ अङ्कको निमन्त्रणा कोड लेख्नुहोस्। निमन्त्रणा गर्नेले ५० अंक पाउँछन् (१ अंक = रु १)।')}
              </Text>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  headerContainer: {
    alignItems: 'center',
    marginBottom: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 12,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '400',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 16,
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
  skipContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
    gap: 4,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '500',
  },
  skipLink: {
    fontSize: 14,
    fontWeight: '600',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 24,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
  },
});