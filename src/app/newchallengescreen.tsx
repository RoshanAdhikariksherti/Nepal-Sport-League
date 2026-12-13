import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { sanitizeText } from '@/lib/sanitization';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { addChallenge, addGround } from '@/lib/realtime-service';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports } from '@/lib/sports';
import { challengeSchema, groundSchema } from '@/lib/schemas';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { Skeleton, SkeletonBlock } from '@/components/shimmer';

type TeamOption = { id: string; name: string; sportId: number };
type GroundOption = { id: string; name: string; area_label: string | null; verified: boolean };

// public.create_challenge rejects anything sooner than an hour out; the pickers mirror that.
const MIN_LEAD_MS = 60 * 60 * 1000;
const OPEN_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const DAY_COUNT = 10;

function buildDays(): number[] {
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  return Array.from({ length: DAY_COUNT }, (_, index) => {
    const day = new Date(base);
    day.setDate(base.getDate() + index);
    return day.getTime();
  });
}

function slotDate(dayKey: number, hour: number): Date {
  const day = new Date(dayKey);
  day.setHours(hour, 0, 0, 0);
  return day;
}

function dayLabel(dayKey: number, index: number): string {
  const day = new Date(dayKey);
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';
  return day.toLocaleDateString([], { weekday: 'short', day: 'numeric' });
}

// Google Maps hands over "27.712345, 85.314567" when you copy a dropped pin.
const COORD_PATTERN = /(-?\d{1,2}(?:\.\d{1,8})?)[,\s]+(-?\d{1,3}(?:\.\d{1,8})?)/;

