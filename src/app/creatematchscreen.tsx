import { friendlyError } from '@/lib/errors';
import React, { useCallback, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Screen,
  ScreenHeader,
  Select,
  SwitchRow,
  TextArea,
  useToast,
} from '@/components/ui';
import { useLanguage } from '@/lib/i18n';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc, invalidateChallenges } from '@/lib/queries';
import { addGround } from '@/lib/realtime-service';
import { useSports } from '@/lib/sports';
import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';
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
  const { colors, radii, spacing, fontSize, fontWeight } = useTheme();
  const styles = useMemo(() => StyleSheet.create({
    eyebrow: { color: colors.accent, fontSize: fontSize.label, fontWeight: fontWeight.bold, letterSpacing: 0.7, textTransform: 'uppercase', marginBottom: 4 },
    content: { paddingTop: spacing.xs, paddingBottom: spacing.xxl },
    card: { backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, padding: spacing.base },
    sectionLabel: { color: colors.textSecondary, fontSize: fontSize.note, marginTop: spacing.lg, marginBottom: spacing.xs, fontWeight: fontWeight.semibold },
    required: { color: colors.danger },
    hint: { color: colors.textMuted, fontSize: fontSize.caption, marginTop: 5, lineHeight: 16 },
    error: { color: colors.dangerText, fontSize: fontSize.small, marginTop: spacing.sm, lineHeight: 17 },
    rowGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    venuePreview: { backgroundColor: colors.surfaceAlt, borderRadius: radii.md2, borderWidth: 1, borderColor: colors.border, padding: 10, marginTop: spacing.sm, gap: spacing.sm },
    venueRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' },
    presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm },
    review: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surfaceAlt, borderRadius: radii.md2, padding: spacing.md, marginTop: spacing.base },
    reviewText: { color: colors.textSecondary, fontSize: fontSize.small, flex: 1, lineHeight: 17 },
    actions: { flexDirection: 'row', gap: 10, marginTop: spacing.xl },
    errorList: { marginTop: spacing.md, gap: 4 },
    pickerRow: { flexGrow: 0 },
    pickerRowContent: { flexDirection: 'row', gap: 10, paddingRight: 4 },
    pickerItem: { width: control.selectRowWidth },
    dateRow: { flexDirection: 'row', gap: 10 },
    flex1: { flex: 1 },
  }), [colors, radii, spacing, fontSize, fontWeight]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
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
  const [fee, setFee] = useState('300');
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('intermediate');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [attempted, setAttempted] = useState(false);

  const selectedGround = grounds.find((g) => g.id === groundId) ?? null;

  const selectedSport = sports.find((item) => Number(item.id) === Number(sportId)) ?? null;
  const matchingTeams = teams.filter((team) => Number(team.sportId) === Number(selectedSport?.id));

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
      setLoadError(tx('Match publishing is temporarily unavailable. Please try again later.', 'मेल प्रकाशन अस्थायी रूपमा उपलब्ध छैन। कृपया पछि प्रयास गर्नुहोस्।'));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setLoadError(tx('Your session has expired. Please sign in again.', 'तपाईंको सत्रको म्याद सकिएको छ। कृपया फेरि साइन इन गर्नुहोस्।'));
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
    !teamId ? tx('Pick the team you are publishing for.', 'कुन टिमका लागि प्रकाशित गर्दैहुनुहुन्छ छान्नुहोस्।') : '',
    !startsAt ? tx('Enter the date as YYYY-MM-DD and time as HH:MM.', 'मिति YYYY-MM-DD र समय HH:MM मा लेख्नुहोस्।') : '',
    !useCustomVenue && !groundId ? tx('Choose a venue, or add a custom one.', 'स्थान छान्नुहोस्, वा नयाँ थप्नुहोस्।') : '',
    useCustomVenue && customVenue.trim().length < 2 ? tx('Give your custom venue a name.', 'तपाईंको स्थानलाई नाम दिनुहोस्।') : '',
    !selectedSport ? tx('Choose a sport.', 'एउटा खेल छान्नुहोस्।') : '',
  ].filter(Boolean);

  const handleSubmit = async () => {
    setAttempted(true);
    if (blockers.length || submitting) {
      toast.warn(blockers[0] ?? tx('Please complete the match details.', 'कृपया मेलका विवरणहरू पूरा गर्नुहोस्।'), tx('Incomplete Details', 'अपूर्ण विवरण'));
      return;
    }
    if (!isSupabaseConfigured || !startsAt || !selectedSport) return;
    if (startsAt.getTime() < Date.now() + MIN_LEAD_MS) {
      setSubmitError(tx('Kick-off must be at least an hour from now.', 'खेल सुरु गर्न कम्तीमा एक घण्टा अगाडि हुनुपर्छ।'));
      toast.warn(tx('Kick-off must be at least an hour from now.', 'खेल सुरु गर्न कम्तीमा एक घण्टा अगाडि हुनुपर्छ।'), tx('Invalid Time', 'अमान्य समय'));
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
          const { data: homeRows } = await cachedRpc('get_my_home', undefined, 300000);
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
      invalidateChallenges();
      if (!data) throw new Error(tx('The match could not be published. Please try again.', 'मेल प्रकाशन गर्न सकिएन। कृपया फेरि प्रयास गर्नुहोस्।'));
      toast.success(tx('Match published successfully! Opponents can now discover and challenge your team.', 'मेल सफलतापूर्वक प्रकाशित भयो! प्रतिद्वन्द्वीहरूले अब तपाईंको टिम खोजी गरी चुनौती दिन सक्छन्।'), tx('Match Published', 'मेल प्रकाशित भयो'));
      navigation.navigate('ChallengeDetail', { id: String(data) });
    } catch (cause) {
      const errMsg = friendlyError(cause);
      setSubmitError(errMsg);
      toast.error(errMsg, tx('Could not publish match', 'मेल प्रकाशन गर्न सकिएन'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefresh = useCallback(() => {
    invalidateGroundsCache();
    void loadData(true);
  }, [loadData]);

  return (
    <Screen
      header={
        <ScreenHeader
          title={tx('Publish a match', 'मेल प्रकाशित गर्नुहोस्')}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={() => navigation.goBack()}
            />
          }
        />
      }
      scrollViewProps={{
        refreshControl: (
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
        ),
      }}
    >
      <View style={formColumn}>
        <Text style={styles.eyebrow}>{tx('Create', 'सिर्जना')}</Text>
        <Text style={[styles.hint, { marginTop: 0, marginBottom: spacing.md }]}>
          {tx('Create an open fixture and let players around you join.', 'खुला खेल सिर्जना गर्नुहोस् र वरिपरिका खेलाडीहरूलाई सामेल हुन दिनुहोस्।')}
        </Text>

        <View style={styles.card}>
          {loadError ? (
            <ErrorState
              title={tx('Could not load match options', 'मेल विकल्पहरू लोड गर्न सकिएन')}
              message={loadError}
              retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
              onRetry={handleRefresh}
            />
          ) : null}
          {loading ? <Skeleton style={{ marginVertical: 18 }}><SkeletonBlock width="100%" height={48} /></Skeleton> : null}

          {!loading && !teams.length && !loadError ? (
            <EmptyState
              emoji="🛡️"
              title={tx('No team yet', 'अहिलेसम्म कुनै टिम छैन')}
              subtitle={tx('Only a team captain or vice-captain can publish a match. Create your team first.', 'केवल टिम कप्तान वा उप-कप्तानले मात्र मेल प्रकाशित गर्न सक्छन्। पहिले आफ्नो टिम सिर्जना गर्नुहोस्।')}
              actions={
                <Button
                  label={tx('Create a team', 'टिम सिर्जना गर्नुहोस्')}
                  variant="primary"
                  iconRight="arrow-forward"
                  onPress={() => navigation.navigate('CreateTeam')}
                />
              }
            />
          ) : null}

          {teams.length ? (
            <>
              <Text style={styles.sectionLabel}>{tx('Team, sport & format', 'टिम, खेल र ढाँचा')}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={styles.pickerRow}
                contentContainerStyle={styles.pickerRowContent}
              >
                <Select
                  style={styles.pickerItem}
                  label={tx('Home team *', 'गृह टिम *')}
                  value={teamId || null}
                  options={matchingTeams.map((t) => ({
                    value: t.id,
                    label: t.name,
                    icon: 'shield-checkmark-outline',
                  }))}
                  onChange={setTeamId}
                  placeholder={tx('Select team', 'टिम छान्नुहोस्')}
                  error={!teamId ? tx('Required', 'आवश्यक') : undefined}
                />
                <Select
                  style={styles.pickerItem}
                  label={tx('Sport *', 'खेल *')}
                  value={sportId != null ? String(sportId) : null}
                  options={sports.map((item) => ({ value: String(item.id), label: item.name }))}
                  onChange={(value) => {
                    const id = Number(value);
                    setSportId(id);
                    const firstTeam = teams.find((team) => Number(team.sportId) === id);
                    if (firstTeam) setTeamId(firstTeam.id);
                  }}
                  placeholder={tx('Select sport', 'खेल छान्नुहोस्')}
                  error={!selectedSport ? tx('Required', 'आवश्यक') : undefined}
                />
                <Select
                  style={styles.pickerItem}
                  label={tx('Format *', 'ढाँचा *')}
                  value={format}
                  options={FORMATS.map((item) => ({ value: item.label, label: tx(item.label, item.label === '5-a-side' ? '५-ए-साइड' : item.label === '7-a-side' ? '७-ए-साइड' : '११-ए-साइड') }))}
                  onChange={(value) => setFormat(value as (typeof FORMATS)[number]['label'])}
                  placeholder={tx('Select format', 'ढाँचा छान्नुहोस्')}
                />
              </ScrollView>

              <Text style={styles.sectionLabel}>{tx('Level & venue', 'स्तर र स्थान')}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={styles.pickerRow}
                contentContainerStyle={styles.pickerRowContent}
              >
                <Select
                  style={styles.pickerItem}
                  label={tx('Level', 'स्तर')}
                  value={level}
                  options={LEVELS.map((item) => ({ value: item, label: tx(item[0].toUpperCase() + item.slice(1), item === 'beginner' ? 'नवसिखुवा' : item === 'intermediate' ? 'मध्यम' : 'पेशेवर') }))}
                  onChange={(value) => setLevel(value as (typeof LEVELS)[number])}
                  placeholder={tx('Select level', 'स्तर छान्नुहोस्')}
                />
                <Select
                  style={styles.pickerItem}
                  label={tx('Venue *', 'स्थान *')}
                  value={useCustomVenue ? 'custom' : (groundId || null)}
                  options={[
                    ...grounds.map((g) => ({
                      value: g.id,
                      label: g.name,
                      sublabel: [g.area_label, formatGroundPriceBadge(g)].filter(Boolean).join(' · '),
                      icon: 'location-outline',
                    })),
                    { value: 'custom', label: tx('Other venue (GPS & pricing)…', 'अन्य स्थान (जिपिएस र मूल्य)…'), icon: 'add-circle-outline' },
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
                  placeholder={tx('Select venue', 'स्थान छान्नुहोस्')}
                  searchable
                  error={!useCustomVenue && !groundId ? tx('Required', 'आवश्यक') : undefined}
                />
              </ScrollView>
              {!matchingTeams.length && sportId ? (
                <Text style={styles.hint}>{tx('No team of yours plays this sport yet — switch the sport.', 'तपाईंको कुनै टिमले यो खेल अहिलेसम्म खेल्दैन — खेल फेर्नुहोस्।')}</Text>
              ) : null}

              <Input
                label={tx('Opponent (optional)', 'प्रतिद्वन्द्वी (वैकल्पिक)')}
                placeholder={tx('Leave blank to invite an opponent', 'प्रतिद्वन्द्वी निमन्त्रण गर्न खाली छोड्नुहोस्')}
                value={opponent}
                onChangeText={setOpponent}
                maxLength={40}
                returnKeyType="next"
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
                  <Input
                    placeholder={tx('e.g. Satdobato Football Ground', 'जस्तै: सतदोबाटो फुटबल मैदान')}
                    value={customVenue}
                    onChangeText={setCustomVenue}
                    maxLength={60}
                    returnKeyType="next"
                  />
                  <View style={styles.rowGrid}>
                    <Chip
                      label={tx('Free (Public)', 'निःशुल्क (सार्वजनिक)')}
                      selected={!customIsPaid}
                      onPress={() => setCustomIsPaid(false)}
                    />
                    <Chip
                      label={tx('Paid (Private)', 'शुल्क (निजी)')}
                      selected={customIsPaid}
                      onPress={() => setCustomIsPaid(true)}
                    />
                  </View>
                  {customIsPaid ? (
                    <Input
                      placeholder={tx('Hourly rate in NPR (optional, e.g. 1500)', 'प्रति घण्टा दर रुपैयाँमा (वैकल्पिक, जस्तै 1500)')}
                      keyboardType="number-pad"
                      value={customHourlyRate}
                      onChangeText={setCustomHourlyRate}
                      maxLength={6}
                      returnKeyType="next"
                    />
                  ) : null}
                  <View style={styles.venueRow}>
                    <Input
                      style={styles.flex1}
                      placeholder={tx('GPS coords: 27.67400, 85.33100', 'जिपिएस निर्देशांक: 27.67400, 85.33100')}
                      value={customCoords}
                      onChangeText={setCustomCoords}
                      keyboardType="numbers-and-punctuation"
                    />
                    <Button
                      label={tx('Use GPS', 'जिपिएस प्रयोग गर्नुहोस्')}
                      variant="outline"
                      size="md"
                      icon="locate-outline"
                      accessibilityLabel={tx('Capture my GPS coordinates', 'मेरा जिपिएस निर्देशांक लिनुहोस्')}
                      loading={locatingCustom}
                      disabled={locatingCustom}
                      onPress={() => {
                        setLocatingCustom(true);
                        void getCurrentPositionOnce().then((res) => {
                          setLocatingCustom(false);
                          if (res.ok) {
                            setCustomCoords(formatCoordinates(res.location.latitude, res.location.longitude, 5));
                            toast.success(tx('GPS location captured!', 'जिपिएस स्थान लिइयो!'));
                          } else {
                            toast.error(res.message);
                          }
                        });
                      }}
                    />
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
                  <SwitchRow
                    label={tx('Save ground to live map for players to track & share', 'खेलाडीहरूले ट्र्याक र शेयर गर्न मैदान प्रत्यक्ष नक्सामा सुरक्षित गर्नुहोस्')}
                    value={saveCustomGround}
                    onValueChange={setSaveCustomGround}
                  />
                </View>
              ) : null}

              <View style={styles.dateRow}>
                <View style={styles.flex1}>
                  <Input
                    label={tx('Date', 'मिति')}
                    required
                    placeholder="YYYY-MM-DD"
                    value={date}
                    onChangeText={setDate}
                    keyboardType="numbers-and-punctuation"
                    maxLength={10}
                    returnKeyType="next"
                  />
                </View>
                <View style={styles.flex1}>
                  <Input
                    label={tx('Start time', 'सुरु समय')}
                    required
                    placeholder="HH:MM"
                    value={time}
                    onChangeText={setTime}
                    keyboardType="numbers-and-punctuation"
                    maxLength={5}
                    returnKeyType="done"
                  />
                </View>
              </View>
              <View style={styles.presetRow}>
                <Chip
                  label={tx('Tomorrow 17:00', 'भोलि 17:00')}
                  onPress={() => { setDate(formatIsoDateOffset(1)); setTime('17:00'); }}
                />
                <Chip
                  label={tx('+2d Morning 07:00', '+2 दिन बिहान 07:00')}
                  onPress={() => { setDate(formatIsoDateOffset(2)); setTime('07:00'); }}
                />
                <Chip
                  label={tx('+3d 16:30', '+3 दिन 16:30')}
                  onPress={() => { setDate(formatIsoDateOffset(3)); setTime('16:30'); }}
                />
              </View>
              <Text style={styles.hint}>{tx('24-hour clock, e.g. 17:00. Kick-off must be at least an hour away.', '24-घण्टे घडी, जस्तै 17:00। खेल सुरु गर्न कम्तीमा एक घण्टा अगाडि हुनुपर्छ।')}</Text>

              <View style={styles.dateRow}>
                <View style={styles.flex1}>
                  <Input
                    label={tx('Entry fee per player (NPR)', 'प्रति खेलाडी प्रवेश शुल्क (रु.)')}
                    placeholder="300"
                    value={fee}
                    onChangeText={setFee}
                    keyboardType="number-pad"
                    maxLength={6}
                    returnKeyType="next"
                  />
                </View>
              </View>

              <TextArea
                label={tx('Notes', 'टिप्पणी')}
                maxLength={200}
                placeholder={tx('Kit, rules, parking, kit list', 'किट, नियम, पार्किङ, किट सूची')}
                value={notes}
                onChangeText={setNotes}
              />
              <Text style={styles.hint}>{`${notes.length}/200`}</Text>
            </>
          ) : null}
        </View>

        {startsAt && teamId ? (
          <View style={styles.review}>
            <Ionicons name="calendar-outline" size={control.iconMd} color={colors.accent} />
            <Text style={styles.reviewText}>
              {`${matchingTeams.find((team) => team.id === teamId)?.name ?? tx('Match', 'मेल')} · ${startsAt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} at ${startsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${useCustomVenue ? customVenue.trim() : grounds.find((ground) => ground.id === groundId)?.name ?? tx('Venue', 'स्थान')}`}
            </Text>
          </View>
        ) : null}

        {submitError ? (
          <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">{submitError}</Text>
        ) : null}

        {attempted && blockers.length ? (
          <View style={styles.errorList} accessibilityRole="alert">
            <Text style={styles.error}>{tx('Please complete the following:', 'कृपया निम्न पूरा गर्नुहोस्:')}</Text>
            {blockers.map((item) => (
              <Text key={item} style={styles.error}>• {item}</Text>
            ))}
          </View>
        ) : null}

        <View style={styles.actions}>
          <Button
            label={tx('Cancel', 'रद्द गर्नुहोस्')}
            variant="outline"
            onPress={() => navigation.goBack()}
          />
          <Button
            style={styles.flex1}
            label={tx('Publish match', 'मेल प्रकाशित गर्नुहोस्')}
            variant="primary"
            loading={submitting}
            disabled={submitting}
            onPress={() => void handleSubmit()}
          />
        </View>
      </View>
    </Screen>
  );
}
