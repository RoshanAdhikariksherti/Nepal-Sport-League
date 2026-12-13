import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, useMemo } from 'react';
import { sanitizeText } from '@/lib/sanitization';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

const REASONS = [
  { value: 'abuse', label: 'Abusive or harmful content' },
  { value: 'fake', label: 'Fake account or impersonation' },
  { value: 'spam', label: 'Spam or misleading information' },
  { value: 'unsafe', label: 'Harassment, bullying, or unsafe behavior' },
  { value: 'other', label: 'Cheating, match manipulation, or other' },
] as const;

export default function ReportContentScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  flex: { flex: 1 },
  container: commonStyles.screenContainer,
  content: { padding: 20, paddingBottom: 40 },
  back: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  backText: { color: colors.accent, marginLeft: 4 },
  title: { color: colors.text, fontSize: 22, fontWeight: 'bold', marginBottom: 6 },
  sub: { color: colors.textMuted, fontSize: 13, marginBottom: 20 },
  label: { color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 10, marginTop: 16 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 8, backgroundColor: colors.surface, marginBottom: 8 },
  selectedOption: { backgroundColor: colors.accentDeepest, borderWidth: 1, borderColor: colors.accent },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.textPlaceholder },
  radioSelected: { borderColor: colors.accent, backgroundColor: colors.accent },
  optionText: { color: colors.textSecondary, fontSize: 14 },
  selectedOptionText: { color: colors.text, fontWeight: '600' },
  textArea: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, minHeight: 100, fontSize: 14 },
  btn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 24 },
  disabled: { opacity: 0.65 },
  btnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 15 },
  note: { color: colors.textPlaceholder, fontSize: 11, textAlign: 'center', marginTop: 16, lineHeight: 16 },
}), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const params = useLocalSearchParams<{ type?: string; targetId?: string; targetName?: string }>();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (submitting) return;
    if (!reason) {
      toast.warn('Choose a reason before submitting the report.', 'Select a reason');
      Alert.alert('Select a reason', 'Choose a reason before submitting the report.');
      return;
    }
    if (!isSupabaseConfigured) {
      toast.error('Reporting is temporarily unavailable.', 'Unavailable');
      Alert.alert('Unavailable', 'Reporting is temporarily unavailable.');
      return;
    }
    if (!params.type || !params.targetId) {
      toast.warn('Missing report target. Please go back and try again.', 'Invalid report');
      Alert.alert('Invalid report', 'Missing report target. Please go back and try again.');
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('report_content', {
        p_type: params.type,
        p_target_id: params.targetId,
        p_reason: reason,
        p_details: sanitizeText(details, { maxLength: 500 }) || null,
      });
      if (error) throw error;
      toast.success('Thank you. Our team will review the report.', 'Report Submitted');
      Alert.alert('Report submitted', 'Thank you. Our team will review the report.', [{ text: 'OK' }]);
      navigation.goBack();
    } catch (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not submit report');
      Alert.alert('Could not submit report', errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const hasTarget = Boolean(params.type && params.targetId);

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={navigation.goBack} style={styles.back}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Report content</Text>
          {!hasTarget ? (
            <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.border, marginTop: 12, gap: 10 }}>
              <Ionicons name="flag-outline" size={28} color={colors.accent} />
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>Select an item to report</Text>
              <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 18 }}>
                Open the report option directly from a player profile, team page, match, or post so our team knows what to review.
              </Text>
              <TouchableOpacity style={[styles.btn, { marginTop: 6 }]} onPress={navigation.goBack}>
                <Text style={styles.btnText}>Go Back</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {params.targetName ? <Text style={styles.sub}>Reporting: {params.targetName}</Text> : null}
              <Text style={styles.label}>Reason for report</Text>
              {REASONS.map((r) => (
                <TouchableOpacity key={r.label} style={[styles.option, reason === r.value && styles.selectedOption]} onPress={() => setReason(r.value)}>
                  <View style={[styles.radio, reason === r.value && styles.radioSelected]} />
                  <Text style={[styles.optionText, reason === r.value && styles.selectedOptionText]}>{r.label}</Text>
                </TouchableOpacity>
              ))}
              <Text style={styles.label}>Additional details (optional)</Text>
              <TextInput
                style={styles.textArea}
                value={details}
                onChangeText={setDetails}
                placeholder="Provide any details that would help us review this report..."
                placeholderTextColor={colors.textPlaceholder}
                multiline
                numberOfLines={4}
                maxLength={500}
                textAlignVertical="top"
              />
              <TouchableOpacity style={[styles.btn, (submitting || !reason) && styles.disabled]} onPress={() => void submit()} disabled={submitting || !reason}>
                {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.btnText}>Submit report</Text>}
              </TouchableOpacity>
              <Text style={styles.note}>False reports may result in account suspension.</Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

