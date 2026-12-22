import { friendlyError } from '@/lib/errors';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Select, useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { invalidateLeagues } from '@/lib/queries';
import { loadSports, useSports, type Sport } from '@/lib/sports';
import { formatGroundPriceShort, selectGroundsWithPricing } from '@/lib/ground-pricing';
import { GroundLocationActions, type ResolvedGroundRow } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';

const TYPES = ['Knockout', 'League', 'Cup'] as const;
const TEAM_CAPS = [8, 16, 32] as const;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function todayIso(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function plusDaysIso(days: number): string {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseIso(value: string): Date | null {
  if (!DATE_PATTERN.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export default function CreateTournamentScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    eyebrow: { color: colors.accent, fontSize: 10.5, fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', marginBottom: 4 },
    content: { padding: 16, paddingBottom: 40 },
    card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16 },
    intro: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 4 },
    label: { color: colors.textSecondary, fontSize: 13, marginTop: 14, marginBottom: 6, fontWeight: '600' },
    required: { color: colors.dangerSoft },
    input: { backgroundColor: colors.surfaceAlt ?? colors.surfaceMuted, color: colors.text, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 13, borderWidth: 1, borderColor: colors.border },
    textArea: { minHeight: 74, textAlignVertical: 'top' },
    hint: { color: colors.textMuted, fontSize: 11, marginTop: 5, lineHeight: 16 },
    error: { color: colors.dangerSoft, fontSize: 12, marginTop: 8, lineHeight: 17 },
    rowGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { backgroundColor: colors.surfaceAlt ?? colors.surfaceMuted, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
    activeChip: { backgroundColor: colors.accent, borderColor: colors.accent },
    chipText: { color: colors.textSecondary, fontSize: 12 },
    activeChipText: { color: colors.onPrimary, fontWeight: '700' },
    preview: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 12, marginTop: 16 },
    previewText: { color: colors.textSecondary, fontSize: 12, flex: 1, lineHeight: 17 },
    actions: { flexDirection: 'row', gap: 10, marginTop: 22 },
    submitBtn: { flex: 1, backgroundColor: colors.accent, borderRadius: 8, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
    submitText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 15 },
    cancelBtn: { paddingHorizontal: 18, paddingVertical: 14, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
    cancelText: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
    disabled: { opacity: 0.65 },
    selectRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
    selectCell: { width: 160, marginBottom: 0 },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { sports, isLoading: sportsLoading, error: sportsHookError } = useSports();
  const { location: userLocation } = useLiveUserLocation(false);
  const [retriedSports, setRetriedSports] = useState<Sport[] | null>(null);
  const [retryingSports, setRetryingSports] = useState(false);

  const [name, setName] = useState('');
  const [sportId, setSportId] = useState<number | null>(null);
  const [type, setType] = useState<(typeof TYPES)[number]>('Knockout');
  const [teamCap, setTeamCap] = useState<number>(16);
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(plusDaysIso(28));
  const [regClose, setRegClose] = useState(plusDaysIso(14));
  const [venue, setVenue] = useState('');
  const [grounds, setGrounds] = useState<ResolvedGroundRow[]>([]);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const availableSports = retriedSports ?? sports;

  const handleRetrySports = useCallback(async () => {
    setRetryingSports(true);
    try {
      const rows = await loadSports(true);
      setRetriedSports(rows);
    } catch {
      // keep existing error UI
    } finally {
      setRetryingSports(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    void selectGroundsWithPricing<ResolvedGroundRow>({
      orderByVerifiedAsc: false,
      limit: 20,
    })
      .then((rows) => {
        if (active) setGrounds(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const selectedGround = useMemo(() => {
    const clean = venue.trim().toLowerCase();
    if (!clean) return null;
    return grounds.find((g) => g.name.trim().toLowerCase() === clean) ?? null;
  }, [grounds, venue]);

  const headerLine = useMemo(() => {
    const parts = [
      `Format: ${type}`,
      `Max teams: ${teamCap}`,
      venue.trim() ? `Venue: ${venue.trim()}` : '',
    ].filter(Boolean);
    return parts.join(' · ');
  }, [type, teamCap, venue]);

  const composedDescription = useMemo(() => {
    const desc = description.trim();
    if (!headerLine) return desc || null;
    return desc ? `${headerLine} — ${desc}` : headerLine;
  }, [headerLine, description]);

  const start = parseIso(startDate);
  const end = parseIso(endDate);
  const reg = regClose ? parseIso(regClose) : null;
  const descTooLong = (composedDescription?.length ?? 0) > 280;

  const blockers = [
    name.trim().length < 3 ? tx('Give the tournament a name (at least 3 characters).', 'प्रतियोगितालाई नाम दिनुहोस् (कम्तीमा ३ अक्षर)।') : '',
    name.trim().length > 60 ? tx('Keep the name under 60 characters.', 'नाम ६० अक्षरभन्दा कम राख्नुहोस्।') : '',
    !sportId ? tx('Choose a sport.', 'खेल छान्नुहोस्।') : '',
    !start ? tx('Start date must be YYYY-MM-DD.', 'सुरु मिति YYYY-MM-DD हुनुपर्छ।') : '',
    !end ? tx('End date must be YYYY-MM-DD.', 'समापन मिति YYYY-MM-DD हुनुपर्छ।') : '',
    start && end && end.getTime() < start.getTime() ? tx('End date cannot be before the start date.', 'समापन मिति सुरु मितिभन्दा अघि हुन सक्दैन।') : '',
    start && end && end.getTime() > start.getTime() + 366 * 24 * 60 * 60 * 1000 ? tx('Tournaments can run at most a year.', 'प्रतियोगिता बढीमा एक वर्षसम्म चल्न सक्छ।') : '',
    reg && end && reg.getTime() > end.getTime() ? tx('Registration cannot close after the tournament ends.', 'दर्ता प्रतियोगिता सकिएपछि बन्द हुन सक्दैन।') : '',
    descTooLong ? tx(`Description is too long (${composedDescription?.length}/280).`, `विवरण धेरै लामो छ (${composedDescription?.length}/280)।`) : '',
  ].filter(Boolean);

  const handleSubmit = async () => {
    if (blockers.length || submitting) {
      const msg = blockers[0] ?? tx('Please review tournament details.', 'कृपया प्रतियोगिता विवरण पुनः हेर्नुहोस्।');
      setSubmitError(msg);
      toast.warn(msg, tx('Incomplete Details', 'अपूर्ण विवरण'));
      return;
    }
    if (!isSupabaseConfigured || !sportId || !start || !end) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('create_tournament', {
        p_name: name.trim(),
        p_sport_id: sportId,
        p_description: composedDescription,
        p_starts_on: startDate,
        p_ends_on: endDate,
        p_registration_closes_at: reg ? new Date(`${regClose}T23:59:59`).toISOString() : null,
        p_format: type.toLowerCase(),
        p_max_teams: teamCap,
        p_ground_id: selectedGround?.id ?? null,
      });
      if (error) throw error;
      invalidateLeagues();
      if (!data) throw new Error(tx('The tournament could not be created. Please try again.', 'प्रतियोगिता बनाउन सकिएन। फेरि प्रयास गर्नुहोस्।'));
      toast.success(tx(`Tournament "${name.trim()}" created! Invite participating teams now.`, `प्रतियोगिता "${name.trim()}" बन्यो! सहभागी टोलीहरूलाई निमन्त्रणा गर्नुहोस्।`), tx('Tournament Created', 'प्रतियोगिता बन्यो'));
      navigation.navigate('TournamentDetails', { id: String(data) });
    } catch (cause) {
      const errMsg = friendlyError(cause);
      setSubmitError(errMsg);
      toast.error(errMsg, tx('Could not create tournament', 'प्रतियोगिता बनाउन सकिएन'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <View>
          <Text style={styles.eyebrow}>{tx('Create', 'बनाउनुहोस्')}</Text>
          <Text style={styles.headerTitle}>{tx('New tournament', 'नयाँ प्रतियोगिता')}</Text>
        </View>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.intro}>{tx('Set up a tournament, then teams register and you manage fixtures from its dashboard.', 'प्रतियोगिता सेटअप गर्नुहोस्, त्यसपछि टोलीहरू दर्ता हुन्छन् र तपाईं ड्यासबोर्डबाट खेल तालिका व्यवस्थापन गर्नुहुन्छ।')}</Text>

          <Text style={styles.label}>{tx('Tournament name', 'प्रतियोगिताको नाम')} <Text style={styles.required}>*</Text></Text>
          <TextInput
            style={styles.input}
            placeholder={tx('e.g. Kathmandu Winter Cup', 'जस्तै: काठमाडौँ हिउँदे कप')}
            placeholderTextColor={colors.textPlaceholder}
            value={name}
            onChangeText={setName}
            maxLength={60}
          />

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }} contentContainerStyle={styles.selectRow}>
            {sportsLoading && availableSports.length === 0 ? (
              <View style={{ flex: 1, minWidth: 200, justifyContent: 'center' }}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : availableSports.length === 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={styles.error}>{sportsHookError || tx('Could not load sports.', 'खेलहरू लोड गर्न सकिएन।')}</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.chip, { paddingVertical: 6, paddingHorizontal: 12 }]}
                  disabled={retryingSports}
                  onPress={() => void handleRetrySports()}
                >
                  <Text style={styles.chipText}>{retryingSports ? tx('Retrying…', 'पुनः प्रयास गर्दै…') : tx('Retry', 'फेरि प्रयास')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <Select
                  label={tx('Sport *', 'खेल *')}
                  value={sportId ? String(sportId) : null}
                  options={availableSports.map((s) => ({ value: String(s.id), label: s.name }))}
                  onChange={(val) => setSportId(Number(val))}
                  placeholder={tx('Choose sport', 'खेल छान्नुहोस्')}
                  searchable={availableSports.length > 6}
                  style={styles.selectCell}
                />
                <Select
                  label={tx('Format', 'ढाँचा')}
                  value={type}
                  options={TYPES.map((t) => ({ value: t, label: tx(t, t === 'Knockout' ? 'नकआउट' : t === 'League' ? 'लिग' : 'कप') }))}
                  onChange={(val) => setType(val as (typeof TYPES)[number])}
                  style={styles.selectCell}
                />
                <Select
                  label={tx('Teams', 'टोलीहरू')}
                  value={String(teamCap)}
                  options={TEAM_CAPS.map((cap) => ({ value: String(cap), label: `${cap} ${tx('teams', 'टोलीहरू')}` }))}
                  onChange={(val) => setTeamCap(Number(val) as (typeof TEAM_CAPS)[number])}
                  style={styles.selectCell}
                />
              </>
            )}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{tx('Start date', 'सुरु मिति')} <Text style={styles.required}>*</Text></Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textPlaceholder}
                value={startDate}
                onChangeText={setStartDate}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{tx('End date', 'समापन मिति')} <Text style={styles.required}>*</Text></Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textPlaceholder}
                value={endDate}
                onChangeText={setEndDate}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
              />
            </View>
          </View>

          <Text style={styles.label}>{tx('Registration closes', 'दर्ता अन्तिम मिति')}</Text>
          <TextInput
            style={styles.input}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.textPlaceholder}
            value={regClose}
            onChangeText={setRegClose}
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
          <Text style={styles.hint}>{tx('Leave blank by clearing the field if you have no deadline.', 'कुनै अन्तिम मिति नभएको खण्डमा यो खाली छोड्नुहोस्।')}</Text>

          <Text style={styles.label}>{tx('Venue (optional)', 'स्थल (ऐच्छिक)')}</Text>
          <TextInput
            style={styles.input}
            placeholder={tx('e.g. Dasharath Stadium', 'जस्तै: दशरथ रङ्गशाला')}
            placeholderTextColor={colors.textPlaceholder}
            value={venue}
            onChangeText={setVenue}
            maxLength={60}
          />
          {grounds.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {grounds.map((g) => {
                  const selected = venue.trim().toLowerCase() === g.name.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={g.id}
                      accessibilityRole="button"
                      style={[styles.chip, selected && styles.activeChip, { paddingVertical: 6, paddingHorizontal: 10 }]}
                      onPress={() => setVenue(selected ? '' : g.name)}
                    >
                      <Text style={[styles.chipText, selected && styles.activeChipText, { fontSize: 11 }]}>
                        {g.name} · {formatGroundPriceShort(g)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          ) : null}
          {selectedGround ? (
            <GroundLocationActions
              compact
              hideTitle
              groundId={selectedGround.id}
              groundName={selectedGround.name}
              areaLabel={selectedGround.area_label}
              lat={selectedGround.lat}
              lng={selectedGround.lng}
              verified={selectedGround.verified}
              pricing={selectedGround}
              userLocation={userLocation}
            />
          ) : null}

          <Text style={styles.label}>{tx('Description', 'विवरण')}</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            multiline
            numberOfLines={3}
            maxLength={280}
            placeholder={tx('Prize, eligibility, match rules', 'पुरस्कार, योग्यता, खेल नियमहरू')}
            placeholderTextColor={colors.textPlaceholder}
            value={description}
            onChangeText={setDescription}
          />
          <Text style={styles.hint}>
            {`${(composedDescription?.length ?? 0)}/280 ${tx('— format, teams and venue are included automatically.', '— ढाँचा, टोलीहरू र स्थल स्वचालित रूपमा समावेश हुन्छन्।')}`}
          </Text>
        </View>

        {start && end && !blockers.length ? (
          <View style={styles.preview}>
            <Ionicons name="trophy-outline" size={16} color={colors.accent} />
            <Text style={styles.previewText}>
              {`${name.trim() || tx('Your tournament', 'तपाईंको प्रतियोगिता')} · ${start.toLocaleDateString([], { day: 'numeric', month: 'short' })} → ${end.toLocaleDateString([], { day: 'numeric', month: 'short' })} · ${tx(type, type === 'Knockout' ? 'नकआउट' : type === 'League' ? 'लिग' : 'कप')} · ${tx('up to', 'कूल')} ${teamCap} ${tx('teams', 'टोलीहरू')}`}
            </Text>
          </View>
        ) : null}

        {submitError ? <Text style={styles.error}>{submitError}</Text> : null}

        <View style={styles.actions}>
          <TouchableOpacity accessibilityRole="button" style={styles.cancelBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.cancelText}>{tx('Cancel', 'रद्द गर्नुहोस्')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.submitBtn, (submitting || blockers.length > 0) && styles.disabled]}
            disabled={submitting || blockers.length > 0}
            onPress={() => void handleSubmit()}
          >
            {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.submitText}>{tx('Create tournament', 'प्रतियोगिता बनाउनुहोस्')}</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
