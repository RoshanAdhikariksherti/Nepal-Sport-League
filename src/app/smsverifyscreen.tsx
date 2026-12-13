import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, useMemo } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { duplicatePhoneMessage, isDuplicatePhoneError } from '@/lib/auth-errors';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

export default function SmsVerifyScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: { paddingHorizontal: 16, paddingTop: 8 }, backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' }, content: { flexGrow: 1, padding: 24, justifyContent: 'center' }, title: { fontSize: 24, fontWeight: 'bold', color: colors.text, marginBottom: 4 }, subTitle: { color: colors.textMuted, fontSize: 13, marginBottom: 20 }, phoneRow: { flexDirection: 'row' }, input: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, fontSize: 15 }, prefix: { width: 65, textAlign: 'center' }, phone: { flex: 1, marginLeft: 10 }, info: { color: colors.textPlaceholder, fontSize: 12, marginVertical: 14 }, btn: { backgroundColor: colors.accent, minHeight: 48, padding: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, btnText: { color: colors.background, fontWeight: 'bold', fontSize: 15 } }), [colors]);

  const navigation = useAppNavigation();
  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState(false);
  const sendCode = async () => {
    const digits = phone.replace(/\D/g, '');
    if (!/^9[0-9]{9}$/.test(digits)) { Alert.alert('Check your number', 'Enter a valid 10 digit Nepali mobile number.'); return; }
    if (!isSupabaseConfigured) { Alert.alert('Service unavailable', 'Phone verification is temporarily unavailable. Please try again later.'); return; }
    setSending(true);
    const e164 = `+977${digits}`;
    const { error } = await supabase.auth.updateUser({ phone: e164 });
    setSending(false);
    if (error) {
      Alert.alert('Could not send code', isDuplicatePhoneError(error) ? duplicatePhoneMessage() : friendlyError(error));
      return;
    }
    navigation.navigate('VerificationCode', { phone: e164 });
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={navigation.goBack}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>Mobile number</Text>
          <Text style={styles.subTitle}>Enter your number and Supabase will send a verification code.</Text>
          <View style={styles.phoneRow}>
            <TextInput style={[styles.input, styles.prefix]} value="+977" editable={false} />
            <TextInput
              style={[styles.input, styles.phone]}
              placeholder="98XXXXXXXX"
              placeholderTextColor={colors.textPlaceholder}
              keyboardType="phone-pad"
              autoComplete="tel"
              value={phone}
              onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))}
              maxLength={10}
              returnKeyType="done"
              onSubmitEditing={() => void sendCode()}
            />
          </View>
          <Text style={styles.info}>Your phone number is used for account verification.</Text>
          <TouchableOpacity style={[styles.btn, sending && { opacity: 0.6 }]} disabled={sending} onPress={() => void sendCode()}>
            {sending ? <ActivityIndicator color={colors.background} /> : <Text style={styles.btnText}>Send code by SMS</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

