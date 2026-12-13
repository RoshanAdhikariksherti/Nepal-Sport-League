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
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { loadSports, useSports, type Sport } from '@/lib/sports';
import { formatGroundPriceShort, selectGroundsWithPricing } from '@/lib/ground-pricing';
import { GroundLocationActions, type ResolvedGroundRow } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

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
    name.trim().length < 3 ? 'Give the tournament a name (at least 3 characters).' : '',
    name.trim().length > 60 ? 'Keep the name under 60 characters.' : '',
    !sportId ? 'Choose a sport.' : '',
    !start ? 'Start date must be YYYY-MM-DD.' : '',
    !end ? 'End date must be YYYY-MM-DD.' : '',
    start && end && end.getTime() < start.getTime() ? 'End date cannot be before the start date.' : '',
    start && end && end.getTime() > start.getTime() + 366 * 24 * 60 * 60 * 1000 ? 'Tournaments can run at most a year.' : '',
    reg && end && reg.getTime() > end.getTime() ? 'Registration cannot close after the tournament ends.' : '',
    descTooLong ? `Description is too long (${composedDescription?.length}/280).` : '',
  ].filter(Boolean);

  const handleSubmit = async () => {
    if (blockers.length || submitting) {
      const msg = blockers[0] ?? 'Please review tournament details.';
      setSubmitError(msg);
      toast.warn(msg, 'Incomplete Details');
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
      });
      if (error) throw error;
      if (!data) throw new Error('The tournament could not be created. Please try again.');
      toast.success(`Tournament "${name.trim()}" created! Invite participating teams now.`, 'Tournament Created');
      navigation.navigate('TournamentDetails', { id: String(data) });
    } catch (cause) {
      const errMsg = friendlyError(cause);
      setSubmitError(errMsg);
      toast.error(errMsg, 'Could not create tournament');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <View>
          <Text style={styles.eyebrow}>Create</Text>
          <Text style={styles.headerTitle}>New tournament</Text>
        </View>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.intro}>Set up a tournament, then teams register and you manage fixtures from its dashboard.</Text>

          <Text style={styles.label}>Tournament name <Text style={styles.required}>*</Text></Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Kathmandu Winter Cup"
            placeholderTextColor={colors.textPlaceholder}
            value={name}
            onChangeText={setName}
            maxLength={60}
          />

          <Text style={styles.label}>Sport <Text style={styles.required}>*</Text></Text>
          {sportsLoading && availableSports.length === 0 ? (
            <ActivityIndicator color={colors.accent} style={{ alignSelf: 'flex-start', marginVertical: 8 }} />
          ) : availableSports.length === 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 }}>
              <Text style={styles.error}>{sportsHookError || 'Could not load sports.'}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.chip, { paddingVertical: 6, paddingHorizontal: 12 }]}
                disabled={retryingSports}
                onPress={() => void handleRetrySports()}
              >
                <Text style={styles.chipText}>{retryingSports ? 'Retrying…' : 'Retry'}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.rowGrid}>
              {availableSports.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  accessibilityRole="button"
                  style={[styles.chip, sportId === item.id && styles.activeChip]}
                  onPress={() => setSportId(item.id)}
                >
                  <Text style={[styles.chipText, sportId === item.id && styles.activeChipText]}>{item.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <Text style={styles.label}>Format</Text>
          <View style={styles.rowGrid}>
            {TYPES.map((item) => (
              <TouchableOpacity
                key={item}
                accessibilityRole="button"
                style={[styles.chip, type === item && styles.activeChip]}
                onPress={() => setType(item)}
              >
                <Text style={[styles.chipText, type === item && styles.activeChipText]}>{item}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Teams</Text>
          <View style={styles.rowGrid}>
            {TEAM_CAPS.map((cap) => (
              <TouchableOpacity
                key={cap}
                accessibilityRole="button"
                style={[styles.chip, teamCap === cap && styles.activeChip]}
                onPress={() => setTeamCap(cap)}
              >
                <Text style={[styles.chipText, teamCap === cap && styles.activeChipText]}>{cap} teams</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Start date <Text style={styles.required}>*</Text></Text>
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
              <Text style={styles.label}>End date <Text style={styles.required}>*</Text></Text>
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

          <Text style={styles.label}>Registration closes</Text>
          <TextInput
            style={styles.input}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.textPlaceholder}
            value={regClose}
            onChangeText={setRegClose}
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
          <Text style={styles.hint}>Leave blank by clearing the field if you have no deadline.</Text>

          <Text style={styles.label}>Venue (optional)</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Dasharath Stadium"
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

          <Text style={styles.label}>Description</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            multiline
            numberOfLines={3}
            maxLength={280}
            placeholder="Prize, eligibility, match rules"
            placeholderTextColor={colors.textPlaceholder}
            value={description}
            onChangeText={setDescription}
          />
          <Text style={styles.hint}>
            {`${(composedDescription?.length ?? 0)}/280 — format, teams and venue are included automatically.`}
          </Text>
        </View>

        {start && end && !blockers.length ? (
          <View style={styles.preview}>
            <Ionicons name="trophy-outline" size={16} color={colors.accent} />
            <Text style={styles.previewText}>
              {`${name.trim() || 'Your tournament'} · ${start.toLocaleDateString([], { day: 'numeric', month: 'short' })} → ${end.toLocaleDateString([], { day: 'numeric', month: 'short' })} · ${type} · up to ${teamCap} teams`}
            </Text>
          </View>
        ) : null}

        {submitError ? <Text style={styles.error}>{submitError}</Text> : null}

        <View style={styles.actions}>
          <TouchableOpacity accessibilityRole="button" style={styles.cancelBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.submitBtn, (submitting || blockers.length > 0) && styles.disabled]}
            disabled={submitting || blockers.length > 0}
            onPress={() => void handleSubmit()}
          >
            {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.submitText}>Create tournament</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
