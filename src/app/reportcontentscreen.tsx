import { friendlyError } from '@/lib/errors';
import { useState, useMemo } from 'react';
import { sanitizeText } from '@/lib/sanitization';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Button, Card, Screen, ScreenHeader, TextArea, useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';

const REASONS = [
  { value: 'abuse', label: 'Abusive or harmful content', labelNe: 'अपमानजनक वा हानिकारक सामग्री' },
  { value: 'fake', label: 'Fake account or impersonation', labelNe: 'नक्कली खाता वा पहिचान भेष' },
  { value: 'spam', label: 'Spam or misleading information', labelNe: 'स्प्याम वा भ्रामक जानकारी' },
  { value: 'unsafe', label: 'Harassment, bullying, or unsafe behavior', labelNe: 'उत्पीडन, बदमासी, वा असुरक्षित व्यवहार' },
  { value: 'other', label: 'Cheating, match manipulation, or other', labelNe: 'ठगी, खेल हेरफेर, वा अन्य' },
] as const;

export default function ReportContentScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    content: { paddingTop: 4 },
    sub: { color: colors.textMuted, fontSize: 13, marginBottom: 8 },
    label: { color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 10, marginTop: 16 },
    option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 8, backgroundColor: colors.surface, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
    selectedOption: { backgroundColor: colors.accentDeepest, borderColor: colors.accent },
    radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.textPlaceholder },
    radioSelected: { borderColor: colors.accent, backgroundColor: colors.accent },
    optionText: { color: colors.textSecondary, fontSize: 14 },
    selectedOptionText: { color: colors.text, fontWeight: '600' },
    note: { color: colors.textPlaceholder, fontSize: 11, textAlign: 'center', marginTop: 16, lineHeight: 16 },
    noTargetIcon: { marginBottom: 4 },
    noTargetTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
    noTargetText: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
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
      toast.warn(tx('Choose a reason before submitting the report.', 'रिपोर्ट पेश गर्नु अघि कारण रोज्नुहोस्।'), tx('Select a reason', 'कारण रोज्नुहोस्'));
      return;
    }
    if (!isSupabaseConfigured) {
      toast.error(tx('Reporting is temporarily unavailable.', 'रिपोर्टिङ अस्थायी रूपमा अनुपलब्ध छ।'), tx('Unavailable', 'अनुपलब्ध'));
      return;
    }
    if (!params.type || !params.targetId) {
      toast.warn(tx('Missing report target. Please go back and try again.', 'रिपोर्ट लक्ष्य छुटेको। फर्केर फेरि प्रयास गर्नुहोस्।'), tx('Invalid report', 'अमान्य रिपोर्ट'));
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
      toast.success(tx('Thank you. Our team will review the report.', 'धन्यवाद। हाम्रो टोलीले रिपोर्ट समीक्षा गर्नेछ।'), tx('Report Submitted', 'रिपोर्ट पेश भयो'));
      navigation.goBack();
    } catch (error) {
      toast.error(friendlyError(error), tx('Could not submit report', 'रिपोर्ट पेश गर्न सकिएन'));
    } finally {
      setSubmitting(false);
    }
  };

  const hasTarget = Boolean(params.type && params.targetId);

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={tx('Report content', 'विवरण रिपोर्ट')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel="Go back"
              onPress={navigation.goBack}
            />
          }
        />
      }
    >
      <View style={[styles.content, formColumn]}>
        {!hasTarget ? (
          <Card>
            <View style={{ gap: 10 }}>
              <Ionicons style={styles.noTargetIcon} name="flag-outline" size={28} color={colors.accent} />
              <Text style={styles.noTargetTitle}>{tx('Select an item to report', 'रिपोर्ट गर्न वस्तु रोज्नुहोस्')}</Text>
              <Text style={styles.noTargetText}>
                {tx('Open the report option directly from a player profile, team page, match, or post so our team knows what to review.', 'खेलाडी प्रोफाइल, टोली पृष्ठ, खेल वा पोस्टबाट सिधै रिपोर्ट विकल्प खोल्नुहोस् ताकि हाम्रो टोलीले के समीक्षा गर्ने भन्ने जानोस्।')}
              </Text>
              <Button label={tx('Go Back', 'फर्कनुहोस्')} variant="outline" size="sm" style={{ marginTop: 6 }} onPress={navigation.goBack} />
            </View>
          </Card>
        ) : (
          <View style={[styles.content, formColumn]}>
            {params.targetName ? <Text style={styles.sub}>{tx('Reporting:', 'रिपोर्ट गर्दै:')}{params.targetName}</Text> : null}
            <Text style={styles.label}>{tx('Reason for report', 'रिपोर्टको कारण')}</Text>
            {REASONS.map((r) => (
              <TouchableOpacity key={r.label} accessibilityRole="button" style={[styles.option, reason === r.value && styles.selectedOption]} onPress={() => setReason(r.value)}>
                <View style={[styles.radio, reason === r.value && styles.radioSelected]} />
                <Text style={[styles.optionText, reason === r.value && styles.selectedOptionText]}>{tx(r.label, r.labelNe)}</Text>
              </TouchableOpacity>
            ))}
            <Text style={styles.label}>{tx('Additional details (optional)', 'थप विवरण (वैकल्पिक)')}</Text>
            <TextArea
              value={details}
              onChangeText={setDetails}
              placeholder={tx('Provide any details that would help us review this report...', 'यो रिपोर्ट समीक्षामा मद्दत गर्ने कुनै विवरण दिनुहोस्...')}
              maxLength={500}
            />
            <Button
              block
              label={tx('Submit report', 'रिपोर्ट पेश गर्नुहोस्')}
              loading={submitting}
              disabled={submitting || !reason}
              style={{ marginTop: 24 }}
              onPress={() => void submit()}
            />
            <Text style={styles.note}>{tx('False reports may result in account suspension.', 'झूटा रिपोर्टले खाता निलम्ब निम्त्याउन सक्छ।')}</Text>
          </View>
        )}
      </View>
    </Screen>
  );
}
