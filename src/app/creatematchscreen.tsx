import { friendlyError } from '@/lib/errors';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast, Select } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { addGround } from '@/lib/realtime-service';
import { useSports } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { Skeleton, SkeletonBlock } from '@/components/shimmer';
import {
  formatGroundPriceBadge,
  selectGroundsWithPricing,
} from '@/lib/ground-pricing';
import {
  formatCoordinates,
  getCurrentPositionOnce,
  parseCoordinateString,
  useLiveUserLocation,
} from '@/lib/ground-location';
import { GroundLocationActions, invalidateGroundsCache } from '@/components/ground/GroundLocationActions';

type TeamOption = { id: string; name: string; sportId: number };
type GroundOption = {
  id: string;
  name: string;
  area_label: string | null;
  lat: number | null;
  lng: number | null;
  verified: boolean;
  is_paid?: boolean | null;
  ownership_type?: string | null;
  hourly_rate_npr?: number | null;
};

const FORMATS = [
  { label: '5-a-side', players: 5 },
  { label: '7-a-side', players: 7 },
  { label: '11-a-side', players: 11 },
] as const;

const LEVELS = ['beginner', 'intermediate', 'pro'] as const;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MIN_LEAD_MS = 60 * 60 * 1000;

function parseStartsAt(date: string, time: string): Date | null {
  if (!DATE_PATTERN.test(date) || !TIME_PATTERN.test(time)) return null;
  const parsed = new Date(`${date}T${time}:00`);
  const [year, month, day] = date.split('-').map(Number);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
    ? parsed
    : null;
}

