import React, { useState, useEffect } from 'react';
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
import { normalizeNepalMobile } from '@/lib/phone';
import { BrandLogo } from '@/components/brand-logo';
import { useLanguage } from '@/lib/i18n';

export default function VerifyWhatsAppScreen() {
  const tc = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const router = useRouter();
  const { verifyWhatsAppOTP, sendWhatsAppOTP, isLoading, error } = useAuth();

  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const normalizedPhone = () => normalizeNepalMobile(phoneNumber);

  const handleSendOTP = async () => {
    if (cooldown > 0) return;
    const phone = normalizedPhone();
    if (!phone) {
      setFieldError(tx('Enter a valid phone number (for example 98XXXXXXXX).', 'मान्य फोन नम्बर लेख्नुहोस् (उदाहरण 98XXXXXXXX)।'));
      return;
    }
    setFieldError(null);
    setDevOtp(null);
    setSentTo(null);
    const result = await sendWhatsAppOTP(phone);
    if (result.ok) {
      setSentTo(phone);
      setCooldown(60);
      if (result.devOtp) setDevOtp(result.devOtp);
    }
  };

  const handleVerify = async () => {
    const phone = normalizedPhone();
    if (!phone) {
      setFieldError(tx('Enter a valid phone number (for example 98XXXXXXXX).', 'मान्य फोन नम्बर लेख्नुहोस् (उदाहरण 98XXXXXXXX)।'));
      return;
    }
    if (sentTo && phone !== sentTo) {
      setFieldError(tx('The phone number changed. Request a code for this number.', 'फोन नम्बर परिवर्तन भयो। यस नम्बरका लागि कोड अनुरोध गर्नुहोस्।'));
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setFieldError(tx('Enter the 6-digit verification code sent to your WhatsApp.', 'तपाईंको WhatsApp मा पठाइएको ६ अङ्कको प्रमाणीकरण कोड लेख्नुहोस्।'));
      return;
    }
    setFieldError(null);
    await verifyWhatsAppOTP(phone, otp.trim());
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>{tx('Verify WhatsApp', 'WhatsApp पुष्टि गर्नुहोस्')}</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Logo/Brand */}
            <View style={styles.logoContainer}>
              <BrandLogo size={80} caption={tx('Verify Your Phone', 'आफ्नो फोन पुष्टि गर्नुहोस्')} />
            </View>

            {/* Instructions */}
            <Text style={[styles.instruction, { color: tc.mutedText }]}>
              {sentTo
                ? tx(`We sent a 6-digit code to ${sentTo} via WhatsApp. Enter it below to verify your account.`, `${sentTo} मा WhatsApp मार्फत ६ अङ्कको कोड पठायौं। खाता पुष्टि गर्न तल लेख्नुहोस्।`)
                : tx('Enter your WhatsApp number and we will send you a 6-digit verification code.', 'आफ्नो WhatsApp नम्बर लेख्नुहोस्, हामी तपाईंलाई ६ अङ्कको प्रमाणीकरण कोड पठाउनेछौं।')}
            </Text>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label={tx('Phone Number', 'फोन नम्बर')}
                value={phoneNumber}
                onChangeText={(value) => {
                  setPhoneNumber(value);
                  if (fieldError) setFieldError(null);
                }}
                placeholder="98XXXXXXXX"
                keyboardType="phone-pad"
                leftIcon="call-outline"
              />
              
              <Input
                label={tx('Verification Code', 'प्रमाणीकरण कोड')}
                value={otp}
                onChangeText={(value) => {
                  setOtp(value.replace(/\D/g, '').slice(0, 6));
                  if (fieldError) setFieldError(null);
                }}
                placeholder="123456"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={6}
                leftIcon="key-outline"
              />

              {__DEV__ && devOtp && (
                <View style={[styles.errorContainer, { backgroundColor: tc.warningSoft }]}>
                  <Ionicons name="flask-outline" size={16} color={tc.warningAccent} />
                  <Text style={[styles.errorText, { color: tc.warningAccent }]}>
                    {tx('Dev mode — your code is', 'डेभ मोड — तपाईंको कोड हो')} {devOtp}
                  </Text>
                </View>
              )}

              {(error || fieldError) && (
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorText, { color: tc.danger }]}>{error ?? fieldError}</Text>
                </View>
              )}

              <Button 
                label={cooldown > 0 ? tx(`Resend Code (${cooldown}s)`, `कोड फेरि पठाउनुहोस् (${cooldown} सेकेन्ड)`) : tx('Send OTP', 'OTP पठाउनुहोस्')} 
                variant="primary" 
                size="lg" 
                onPress={handleSendOTP}
                loading={isLoading}
                disabled={isLoading || cooldown > 0}
                accessibilityLabel={cooldown > 0 ? `Resend Code in ${cooldown} seconds` : 'Send OTP code via WhatsApp'}
              />
              
              <Button 
                label={tx('Verify', 'पुष्टि गर्नुहोस्')} 
                variant="soft" 
                size="lg" 
                onPress={handleVerify}
                loading={isLoading}
                disabled={isLoading || !otp.trim()}
                accessibilityLabel="Verify WhatsApp OTP code"
              />
            </View>

            {/* Back to login */}
            <TouchableOpacity
              style={styles.backLink}
              onPress={() => router.push('/auth/login')}
              accessibilityRole="button"
              accessibilityLabel="Back to sign in screen"
            >
              <Text style={[styles.backText, { color: tc.primary }]}>{tx('← Back to Sign In', '← साइन इनमा फर्कनुहोस्')}</Text>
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
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 12,
  },
  instruction: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 24,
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
  backLink: {
    alignItems: 'center',
    marginTop: 16,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
});