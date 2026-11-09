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

export default function VerifyWhatsAppScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const { verifyWhatsAppOTP, sendWhatsAppOTP, isLoading, error } = useAuth();

  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const normalizedPhone = (): string | null => {
    const digits = phoneNumber.replace(/\D/g, '');
    if (/^9\d{9}$/.test(digits)) return `+977${digits}`;
    if (/^9779\d{9}$/.test(digits)) return `+${digits}`;
    if (/^\+?[1-9]\d{8,14}$/.test(phoneNumber.trim().replace(/\s/g, ''))) {
      return phoneNumber.trim().replace(/\s/g, '').startsWith('+')
        ? phoneNumber.trim().replace(/\s/g, '')
        : `+${phoneNumber.trim().replace(/\s/g, '')}`;
    }
    return null;
  };

  const handleSendOTP = async () => {
    const phone = normalizedPhone();
    if (!phone) {
      setFieldError('Enter a valid phone number (for example 98XXXXXXXX).');
      return;
    }
    setFieldError(null);
    setDevOtp(null);
    setSentTo(null);
    const result = await sendWhatsAppOTP(phone);
    if (result.ok) {
      setSentTo(phone);
      if (result.devOtp) setDevOtp(result.devOtp);
    }
  };

  const handleVerify = async () => {
    const phone = normalizedPhone();
    if (!phone) {
      setFieldError('Enter a valid phone number (for example 98XXXXXXXX).');
      return;
    }
    if (!/^\d{4,8}$/.test(otp.trim())) {
      setFieldError('Enter the verification code sent to your WhatsApp.');
      return;
    }
    setFieldError(null);
    await verifyWhatsAppOTP(phone, otp.trim());
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Verify Phone</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Logo/Brand */}
            <View style={styles.logoContainer}>
              <Ionicons name="logo-whatsapp" size={64} color={tc.primary} />
              <Text style={[styles.title, { color: tc.cardText }]}>Verify Your Phone</Text>
            </View>

            {/* Instructions */}
            <Text style={[styles.instruction, { color: tc.mutedText }]}>
              {sentTo
                ? `We sent a 6-digit code to ${sentTo} via WhatsApp. Enter it below to verify your account.`
                : 'Enter your WhatsApp number and we will send you a 6-digit verification code.'}
            </Text>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label="Phone Number"
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                placeholder="98XXXXXXXX"
                keyboardType="phone-pad"
                leftIcon="call-outline"
              />
              
              <Input
                label="Verification Code"
                value={otp}
                onChangeText={setOtp}
                placeholder="123456"
                keyboardType="number-pad"
                maxLength={6}
                leftIcon="key-outline"
              />

              {devOtp && (
                <View style={[styles.errorContainer, { backgroundColor: tc.warningSoft }]}>
                  <Ionicons name="flask-outline" size={16} color={tc.warningAccent} />
                  <Text style={[styles.errorText, { color: tc.warningAccent }]}>
                    Dev mode — your code is {devOtp}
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
                label="Send OTP" 
                variant="primary" 
                size="lg" 
                onPress={handleSendOTP}
                loading={isLoading}
                disabled={isLoading}
              />
              
              <Button 
                label="Verify" 
                variant="soft" 
                size="lg" 
                onPress={handleVerify}
                loading={isLoading}
                disabled={isLoading}
              />
            </View>

            {/* Back to login */}
            <TouchableOpacity
              style={styles.backLink}
              onPress={() => router.push('/auth/login')}
            >
              <Text style={[styles.backText, { color: tc.primary }]}>← Back to Sign In</Text>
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