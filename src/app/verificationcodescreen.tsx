import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useState, useMemo } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { duplicatePhoneMessage, isDuplicatePhoneError } from '@/lib/auth-errors';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

export default function VerificationCodeScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, flex: { flex: 1 }, header: { paddingHorizontal: 16, paddingTop: 8 }, backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' }, content: { flexGrow: 1, padding: 24, justifyContent: 'center' }, stepText: { color: colors.accent, fontSize: 12, marginBottom: 4 }, title: { fontSize: 24, fontWeight: 'bold', color: colors.text }, sub: { color: colors.textMuted, fontSize: 13, marginTop: 6, marginBottom: 20 }, otpInput: { backgroundColor: colors.surface, color: colors.text, padding: 14, borderRadius: 8, textAlign: 'center', fontSize: 20, letterSpacing: 5 }, resend: { alignSelf: 'center', padding: 14 }, resendText: { color: colors.accent, fontSize: 12 }, btn: { backgroundColor: colors.accent, minHeight: 48, padding: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, btnText: commonStyles.primaryButtonText }), [colors]);

  const navigation = useAppNavigation();
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  const [token, setToken] = useState('');
  const [working, setWorking] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const verify = async () => {
    if (!phone || !/^\d{6}$/.test(token)) { Alert.alert('Check the code', 'Enter the 6 digit code sent to your phone.'); return; }
    if (!isSupabaseConfigured) { Alert.alert('Service unavailable', 'Phone verification is temporarily unavailable. Please try again later.'); return; }
    setWorking(true);
    const { error } = await supabase.auth.verifyOtp({ phone, token, type: 'phone_change' });
    setWorking(false);
    if (error) {
      Alert.alert('Could not verify number', isDuplicatePhoneError(error) ? duplicatePhoneMessage() : friendlyError(error));
      return;
    }
    Alert.alert('Number verified', 'Your phone number has been verified.', [{ text: 'Continue', onPress: navigation.goBack }]);
  };

  const resendCode = async () => {
    if (!phone || cooldown > 0 || working) return;
    setWorking(true);
    const { error } = await supabase.auth.updateUser({ phone });
    setWorking(false);
    if (error) {
      Alert.alert('Could not resend code', isDuplicatePhoneError(error) ? duplicatePhoneMessage() : friendlyError(error));
      return;
    }
    setCooldown(60);
    Alert.alert('Code sent', 'A new verification code was sent.');
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={navigation.goBack}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.stepText}>Phone verification</Text>
          <Text style={styles.title}>Verify your number</Text>
          <Text style={styles.sub}>{phone ? `Enter the 6 digit code sent to ${phone}.` : 'Start phone verification again to receive a code.'}</Text>
          <TextInput
            style={styles.otpInput}
            value={token}
            onChangeText={(value) => setToken(value.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="6 digit code"
            placeholderTextColor={colors.textPlaceholder}
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            onSubmitEditing={() => void verify()}
          />
          <TouchableOpacity style={styles.resend} disabled={working || !phone || cooldown > 0} onPress={() => void resendCode()}>
            <Text style={[styles.resendText, (cooldown > 0 || !phone) && { opacity: 0.5 }]}>
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, (working || !phone) && { opacity: 0.6 }]} disabled={working || !phone} onPress={() => void verify()}>
            {working ? <ActivityIndicator color={colors.background} /> : <Text style={styles.btnText}>Verify number</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