function formatIsoDateOffset(daysOffset: number): string {
  const target = new Date();
  target.setDate(target.getDate() + daysOffset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`;
}

function todayIso(): string {
  return formatIsoDateOffset(0);
}

export default function CreateMatchScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    eyebrow: { color: colors.accent, fontSize: 10.5, fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', marginBottom: 4 },
    content: { padding: 16, paddingBottom: 40 },
    card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16 },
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
    optionItem: { backgroundColor: colors.surfaceAlt ?? colors.surfaceMuted, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 },
    activeOption: { borderColor: colors.accent, backgroundColor: colors.surface },
    optionName: { color: colors.text, fontSize: 13, flex: 1 },
    activeOptionText: { color: colors.accent, fontWeight: '700' },
    emptyCard: { backgroundColor: colors.surfaceAlt ?? colors.surface, borderRadius: 10, padding: 12, gap: 8 },
    emptyText: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
    linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
    linkText: { color: colors.accent, fontSize: 12, fontWeight: 'bold' },
    venuePreview: { backgroundColor: colors.surfaceAlt ?? colors.surfaceMuted, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 10, marginTop: 8, gap: 8 },
    venueActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    venueBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    venueBtnText: { fontSize: 11, fontWeight: '600', color: colors.text },
    presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
    presetChip: { backgroundColor: colors.surfaceAlt ?? colors.surfaceMuted, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
    presetText: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
    review: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 12, marginTop: 16 },
    reviewText: { color: colors.textSecondary, fontSize: 12, flex: 1, lineHeight: 17 },
    actions: { flexDirection: 'row', gap: 10, marginTop: 22 },
    submitBtn: { flex: 1, backgroundColor: colors.accent, borderRadius: 8, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
    submitText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 15 },
    cancelBtn: { paddingHorizontal: 18, paddingVertical: 14, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
    cancelText: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
    disabled: { opacity: 0.65 },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { sports } = useSports();
  const { location: userLocation } = useLiveUserLocation(true);
  const params = useLocalSearchParams();
  const paramGroundId = params.groundId ? String(params.groundId) : '';
  const paramGroundName = params.groundName ? String(params.groundName) : '';
  const paramTeamId = params.teamId ? String(params.teamId) : '';
  const paramDate = typeof params.date === 'string' ? params.date : '';
  const paramTime = typeof params.time === 'string' ? params.time : '';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [grounds, setGrounds] = useState<GroundOption[]>([]);

  const [teamId, setTeamId] = useState('');
  const [opponent, setOpponent] = useState('');
  const [sportId, setSportId] = useState<number | null>(null);
  const [format, setFormat] = useState<(typeof FORMATS)[number]['label']>('7-a-side');
  const [groundId, setGroundId] = useState('');
  const [customVenue, setCustomVenue] = useState('');
  const [customCoords, setCustomCoords] = useState('');
  const [customIsPaid, setCustomIsPaid] = useState(false);
  const [customHourlyRate, setCustomHourlyRate] = useState('');
  const [saveCustomGround, setSaveCustomGround] = useState(true);
  const [locatingCustom, setLocatingCustom] = useState(false);
  const [useCustomVenue, setUseCustomVenue] = useState(false);
  const [date, setDate] = useState(() => parseStartsAt(paramDate, '00:00') ? paramDate : todayIso());
  const [time, setTime] = useState(() => TIME_PATTERN.test(paramTime) ? paramTime : '17:00');
  const [spots, setSpots] = useState('6');
  const [fee, setFee] = useState('300');
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('intermediate');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const selectedGround = grounds.find((g) => g.id === groundId) ?? null;

  const selectedSport = sports.find((item) => item.id === sportId) ?? null;
  const matchingTeams = teams.filter((team) => team.sportId === selectedSport?.id);

  const loadTeams = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('team_members')
      .select('team_id, role, teams!inner(name, sport_id, status)')
      .eq('user_id', userId)
      .eq('teams.status', 'active')
      .in('role', ['admin', 'captain', 'vice_captain']);
    if (error) throw error;
    const rows = (data ?? []) as unknown as {
      team_id: string;
      role: string;
      teams: { name: string; sport_id: number } | { name: string; sport_id: number }[];
    }[];
    return rows.map((row) => {
      const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
      return { id: row.team_id, name: team.name, sportId: team.sport_id };
    });
  }, []);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    if (!isSupabaseConfigured) {
      setLoadError('Match publishing is temporarily unavailable. Please try again later.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setLoadError('Your session has expired. Please sign in again.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const [teamRows, groundRows] = await Promise.all([
        loadTeams(auth.user.id),
        selectGroundsWithPricing<GroundOption>({ limit: 60, orderByVerifiedAsc: false }),
      ]);
      setLoadError('');
      setTeams(teamRows);
      setGrounds(groundRows);
      if (paramGroundId) {
        if (groundRows.some((row) => row.id === paramGroundId)) {
          setGroundId(paramGroundId);
          setUseCustomVenue(false);
        } else if (paramGroundName) {
          setUseCustomVenue(true);
          setCustomVenue(paramGroundName);
        }
      }
      const preferred = paramTeamId ? teamRows.find((t) => t.id === paramTeamId) : teamRows[0];
      const chosen = preferred ?? teamRows[0];
      if (chosen) {
        setTeamId((prev) => prev || chosen.id);
        setSportId((prev) => prev ?? chosen.sportId);
      }
    } catch (cause) {
      setLoadError(friendlyError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadTeams, paramGroundId, paramGroundName, paramTeamId]);

  useFocusEffect(
    useCallback(() => {
      void loadData(false);
    }, [loadData])
  );

  const startsAt = useMemo(() => parseStartsAt(date, time), [date, time]);

  const blockers = [
    !teamId ? 'Pick the team you are publishing for.' : '',
    !startsAt ? 'Enter the date as YYYY-MM-DD and time as HH:MM.' : '',
    !useCustomVenue && !groundId ? 'Choose a venue, or add a custom one.' : '',
    useCustomVenue && customVenue.trim().length < 2 ? 'Give your custom venue a name.' : '',
    !selectedSport ? 'Choose a sport.' : '',
  ].filter(Boolean);

  const handleSubmit = async () => {
    if (blockers.length || submitting) {
      const msg = blockers[0] ?? 'Please complete the match details.';
      setSubmitError(msg);
      toast.warn(msg, 'Incomplete Details');
      return;
    }
    if (!isSupabaseConfigured || !startsAt || !selectedSport) return;
    if (startsAt.getTime() < Date.now() + MIN_LEAD_MS) {
      setSubmitError('Kick-off must be at least an hour from now.');
      toast.warn('Kick-off must be at least an hour from now.', 'Invalid Time');
      return;
    }
    setSubmitError('');
    setSubmitting(true);
    try {
      const formatRow = FORMATS.find((item) => item.label === format);
      const composedNotes = [
        opponent.trim() ? `Looking for: ${opponent.trim()}` : '',
        Number(fee) > 0 ? `Entry fee: NPR ${Number(fee)} per player` : '',
        notes.trim(),
      ].filter(Boolean).join(' · ');

      const parsedCoords = customCoords.trim() ? parseCoordinateString(customCoords.trim()) : null;
      let resolvedGroundId: string | null = useCustomVenue ? null : groundId;
      let venueLat: number | null = null;
      let venueLng: number | null = null;
      if (useCustomVenue) {
        if (parsedCoords) {
          venueLat = parsedCoords.latitude;
          venueLng = parsedCoords.longitude;
        } else {
          const { data: homeRows } = await supabase.rpc('get_my_home');
          const home = (homeRows ?? [])[0];
          venueLat = home ? Number(home.lat) : 27.71;
          venueLng = home ? Number(home.lng) : 85.32;
        }
        if (saveCustomGround && venueLat != null && venueLng != null) {
          try {
            const parsedRate = customHourlyRate.trim() ? Number(customHourlyRate.trim()) : null;
            resolvedGroundId = await addGround({
              name: customVenue.trim(),
              lat: venueLat,
              lng: venueLng,
              isPaid: customIsPaid,
              ownershipType: customIsPaid ? 'private' : 'public',
              hourlyRateNpr: customIsPaid && parsedRate && Number.isFinite(parsedRate) ? parsedRate : null,
            });
          } catch {
            // Fall back to ad-hoc challenge ground name if user lacks quota/verification
          }
        }
      }

      const { data, error } = await supabase.rpc('create_challenge', {
        p_team_id: teamId,
        p_ground_id: resolvedGroundId,
        p_ground_name: resolvedGroundId ? null : customVenue.trim(),
        p_lat: resolvedGroundId ? null : venueLat,
        p_lng: resolvedGroundId ? null : venueLng,
        p_starts_at: startsAt.toISOString(),
        p_players_per_side: formatRow?.players ?? 7,
        p_skill: level,
        p_notes: composedNotes ? composedNotes.slice(0, 200) : null,
      });
      if (error) throw error;
      if (!data) throw new Error('The match could not be published. Please try again.');
      toast.success('Match published successfully! Opponents can now discover and challenge your team.', 'Match Published');
      navigation.navigate('ChallengeDetail', { id: String(data) });
    } catch (cause) {
      const errMsg = friendlyError(cause);
      setSubmitError(errMsg);
      toast.error(errMsg, 'Could not publish match');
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
          <Text style={styles.headerTitle}>Publish a match</Text>
        </View>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, formColumn]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { invalidateGroundsCache(); void loadData(true); }} tintColor={colors.accent} />}
      >
        <Text style={[styles.hint, { marginBottom: 12, marginTop: 0 }]}>
          Create an open fixture and let players around you join.
        </Text>

        <View style={styles.card}>
          {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
          {loading ? <Skeleton style={{ marginVertical: 18 }}><SkeletonBlock width="100%" height={48} /></Skeleton> : null}

          {!loading && !teams.length ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Only a team captain or vice-captain can publish a match. Create your team first.</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.linkBtn} onPress={() => navigation.navigate('CreateTeam')}>
                <Text style={styles.linkText}>Create a team</Text>
                <Ionicons name="arrow-forward" size={15} color={colors.accent} />
              </TouchableOpacity>
            </View>
          ) : null}

          {teams.length ? (
            <>
              <Select
                label="Home team"
                value={teamId || null}
                options={matchingTeams.map(t => ({
                  value: t.id,
                  label: t.name,
                  icon: 'shield-checkmark-outline',
                }))}
                onChange={setTeamId}
                placeholder="Select your team"
                error={!teamId ? 'Pick your team' : undefined}
              />
              {!matchingTeams.length && sportId ? (
                <Text style={styles.hint}>No team of yours plays this sport yet — switch the sport below.</Text>
              ) : null}

              <Text style={styles.label}>Opponent (optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Leave blank to invite an opponent"
                placeholderTextColor={colors.textPlaceholder}
                value={opponent}
                onChangeText={setOpponent}
                maxLength={40}
              />

              <Text style={styles.label}>Sport <Text style={styles.required}>*</Text></Text>
              <View style={styles.rowGrid}>
                {sports.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    accessibilityRole="button"
                    style={[styles.chip, sportId === item.id && styles.activeChip]}
                    onPress={() => {
                      setSportId(item.id);
                      const firstTeam = teams.find((team) => team.sportId === item.id);
                      if (firstTeam) setTeamId(firstTeam.id);
                    }}
                  >
                    <Text style={[styles.chipText, sportId === item.id && styles.activeChipText]}>{item.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Format <Text style={styles.required}>*</Text></Text>
              <View style={styles.rowGrid}>
                {FORMATS.map((item) => (
                  <TouchableOpacity
                    key={item.label}
                    accessibilityRole="button"
                    style={[styles.chip, format === item.label && styles.activeChip]}
                    onPress={() => setFormat(item.label)}
                  >
                    <Text style={[styles.chipText, format === item.label && styles.activeChipText]}>{item.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Level</Text>
              <View style={styles.rowGrid}>
                {LEVELS.map((item) => (
                  <TouchableOpacity
                    key={item}
                    accessibilityRole="button"
                    style={[styles.chip, level === item && styles.activeChip]}
                    onPress={() => setLevel(item)}
                  >
                    <Text style={[styles.chipText, level === item && styles.activeChipText]}>
                      {item[0].toUpperCase() + item.slice(1)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Select
                label="Venue"
                value={useCustomVenue ? 'custom' : (groundId || null)}
                options={[
                  ...grounds.map(g => ({
                    value: g.id,
                    label: g.name,
                    sublabel: [g.area_label, formatGroundPriceBadge(g)].filter(Boolean).join(' · '),
                    icon: 'location-outline',
                  })),
                  { value: 'custom', label: 'Other venue (add GPS & pricing)…', icon: 'add-circle-outline' },
                ]}
                onChange={(value) => {
                  if (value === 'custom') {
                    setUseCustomVenue(true);
                    setGroundId('');
                  } else {
                    setGroundId(value);
                    setUseCustomVenue(false);
                  }
                }}
                placeholder="Select venue"
                searchable
                error={!useCustomVenue && !groundId ? 'Choose a venue' : undefined}
              />
              {!useCustomVenue && selectedGround ? (
                <View style={styles.venuePreview}>
                  <GroundLocationActions
                    groundId={selectedGround.id}
                    groundName={selectedGround.name}
                    areaLabel={selectedGround.area_label}
                    lat={selectedGround.lat}
                    lng={selectedGround.lng}
                    verified={selectedGround.verified}
                    pricing={selectedGround}
                    userLocation={userLocation}
                    compact
                  />
                </View>
              ) : null}
              {useCustomVenue ? (
                <View style={styles.venuePreview}>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Satdobato Football Ground"
                    placeholderTextColor={colors.textPlaceholder}
                    value={customVenue}
                    onChangeText={setCustomVenue}
                    maxLength={60}
                  />
                  <View style={styles.rowGrid}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      style={[styles.chip, !customIsPaid && styles.activeChip]}
                      onPress={() => setCustomIsPaid(false)}
                    >
                      <Text style={[styles.chipText, !customIsPaid && styles.activeChipText]}>Free (Public)</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      style={[styles.chip, customIsPaid && styles.activeChip]}
                      onPress={() => setCustomIsPaid(true)}
                    >
                      <Text style={[styles.chipText, customIsPaid && styles.activeChipText]}>Paid (Private)</Text>
                    </TouchableOpacity>
                  </View>
                  {customIsPaid ? (
                    <TextInput
                      style={styles.input}
                      placeholder="Hourly rate in NPR (optional, e.g. 1500)"
                      placeholderTextColor={colors.textPlaceholder}
                      keyboardType="number-pad"
                      value={customHourlyRate}
                      onChangeText={setCustomHourlyRate}
                      maxLength={6}
                    />
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="GPS coords: 27.67400, 85.33100"
                      placeholderTextColor={colors.textPlaceholder}
                      value={customCoords}
                      onChangeText={setCustomCoords}
                      keyboardType="numbers-and-punctuation"
                    />
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Capture my GPS coordinates"
                      style={styles.venueBtn}
                      disabled={locatingCustom}
                      onPress={() => {
                        setLocatingCustom(true);
                        void getCurrentPositionOnce().then((res) => {
                          setLocatingCustom(false);
                          if (res.ok) {
                            setCustomCoords(formatCoordinates(res.location.latitude, res.location.longitude, 5));
                            toast.success('GPS location captured!');
                          } else {
                            toast.error(res.message);
                          }
                        });
                      }}
                    >
                      <Ionicons name="locate-outline" size={14} color={colors.primary} />
                      <Text style={[styles.venueBtnText, { color: colors.primary }]}>
                        {locatingCustom ? '...' : 'Use GPS'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  {customVenue.trim().length >= 2 && parseCoordinateString(customCoords.trim()) ? (
                    <GroundLocationActions
                      groundName={customVenue.trim()}
                      lat={parseCoordinateString(customCoords.trim())?.latitude}
                      lng={parseCoordinateString(customCoords.trim())?.longitude}
                      pricing={{
                        is_paid: customIsPaid,
                        ownership_type: customIsPaid ? 'private' : 'public',
                        hourly_rate_npr: customIsPaid && customHourlyRate ? Number(customHourlyRate) || null : null,
                      }}
                      userLocation={userLocation}
                      compact
                      hideTitle
                    />
                  ) : null}
                  <TouchableOpacity
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: saveCustomGround }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                    onPress={() => setSaveCustomGround((v) => !v)}
                  >
                    <Ionicons
                      name={saveCustomGround ? 'checkbox' : 'square-outline'}
                      size={16}
                      color={colors.accent}
                    />
                    <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                      Save ground to live map for players to track & share
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Date <Text style={styles.required}>*</Text></Text>
                  <TextInput
                    style={styles.input}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textPlaceholder}
                    value={date}
                    onChangeText={setDate}
                    keyboardType="numbers-and-punctuation"
                    maxLength={10}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Start time <Text style={styles.required}>*</Text></Text>
                  <TextInput
                    style={styles.input}
                    placeholder="HH:MM"
                    placeholderTextColor={colors.textPlaceholder}
                    value={time}
                    onChangeText={setTime}
                    keyboardType="numbers-and-punctuation"
                    maxLength={5}
                  />
                </View>
              </View>
              <View style={styles.presetRow}>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => { setDate(formatIsoDateOffset(1)); setTime('17:00'); }}
                >
                  <Text style={styles.presetText}>Tomorrow 17:00</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => { setDate(formatIsoDateOffset(2)); setTime('07:00'); }}
                >
                  <Text style={styles.presetText}>+2d Morning 07:00</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => { setDate(formatIsoDateOffset(3)); setTime('16:30'); }}
                >
                  <Text style={styles.presetText}>+3d 16:30</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.hint}>24-hour clock, e.g. 17:00. Kick-off must be at least an hour away.</Text>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Players needed</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="6"
                    placeholderTextColor={colors.textPlaceholder}
                    value={spots}
                    onChangeText={setSpots}
                    keyboardType="number-pad"
                    maxLength={2}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Entry fee per player (NPR)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="300"
                    placeholderTextColor={colors.textPlaceholder}
                    value={fee}
                    onChangeText={setFee}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                </View>
              </View>

              <Text style={styles.label}>Notes</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                numberOfLines={3}
                maxLength={200}
                placeholder="Kit, rules, parking, kit list"
                placeholderTextColor={colors.textPlaceholder}
                value={notes}
                onChangeText={setNotes}
              />
              <Text style={styles.hint}>{`${notes.length}/200`}</Text>
            </>
          ) : null}
        </View>

        {startsAt && teamId ? (
          <View style={styles.review}>
            <Ionicons name="calendar-outline" size={16} color={colors.accent} />
            <Text style={styles.reviewText}>
              {`${matchingTeams.find((team) => team.id === teamId)?.name ?? 'Match'} · ${startsAt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} at ${startsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${useCustomVenue ? customVenue.trim() : grounds.find((ground) => ground.id === groundId)?.name ?? 'Venue'}`}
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
            {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.submitText}>Publish match</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