export default function NewChallengeScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  header: commonStyles.header,
  headerTitle: commonStyles.headerTitle,
  content: { padding: 16, paddingBottom: 36 },
  label: { color: colors.textSecondary, fontSize: 13, marginTop: 14, marginBottom: 6 },
  fieldLabel: { color: colors.textMuted, fontSize: 11, marginTop: 10, marginBottom: 4 },
  rowGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  activeChip: { backgroundColor: colors.accent },
  chipText: { color: colors.textSecondary, fontSize: 12 },
  activeChipText: commonStyles.primaryButtonText,
  dayRow: { gap: 8, paddingVertical: 2 },
  dayChip: { backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16 },
  groundContainer: { gap: 6 },
  groundItem: { backgroundColor: colors.surface, padding: 12, borderRadius: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  activeGroundItem: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.accent },
  groundCopy: { flex: 1, minWidth: 0 },
  groundName: { color: colors.text, flexShrink: 1 },
  activeGroundText: commonStyles.avatarText,
  groundDist: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  emptyCard: { backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 12, gap: 8 },
  emptyText: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  linkText: { color: colors.accent, fontSize: 12, fontWeight: 'bold' },
  addGroundRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  groundForm: { backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 12, marginTop: 4 },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  coordRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  coordInput: { flex: 1, minWidth: 0 },
  pasteBtn: { width: 40, height: 40, borderRadius: 8, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  helpText: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 6 },
  helpInline: { color: colors.textMuted, fontSize: 11 },
  fieldError: { color: colors.dangerSoft, fontSize: 12, marginTop: 6 },
  groundFormActions: { flexDirection: 'row', gap: 10, marginTop: 12, alignItems: 'center' },
  saveGroundBtn: { flex: 1, minHeight: 44, backgroundColor: colors.accent, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  saveGroundText: { color: colors.background, fontWeight: 'bold', fontSize: 13 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 12 },
  cancelText: { color: colors.textMuted, fontSize: 13 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  counterBtn: { width: 36, height: 36, backgroundColor: colors.surface, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  counterBtnText: { color: colors.accent, fontSize: 18, fontWeight: 'bold' },
  counterValue: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
  counter: { color: colors.textPlaceholder, fontSize: 11, marginTop: 4, textAlign: 'right' },
  textArea: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, textAlignVertical: 'top', minHeight: 70 },
  reviewCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 12, marginTop: 16 },
  reviewText: { color: colors.textSecondary, fontSize: 12, flex: 1, lineHeight: 17 },
  noticeBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.dangerDeep, borderRadius: 8, padding: 10, marginTop: 12 },
  noticeText: { flex: 1, color: colors.dangerSurface, fontSize: 12, lineHeight: 17 },
  submitBtn: { backgroundColor: colors.accent, borderRadius: 8, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', marginTop: 24, minHeight: 50 },
  submitBtnText: { color: colors.background, fontWeight: 'bold', fontSize: 15 },
  disabled: { opacity: 0.7 },
}), [colors]);

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const [sportId, setSportId] = useState<number | null>(null);
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'pro'>('intermediate');
  const [playersPerSide, setPlayersPerSide] = useState<number | null>(null);
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [teamId, setTeamId] = useState('');
  const [grounds, setGrounds] = useState<GroundOption[]>([]);
  const [groundId, setGroundId] = useState('');
  const [notes, setNotes] = useState('');
  const [days] = useState(buildDays);
  const [dayKey, setDayKey] = useState(days[0]);
  const [hour, setHour] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [showGroundForm, setShowGroundForm] = useState(false);
  const [groundName, setGroundName] = useState('');
  const [groundArea, setGroundArea] = useState('');
  const [groundCoords, setGroundCoords] = useState('');
  const [groundIsPaid, setGroundIsPaid] = useState(false);
  const [groundHourlyRate, setGroundHourlyRate] = useState('');
  const [groundError, setGroundError] = useState('');
  const [isSavingGround, setSavingGround] = useState(false);

  const effectiveSportId = sportId ?? sports[0]?.id ?? null;
  const selectedSport = sports.find((item) => item.id === effectiveSportId) ?? null;
  const matchingTeams = teams.filter((team) => team.sportId === selectedSport?.id);
  const playersCount = playersPerSide ?? selectedSport?.default_team_size ?? 0;
  const selectedGround = grounds.find((ground) => ground.id === groundId) ?? null;
  const openHours = useMemo(
    () => OPEN_HOURS.filter((value) => slotDate(dayKey, value).getTime() > now + MIN_LEAD_MS),
    [dayKey, now],
  );
  const selectedHour = hour != null && openHours.includes(hour) ? hour : openHours[0] ?? null;
  const startsAt = selectedHour == null ? null : slotDate(dayKey, selectedHour);

  const loadGrounds = useCallback(async () => {
    if (!isSupabaseConfigured) { setLoadError('Challenge posting is temporarily unavailable. Please try again later.'); return [] as GroundOption[]; }
    const { data, error } = await supabase.rpc('search_grounds', { p_limit: 50, p_offset: 0 });
    if (error) { setLoadError(friendlyError(error)); return []; }
    setLoadError('');
    return (data ?? []) as GroundOption[];
  }, []);

  const loadTeams = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('team_members')
      .select('team_id, teams!inner(name, sport_id, status)')
      .eq('user_id', userId)
      .in('role', ['admin', 'captain', 'vice_captain'])
      .eq('teams.status', 'active');
    if (error) throw error;
    const rows = (data ?? []) as unknown as { team_id: string; teams: { name: string; sport_id: number } | { name: string; sport_id: number }[] }[];
    return rows.map((row) => {
      const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
      return { id: row.team_id, name: team.name, sportId: team.sport_id };
    });
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!isSupabaseConfigured) { if (active) setLoadError('Challenge posting is temporarily unavailable. Please try again later.'); return; }
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { if (active) setLoadError('Your session has expired. Please sign in again.'); return; }
      const [teamResult, groundList] = await Promise.all([
        loadTeams(auth.user.id).then((value) => ({ ok: true as const, value })).catch((cause: unknown) => ({ ok: false as const, cause })),
        loadGrounds(),
      ]);
      if (!active) return;
      if (teamResult.ok) {
        setTeams(teamResult.value);
        const first = teamResult.value[0];
        if (first) {
          setTeamId(first.id);
          setSportId(first.sportId);
          setPlayersPerSide(null);
        }
      } else {
        setLoadError(friendlyError(teamResult.cause));
      }
      setGrounds(groundList);
      setGroundId(groundList[0]?.id ?? '');
    })().finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [loadGrounds, loadTeams]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const blockers = [
    !selectedSport ? 'Choose a sport.' : '',
    !teamId ? 'Pick the team you want to play with.' : '',
    !groundId ? 'Select a ground, or add one below.' : '',
    !startsAt ? 'Pick a start time at least an hour ahead.' : '',
  ].filter(Boolean);

  const resetGroundForm = () => {
    setShowGroundForm(false);
    setGroundName('');
    setGroundArea('');
    setGroundCoords('');
    setGroundIsPaid(false);
    setGroundHourlyRate('');
    setGroundError('');
  };

  const handleSaveGround = async () => {
    const coords = COORD_PATTERN.exec(groundCoords.trim());
    const parsed = groundSchema.safeParse({
      name: sanitizeText(groundName, { maxLength: 80 }),
      area: sanitizeText(groundArea, { maxLength: 60 }),
      lat: coords ? Number(coords[1]) : Number.NaN,
      lng: coords ? Number(coords[2]) : Number.NaN,
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path?.[0];
      setGroundError(!coords
        ? 'Enter the location as latitude, longitude — e.g. 27.7123, 85.3145.'
        : field === 'name'
          ? 'Give the ground a name of 2 to 80 characters.'
          : field === 'area'
            ? 'Keep the area under 60 characters.'
            : 'Latitude must be between -90 and 90, longitude between -180 and 180.');
      return;
    }
    setSavingGround(true);
    setGroundError('');
    try {
      const rateNum = groundHourlyRate.trim() ? Number(groundHourlyRate.trim()) : null;
      if (groundIsPaid && rateNum !== null && (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100000)) {
        setGroundError('Hourly rate must be between 0 and 100,000 NPR.');
        setSavingGround(false);
        return;
      }
      const id = await addGround({
        name: parsed.data.name,
        areaLabel: parsed.data.area || undefined,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        isPaid: groundIsPaid,
        ownershipType: groundIsPaid ? 'private' : 'public',
        hourlyRateNpr: groundIsPaid ? rateNum : null,
      });
      const list = await loadGrounds();
      setGrounds(list);
      setGroundId(id);
      resetGroundForm();
    } catch (cause) {
      setGroundError(friendlyError(cause));
    } finally {
      setSavingGround(false);
    }
  };

  const handlePasteCoords = async () => {
    const text = await Clipboard.getStringAsync();
    const coords = COORD_PATTERN.exec(text ?? '');
    if (coords) setGroundCoords(`${coords[1]}, ${coords[2]}`);
    else setGroundError('No coordinates found. Copy the location from your maps app first.');
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (!selectedSport) { setSubmitError('Choose a sport before posting.'); return; }
    const value = playersPerSide ?? selectedSport.default_team_size ?? 0;
    if (!teamId) { setSubmitError('Pick the team you want to play with.'); return; }
    if (!groundId) { setSubmitError('Select a ground, or add one below.'); return; }
    if (!startsAt) { setSubmitError('Pick a start time at least an hour ahead.'); return; }
    const validation = challengeSchema.safeParse({
      groundName: selectedGround?.name ?? '',
      startsAt,
      playersPerSide: value,
      skill: level,
      notes: notes.trim(),
    });
    if (!validation.success) {
      setSubmitError(validation.error.issues[0]?.message ?? 'Review the challenge details and try again.');
      return;
    }
    setSubmitError('');
    setIsSubmitting(true);
    try {
      await addChallenge({
        teamId,
        groundId,
        startsAt: startsAt.toISOString(),
        skill: level,
        playersPerSide: value,
        notes: sanitizeText(notes, { maxLength: 200 }) || undefined,
      });
      toast.success('Challenge published successfully! Nearby teams can now accept it.', 'Challenge Created');
      navigation.navigate('FindMatch');
    } catch (error) {
      const errMsg = friendlyError(error);
      setSubmitError(errMsg);
      toast.error(errMsg, 'Could not create challenge');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New challenge</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
        {loadError ? <View style={styles.noticeBox}><Ionicons name="alert-circle" size={15} color={colors.dangerSoft} /><Text style={styles.noticeText}>{loadError}</Text></View> : null}

        <Text style={styles.label}>Sport</Text>
        <View style={styles.rowGrid}>
          {isLoading && !sports.length ? <Skeleton><View style={{ flexDirection: 'row', gap: 8 }}><SkeletonBlock width={64} height={30} radius={15} /><SkeletonBlock width={88} height={30} radius={15} /><SkeletonBlock width={72} height={30} radius={15} /></View></Skeleton> : null}
          {sports.map((item) => (
            <TouchableOpacity
              key={item.id}
              accessibilityRole="button"
              style={[styles.chip, effectiveSportId === item.id && styles.activeChip]}
              onPress={() => {
                setSportId(item.id);
                setPlayersPerSide(item.default_team_size);
                setTeamId(teams.find((team) => team.sportId === item.id)?.id ?? '');
              }}
            >
              <Text style={[styles.chipText, effectiveSportId === item.id && styles.activeChipText]}>
                {item.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Your team</Text>
        <View style={styles.groundContainer}>
          {matchingTeams.map((team) => <TouchableOpacity key={team.id} accessibilityRole="button" style={[styles.groundItem, teamId === team.id && styles.activeGroundItem]} onPress={() => setTeamId(team.id)}>
            <Text style={[styles.groundName, teamId === team.id && styles.activeGroundText]}>{team.name}</Text>
            <Ionicons name="shield-checkmark" size={18} color={colors.accent} />
          </TouchableOpacity>)}
          {!isLoading && matchingTeams.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>
                {teams.length ? 'You are not a captain of a team for this sport yet.' : 'Only a team captain or vice-captain can post a challenge.'}
              </Text>
              <TouchableOpacity accessibilityRole="button" style={styles.linkBtn} onPress={() => navigation.navigate(teams.length ? 'TeamManagement' : 'CreateTeam')}>
                <Text style={styles.linkText}>{teams.length ? 'Manage my teams' : 'Create a team'}</Text>
                <Ionicons name="arrow-forward" size={15} color={colors.accent} />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        <Text style={styles.label}>Match day</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
          {days.map((key, index) => {
            const selected = key === dayKey;
            return (
              <TouchableOpacity
                key={key}
                accessibilityRole="button"
                style={[styles.dayChip, selected && styles.activeChip]}
                onPress={() => { setDayKey(key); setHour(null); }}
              >
                <Text style={[styles.chipText, selected && styles.activeChipText]}>{dayLabel(key, index)}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={styles.label}>Start time</Text>
        {openHours.length ? (
          <View style={styles.rowGrid}>
            {openHours.map((value) => {
              const selected = value === selectedHour;
              return (
                <TouchableOpacity
                  key={value}
                  accessibilityRole="button"
                  style={[styles.chip, selected && styles.activeChip]}
                  onPress={() => setHour(value)}
                >
                  <Text style={[styles.chipText, selected && styles.activeChipText]}>
                    {slotDate(dayKey, value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <Text style={styles.emptyText}>No start times are left for this day — challenges must open at least an hour ahead. Pick a later day.</Text>
        )}

        <Text style={styles.label}>Ground</Text>
        <View style={styles.groundContainer}>
          {isLoading ? <Skeleton><SkeletonBlock width="100%" height={44} /></Skeleton> : null}
          {grounds.map((ground) => (
            <TouchableOpacity
              key={ground.id}
              accessibilityRole="button"
              style={[styles.groundItem, groundId === ground.id && styles.activeGroundItem]}
              onPress={() => setGroundId(ground.id)}
            >
              <View style={styles.groundCopy}>
                <Text style={[styles.groundName, groundId === ground.id && styles.activeGroundText]}>{ground.name}</Text>
                <Text style={styles.groundDist}>{ground.area_label ?? (ground.verified ? 'Verified ground' : 'Your ground')}</Text>
              </View>
              <Ionicons name={groundId === ground.id ? 'radio-button-on' : 'location-outline'} size={18} color={colors.accent} />
            </TouchableOpacity>
          ))}
          {!isLoading && grounds.length === 0 && !showGroundForm ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No grounds are listed for your account yet. Add your ground once and every later challenge can reuse it.</Text>
              <TouchableOpacity accessibilityRole="button" style={styles.linkBtn} onPress={() => setShowGroundForm(true)}>
                <Text style={styles.linkText}>Add a ground</Text>
                <Ionicons name="add" size={15} color={colors.accent} />
              </TouchableOpacity>
            </View>
          ) : null}
          {grounds.length > 0 && !showGroundForm ? (
            <TouchableOpacity accessibilityRole="button" style={styles.addGroundRow} onPress={() => setShowGroundForm(true)}>
              <Ionicons name="add-circle-outline" size={17} color={colors.accent} />
              <Text style={styles.linkText}>Can&apos;t find your ground? Add one</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {showGroundForm ? (
          <View style={styles.groundForm}>
            <Text style={styles.fieldLabel}>Ground name</Text>
            <TextInput style={styles.input} placeholder="Baneshwor Community Ground" placeholderTextColor={colors.textPlaceholder} maxLength={80} value={groundName} onChangeText={setGroundName} />
            <Text style={styles.fieldLabel}>Area (optional)</Text>
            <TextInput style={styles.input} placeholder="Baneshwor, Kathmandu" placeholderTextColor={colors.textPlaceholder} maxLength={60} value={groundArea} onChangeText={setGroundArea} />
            <Text style={styles.fieldLabel}>Ground Type</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.levelBtn, !groundIsPaid && styles.activeChip, { paddingVertical: 8 }]}
                onPress={() => setGroundIsPaid(false)}
              >
                <Text style={[styles.chipText, !groundIsPaid && styles.activeChipText]}>Free (Public)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.levelBtn, groundIsPaid && styles.activeChip, { paddingVertical: 8 }]}
                onPress={() => setGroundIsPaid(true)}
              >
                <Text style={[styles.chipText, groundIsPaid && styles.activeChipText]}>Paid (Private)</Text>
              </TouchableOpacity>
            </View>
            {groundIsPaid ? (
              <>
                <Text style={styles.fieldLabel}>Hourly Rate in NPR (optional)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. 1500"
                  placeholderTextColor={colors.textPlaceholder}
                  keyboardType="number-pad"
                  value={groundHourlyRate}
                  onChangeText={setGroundHourlyRate}
                />
              </>
            ) : null}
            <Text style={styles.fieldLabel}>Location</Text>
            <View style={styles.coordRow}>
              <TextInput
                style={[styles.input, styles.coordInput]}
                keyboardType="numbers-and-punctuation"
                autoCapitalize="none"
                placeholder="27.7123, 85.3145"
                placeholderTextColor={colors.textPlaceholder}
                value={groundCoords}
                onChangeText={setGroundCoords}
              />
              <TouchableOpacity accessibilityRole="button" style={styles.pasteBtn} onPress={() => void handlePasteCoords()}>
                <Ionicons name="clipboard-outline" size={18} color={colors.accent} />
              </TouchableOpacity>
            </View>
            <Text style={styles.helpText}>Drop a pin in your maps app, copy its coordinates and paste them here. Other teams see this on the match map.</Text>
            {groundError ? <Text style={styles.fieldError}>{groundError}</Text> : null}
            <View style={styles.groundFormActions}>
              <TouchableOpacity accessibilityRole="button" style={[styles.saveGroundBtn, isSavingGround && styles.disabled]} disabled={isSavingGround} onPress={() => void handleSaveGround()}>
                {isSavingGround ? <ActivityIndicator color={colors.background} /> : <Text style={styles.saveGroundText}>Save ground</Text>}
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={styles.cancelBtn} onPress={resetGroundForm}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        <Text style={styles.label}>Players per side</Text>
        <View style={styles.counterRow}>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.counterBtn}
            disabled={!selectedSport || playersCount <= selectedSport.min_team_size}
            onPress={() => setPlayersPerSide(Math.max(selectedSport?.min_team_size ?? 2, playersCount - 1))}
          >
            <Text style={styles.counterBtnText}>-</Text>
          </TouchableOpacity>
          <Text style={styles.counterValue}>{playersCount}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.counterBtn}
            disabled={!selectedSport || playersCount >= selectedSport.max_team_size}
            onPress={() => setPlayersPerSide(Math.min(selectedSport?.max_team_size ?? 22, playersCount + 1))}
          >
            <Text style={styles.counterBtnText}>+</Text>
          </TouchableOpacity>
          {selectedSport ? <Text style={styles.helpInline}>{selectedSport.name} allows {selectedSport.min_team_size}–{selectedSport.max_team_size}</Text> : null}
        </View>

        <Text style={styles.label}>Skill level</Text>
        <View style={styles.rowGrid}>
          {(['beginner', 'intermediate', 'pro'] as const).map((item) => (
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

        <Text style={styles.label}>Note for the other team</Text>
        <TextInput
          style={styles.textArea}
          multiline
          numberOfLines={3}
          maxLength={200}
          placeholder="Bring your own kit. Tennis ball, 20 overs."
          placeholderTextColor={colors.textPlaceholder}
          value={notes}
          onChangeText={setNotes}
        />
        <Text style={styles.counter}>{notes.length}/200</Text>

        {startsAt && selectedGround && teamId ? (
          <View style={styles.reviewCard}>
            <Ionicons name="calendar-outline" size={16} color={colors.accent} />
            <Text style={styles.reviewText}>
              {matchingTeams.find((team) => team.id === teamId)?.name} · {startsAt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} at {startsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {selectedGround.name}
            </Text>
          </View>
        ) : null}

        {submitError ? <View style={styles.noticeBox}><Ionicons name="alert-circle" size={15} color={colors.dangerSoft} /><Text style={styles.noticeText}>{submitError}</Text></View> : null}
        {!submitError && blockers.length ? <Text style={styles.helpText}>{blockers.join(' ')}</Text> : null}

        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.submitBtn, (isSubmitting || blockers.length > 0) && styles.disabled]}
          disabled={isSubmitting || blockers.length > 0}
          onPress={() => void handleSubmit()}
        >
          {isSubmitting ? <ActivityIndicator color={colors.background} /> : <Text style={styles.submitBtnText}>Post open challenge</Text>}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

