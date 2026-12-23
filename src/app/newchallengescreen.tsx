import { friendlyError } from '@/lib/errors';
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
  Skeleton,
  TextArea,
  useToast,
} from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { sanitizeText } from '@/lib/sanitization';
import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { addChallenge, addGround } from '@/lib/realtime-service';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports } from '@/lib/sports';
import { challengeSchema, groundSchema } from '@/lib/schemas';
import { useThemeColors } from '@/theme/theme-context';
import { spacing, radii, fontSize, control } from '@/theme/colors';
import {
  formatGroundPriceShort,
  selectGroundsWithPricing,
} from '@/lib/ground-pricing';
import {
  formatCoordinates,
  getCurrentPositionOnce,
  parseCoordinateString,
  useLiveUserLocation,
} from '@/lib/ground-location';
import { GroundLocationActions, invalidateGroundsCache } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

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

const COORD_PATTERN = /(-?\d{1,2}(?:\.\d{1,8})?)[,\s]+(-?\d{1,3}(?:\.\d{1,8})?)/;

export default function NewChallengeScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const styles = useMemo(() => StyleSheet.create({
    content: { padding: spacing.base, paddingBottom: spacing.xxl },
    sectionLabel: { color: colors.textSecondary, fontSize: fontSize.h3, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.sm },
    dropdownRow: { gap: spacing.md, paddingVertical: spacing.xs, paddingRight: spacing.xs },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    groundContainer: { gap: spacing.sm },
    groundItem: { backgroundColor: colors.surface, padding: spacing.md, borderRadius: radii.sm2, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
    activeGroundItem: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.accent },
    groundName: { color: colors.text, flexShrink: 1, fontSize: fontSize.body },
    activeGroundText: { color: colors.accent },
    groundPreviewBox: { backgroundColor: colors.surfaceAlt, borderRadius: radii.md2, padding: spacing.md, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border },
    emptyText: { color: colors.textMuted, fontSize: fontSize.small, lineHeight: fontSize.body * 1.4 },
    helpText: { color: colors.textMuted, fontSize: fontSize.caption, lineHeight: fontSize.small * 1.4, marginTop: spacing.sm },
    helpInline: { color: colors.textMuted, fontSize: fontSize.caption },
    coordActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
    targetCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surfaceAlt, borderRadius: radii.md2, padding: spacing.md, marginBottom: spacing.xs },
    targetText: { flex: 1, color: colors.text, fontSize: fontSize.note, fontWeight: '600' },
    counterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, flexWrap: 'wrap' },
    counterValue: { color: colors.text, fontSize: fontSize.h2, fontWeight: '700', minWidth: spacing.xxxl, textAlign: 'center' },
    counter: { color: colors.textPlaceholder, fontSize: fontSize.caption, marginTop: spacing.xs, textAlign: 'right' },
    reviewCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surfaceAlt, borderRadius: radii.md2, padding: spacing.md, marginTop: spacing.base },
    reviewText: { color: colors.textSecondary, fontSize: fontSize.small, flex: 1, lineHeight: fontSize.body * 1.2 },
    noticeBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.dangerDeep, borderRadius: radii.sm2, padding: spacing.md, marginTop: spacing.md },
    noticeText: { flex: 1, color: colors.dangerSurface, fontSize: fontSize.small, lineHeight: fontSize.body * 1.2 },
    skeletonBlock: { gap: spacing.sm },
  }), [colors]);

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const { location: userLocation } = useLiveUserLocation(true);
  const params = useLocalSearchParams<{ groundId?: string; teamId?: string; sportId?: string; targetTeamId?: string; targetTeamName?: string }>();
  const paramGroundId = params.groundId ? String(params.groundId) : '';
  const paramTeamId = params.teamId ? String(params.teamId) : '';
  const paramSportId = params.sportId ? Number(params.sportId) : null;
  const paramTargetTeamId = params.targetTeamId ? String(params.targetTeamId) : '';
  const paramTargetTeamName = params.targetTeamName ? String(params.targetTeamName) : '';

  const [sportId, setSportId] = useState<number | null>(paramSportId && Number.isFinite(paramSportId) ? paramSportId : null);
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
  const [refreshing, setRefreshing] = useState(false);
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
  const [locatingGround, setLocatingGround] = useState(false);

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
    if (!isSupabaseConfigured) { setLoadError(tx('Challenge posting is temporarily unavailable. Please try again later.', 'चुनौती पोस्टिङ अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।')); return [] as GroundOption[]; }
    try {
      const rows = await selectGroundsWithPricing<GroundOption>({
        limit: 60,
        orderByVerifiedAsc: false,
      });
      setLoadError('');
      return rows;
    } catch (error) {
      setLoadError(friendlyError(error));
      return [];
    }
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

  const loadInitial = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    if (!isSupabaseConfigured) {
      setLoadError(tx('Challenge posting is temporarily unavailable. Please try again later.', 'चुनौती पोस्टिङ अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।'));
      setIsLoading(false);
      setRefreshing(false);
      return;
    }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setLoadError(tx('Your session has expired. Please sign in again.', 'तपाईंको सत्रको म्याद सकियो। कृपया फेरि साइन इन गर्नुहोस्।'));
      setIsLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const [teamResult, groundList] = await Promise.all([
        loadTeams(auth.user.id).then((value) => ({ ok: true as const, value })).catch((cause: unknown) => ({ ok: false as const, cause })),
        loadGrounds(),
      ]);
      if (teamResult.ok) {
        setTeams(teamResult.value);
        const preferredTeam = paramTeamId ? teamResult.value.find((t) => t.id === paramTeamId) : teamResult.value[0];
        const chosen = preferredTeam ?? teamResult.value[0];
        if (chosen) {
          setTeamId((prev) => prev || chosen.id);
          setSportId((prev) => prev ?? chosen.sportId);
        }
      } else {
        setLoadError(friendlyError(teamResult.cause));
      }
      setGrounds(groundList);
      setGroundId((prev) => {
        if (paramGroundId && groundList.some((g) => g.id === paramGroundId)) return paramGroundId;
        if (prev && groundList.some((g) => g.id === prev)) return prev;
        return groundList[0]?.id ?? '';
      });
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [loadGrounds, loadTeams, paramGroundId, paramTeamId]);

  useFocusEffect(useCallback(() => {
    void loadInitial(false);
  }, [loadInitial]));

  useFocusEffect(useCallback(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []));

  const blockers = [
    !selectedSport ? tx('Choose a sport.', 'खेल छान्नुहोस्।') : '',
    !teamId ? tx('Pick the team you want to play with.', 'खेल्न चाहिने टोली छान्नुहोस्।') : '',
    !groundId ? tx('Select a ground, or add one below.', 'मैदान छान्नुहोस्, वा तल थप्नुहोस्।') : '',
    !startsAt ? tx('Pick a start time at least an hour ahead.', 'कम्तीमा एक घण्टा अघिको सुरु समय छान्नुहोस्।') : '',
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
    if (isSavingGround) return;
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
        ? tx('Enter the location as latitude, longitude — e.g. 27.7123, 85.3145.', 'स्थान अक्षांश, रेखांशको रूपमा लेख्नुहोस् — जस्तै 27.7123, 85.3145।')
        : field === 'name'
          ? tx('Give the ground a name of 2 to 80 characters.', 'मैदानको नाम २ देखि ८० अक्षरको दिनुहोस्।')
          : field === 'area'
            ? tx('Keep the area under 60 characters.', 'क्षेत्र ६० अक्षरभन्दा कम राख्नुहोस्।')
            : tx('Latitude must be between -90 and 90, longitude between -180 and 180.', 'अक्षांश -९० देखि ९० र रेखांश -१८० देखि १८० को बीचमा हुनुपर्छ।'));
      return;
    }
    setSavingGround(true);
    setGroundError('');
    try {
      const rateNum = groundHourlyRate.trim() ? Number(groundHourlyRate.trim()) : null;
      if (groundIsPaid && rateNum !== null && (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100000)) {
        setGroundError(tx('Hourly rate must be between 0 and 100,000 NPR.', 'प्रति घण्टा दर ० देखि १,००,००० नेपाली रुपैयाँको बीचमा हुनुपर्छ।'));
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
      invalidateGroundsCache();
      const list = await loadGrounds();
      setGrounds(list);
      setGroundId(id);
      resetGroundForm();
      toast.success(tx('Ground added to live map!', 'मैदान लाइभ नक्सामा थपियो!'));
    } catch (cause) {
      setGroundError(friendlyError(cause));
    } finally {
      setSavingGround(false);
    }
  };

  const handleUseMyGps = async () => {
    setLocatingGround(true);
    setGroundError('');
    const res = await getCurrentPositionOnce();
    setLocatingGround(false);
    if (res.ok) {
      setGroundCoords(formatCoordinates(res.location.latitude, res.location.longitude, 5));
      toast.success(tx('Current GPS coordinates captured!', 'हालको GPS निर्देशांक क्याप्चर भयो!'));
    } else {
      setGroundError(res.message);
    }
  };

  const handlePasteCoords = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      const parsed = parseCoordinateString(text ?? '');
      const coords = parsed ? null : COORD_PATTERN.exec(text ?? '');
      if (parsed) {
        setGroundCoords(formatCoordinates(parsed.latitude, parsed.longitude, 5));
        setGroundError('');
      } else if (coords) {
        setGroundCoords(`${coords[1]}, ${coords[2]}`);
        setGroundError('');
      } else {
        setGroundError(tx('No coordinates found. Copy the location from your maps app first.', 'कुनै निर्देशांक भेटिएन। पहिले तपाईंको म्याप एपबाट स्थान कपी गर्नुहोस्।'));
      }
    } catch {
      setGroundError(tx('Could not read clipboard. Enter coordinates manually or tap Use My GPS.', 'क्लिपबोर्ड पढ्न सकिएन। निर्देशांक म्यानुअली लेख्नुहोस् वा Use My GPS ट्याप गर्नुहोस्।'));
    }
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (!selectedSport) { setSubmitError(tx('Choose a sport before posting.', 'पोस्ट गर्नुअघि खेल छान्नुहोस्।')); return; }
    const value = playersPerSide ?? selectedSport.default_team_size ?? 0;
    if (!teamId) { setSubmitError(tx('Pick the team you want to play with.', 'खेल्न चाहिने टोली छान्नुहोस्।')); return; }
    if (!groundId) { setSubmitError(tx('Select a ground, or add one below.', 'मैदान छान्नुहोस्, वा तल थप्नुहोस्।')); return; }
    if (!startsAt) { setSubmitError(tx('Pick a start time at least an hour ahead.', 'कम्तीमा एक घण्टा अघिको सुरु समय छान्नुहोस्।')); return; }
    const validation = challengeSchema.safeParse({
      groundName: selectedGround?.name ?? '',
      startsAt,
      playersPerSide: value,
      skill: level,
      notes: notes.trim(),
    });
    if (!validation.success) {
      setSubmitError(validation.error.issues[0]?.message ?? tx('Review the challenge details and try again.', 'चुनौती विवरण समीक्षा गरी फेरि प्रयास गर्नुहोस्।'));
      return;
    }
    setSubmitError('');
    setIsSubmitting(true);
    try {
      const challengeId = await addChallenge({
        teamId,
        groundId,
        startsAt: startsAt.toISOString(),
        skill: level,
        playersPerSide: value,
        notes: sanitizeText(notes, { maxLength: 200 }) || undefined,
        targetTeamId: paramTargetTeamId || null,
      });
      toast.success(
        paramTargetTeamId
          ? tx(`Challenge sent to ${paramTargetTeamName || 'the invited team'}! You will be notified when they accept.`, `${paramTargetTeamName || tx('the invited team', 'निमन्त्रित टोली')} लाई चुनौती पठाइयो! तिनीहरूले स्वीकार गर्दा तपाईंलाई सूचित गरिनेछ।`)
          : tx('Challenge published successfully! Nearby teams can now accept it.', 'चुनौती सफलतापूर्वक प्रकाशित भयो! नजिकका टोलीहरूले अब यसलाई स्वीकार गर्न सक्छन्।'),
        paramTargetTeamId ? tx('Challenge Sent', 'चुनौती पठाइयो') : tx('Challenge Created', 'चुनौती सिर्जना भयो'),
      );
      if (challengeId) navigation.navigate('ChallengeDetail', { id: challengeId });
      else navigation.navigate('FindMatch');
    } catch (error) {
      const errMsg = friendlyError(error);
      setSubmitError(errMsg);
      toast.error(errMsg, tx('Could not create challenge', 'चुनौती सिर्जना गर्न सकिएन'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={tx('New challenge', 'नयाँ चुनौती')}
          left={
            <IconButton
              icon="chevron-back"
              variant="ghost"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={() => navigation.goBack()}
            />
          }
        />
      }
    >
      <ScrollView
        contentContainerStyle={[styles.content, formColumn]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { invalidateGroundsCache(); void loadInitial(true); }} tintColor={colors.accent} />}
      >
        {loadError ? (
          <ErrorState
            message={loadError}
            retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
            onRetry={() => { invalidateGroundsCache(); void loadInitial(true); }}
          />
        ) : null}

        {paramTargetTeamId ? (
          <View style={styles.targetCard}>
            <Ionicons name="flag-outline" size={control.iconMd} color={colors.accent} />
            <Text style={styles.targetText}>
              {tx('Challenging', 'चुनौती दिँदै')} <Text style={{ color: colors.accent }}>{paramTargetTeamName || tx('the invited team', 'निमन्त्रित टोली')}</Text> {tx('— they can accept from their dashboard.', '— तिनीहरूले आफ्नो ड्यासबोर्डबाट स्वीकार गर्न सक्छन्।')}
            </Text>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.skeletonBlock}>
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
          <Select
            label={tx('Sport', 'खेल')}
            style={styles.dropdownItem}
            value={effectiveSportId != null ? String(effectiveSportId) : null}
            options={sports.map((item) => ({ value: String(item.id), label: item.name }))}
            onChange={(value) => {
              const sport = sports.find((item) => item.id === Number(value));
              if (!sport) return;
              setSportId(sport.id);
              setPlayersPerSide(sport.default_team_size);
              setTeamId(teams.find((team) => team.sportId === sport.id)?.id ?? '');
            }}
            placeholder={tx('Select a sport', 'खेल छान्नुहोस्')}
          />
          <Select
            label={tx('Match day', 'मेल मिति')}
            style={styles.dropdownItem}
            value={String(dayKey)}
            options={days.map((key, index) => ({ value: String(key), label: dayLabel(key, index) }))}
            onChange={(value) => { setDayKey(Number(value)); setHour(null); }}
          />
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
          <Select
            label={tx('Start time', 'सुरु समय')}
            style={styles.dropdownItem}
            value={selectedHour != null ? String(selectedHour) : null}
            options={openHours.map((value) => ({
              value: String(value),
              label: slotDate(dayKey, value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
            }))}
            onChange={(value) => setHour(Number(value))}
            placeholder={openHours.length ? tx('Select a start time', 'सुरु समय छान्नुहोस्') : tx('No times left', 'कुनै समय बाँकी छैन')}
            disabled={!openHours.length}
          />
        </ScrollView>
        {!openHours.length ? (
          <Text style={styles.emptyText}>{tx('No start times are left for this day — challenges must open at least an hour ahead. Pick a later day.', 'यस दिनको लागि कुनै सुरु समय बाँकी छैन — चुनौती कम्तीमा एक घण्टा अघि खुल्नुपर्छ। पछिको दिन छान्नुहोस्।')}</Text>
        ) : null}

        <Text style={styles.sectionLabel}>{tx('Your team', 'तपाईंको टोली')}</Text>
        <View style={styles.groundContainer}>
          {matchingTeams.map((team) => {
            const selected = teamId === team.id;
            return (
              <Pressable
                key={team.id}
                accessibilityRole="button"
                accessibilityLabel={team.name}
                accessibilityState={{ selected }}
                onPress={() => setTeamId(team.id)}
                style={({ pressed }) => [
                  styles.groundItem,
                  selected && styles.activeGroundItem,
                  pressed && { opacity: 0.9 },
                ]}
              >
                <Text style={[styles.groundName, selected && styles.activeGroundText]}>{team.name}</Text>
                <Ionicons name="shield-checkmark" size={control.iconMd} color={colors.accent} />
              </Pressable>
            );
          })}
          {!isLoading && matchingTeams.length === 0 ? (
            <EmptyState
              emoji="🛡️"
              title={teams.length ? tx('You are not a captain of a team for this sport yet.', 'तपाईं अझै यस खेलको कुनै टोलीका कप्तान हुनुहुन्न।') : tx('Only a team captain or vice-captain can post a challenge.', 'केवल टोलीका कप्तान वा उप-कप्तानले मात्र चुनौती पोस्ट गर्न सक्छन्।')}
              actions={
                <Button
                  variant="soft"
                  size="sm"
                  label={teams.length ? tx('Manage my teams', 'मेरा टोलीहरू व्यवस्थापन गर्नुहोस्') : tx('Create a team', 'टोली सिर्जना गर्नुहोस्')}
                  onPress={() => navigation.navigate(teams.length ? 'TeamManagementScreen' : 'CreateTeam')}
                />
              }
            />
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
          <Select
            label={tx('Ground', 'मैदान')}
            style={styles.dropdownItem}
            value={groundId || null}
            options={grounds.map((ground) => ({
              value: ground.id,
              label: ground.name,
              sublabel: [ground.area_label ?? (ground.verified ? tx('Verified ground', 'प्रमाणित मैदान') : tx('Community ground', 'समुदायको मैदान')), formatGroundPriceShort(ground)].join(' · '),
              icon: 'location-outline',
            }))}
            onChange={setGroundId}
            placeholder={tx('Select a ground', 'मैदान छान्नुहोस्')}
            searchable
          />
          <Select
            label={tx('Skill level', 'सीप स्तर')}
            style={styles.dropdownItem}
            value={level}
            options={(['beginner', 'intermediate', 'pro'] as const).map((item) => ({
              value: item,
              label: item[0].toUpperCase() + item.slice(1),
            }))}
            onChange={(value) => setLevel(value as 'beginner' | 'intermediate' | 'pro')}
          />
        </ScrollView>

        <View style={styles.groundContainer}>
          {selectedGround ? (
            <View style={styles.groundPreviewBox}>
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
          {!isLoading && grounds.length === 0 && !showGroundForm ? (
            <EmptyState
              emoji="📍"
              title={tx('No grounds listed yet', 'अझै कुनै मैदान सूचीबद्ध छैन')}
              subtitle={tx('Add your ground once and every later challenge can reuse it.', 'एकपटक आफ्नो मैदान थप्नुहोस् र पछिका सबै चुनौतीहरूले त्यही प्रयोग गर्न सक्छन्।')}
              actions={
                <Button
                  variant="soft"
                  size="sm"
                  icon="add"
                  label={tx('Add a ground', 'मैदान थप्नुहोस्')}
                  onPress={() => setShowGroundForm(true)}
                />
              }
            />
          ) : null}
          {grounds.length > 0 && !showGroundForm ? (
            <Button
              variant="ghost"
              size="sm"
              icon="add-circle-outline"
              label={tx("Can't find your ground? Add one", 'आफ्नो मैदान भेट्नुभएन? थप्नुहोस्')}
              onPress={() => setShowGroundForm(true)}
              style={{ alignSelf: 'flex-start' }}
            />
          ) : null}
        </View>

        {showGroundForm ? (
          <View style={styles.groundPreviewBox}>
            <Input
              label={tx('Ground name', 'मैदानको नाम')}
              placeholder={tx('e.g. Baneshwor Community Ground', 'जस्तै: बानेश्वर समुदाय मैदान')}
              maxLength={80}
              value={groundName}
              onChangeText={setGroundName}
            />
            <Input
              label={tx('Area (optional)', 'क्षेत्र (ऐच्छिक)')}
              placeholder={tx('e.g. Baneshwor, Kathmandu', 'जस्तै: बानेश्वर, काठमाडौं')}
              maxLength={60}
              value={groundArea}
              onChangeText={setGroundArea}
            />
            <Text style={styles.sectionLabel}>{tx('Ground Type', 'मैदानको प्रकार')}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs }}>
              <Chip
                label={tx('Free (Public)', 'निःशुल्क (सार्वजनिक)')}
                selected={!groundIsPaid}
                onPress={() => setGroundIsPaid(false)}
              />
              <Chip
                label={tx('Paid (Private)', 'शुल्क (निजी)')}
                selected={groundIsPaid}
                onPress={() => setGroundIsPaid(true)}
              />
            </View>
            <Text style={styles.helpInline}>
              {groundIsPaid ? tx('Private/owned turf with rental or booking fees.', 'भाडा वा बुकिङ शुल्क भएको निजी/स्वामित्वप्राप्त टर्फ।') : tx('Public/small open community ground — free to play.', 'सार्वजनिक/सानो खुला समुदायको मैदान — खेल्न निःशुल्क।')}
            </Text>
            {groundIsPaid ? (
              <Input
                label={tx('Hourly Rate in NPR (optional)', 'प्रति घण्टा दर (नेरु) (ऐच्छिक)')}
                placeholder={tx('e.g. 1500', 'जस्तै: १५००')}
                keyboardType="number-pad"
                value={groundHourlyRate}
                onChangeText={setGroundHourlyRate}
              />
            ) : null}
            <Input
              label={tx('Location (GPS coordinates)', 'स्थान (GPS निर्देशांक)')}
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              placeholder="27.7123, 85.3145"
              value={groundCoords}
              onChangeText={setGroundCoords}
            />
            <View style={styles.coordActions}>
              <Button
                variant="outline"
                size="sm"
                icon="locate-outline"
                label={tx('Use my GPS', 'मेरो GPS प्रयोग')}
                loading={locatingGround}
                onPress={() => void handleUseMyGps()}
              />
              <Button
                variant="outline"
                size="sm"
                icon="clipboard-outline"
                label={tx('Paste', 'पेस्ट')}
                onPress={() => void handlePasteCoords()}
              />
            </View>
            <Text style={styles.helpText}>{tx('Tap GPS to capture your current location or paste coordinates from Maps. Teams can track and share this location live.', 'आफ्नो हालको स्थान क्याप्चर गर्न GPS ट्याप गर्नुहोस् वा Maps बाट निर्देशांक पेस्ट गर्नुहोस्। टोलीहरूले यो स्थान लाइभ ट्र्याक र साझा गर्न सक्छन्।')}</Text>
            {groundError ? <Text style={styles.helpText}>{groundError}</Text> : null}
            <View style={styles.coordActions}>
              <Button
                variant="primary"
                label={tx('Save ground', 'मैदान सुरक्षित गर्नुहोस्')}
                loading={isSavingGround}
                disabled={isSavingGround}
                onPress={() => void handleSaveGround()}
                style={{ flex: 1 }}
              />
              <Button
                variant="ghost"
                label={tx('Cancel', 'रद्द')}
                onPress={resetGroundForm}
              />
            </View>
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>{tx('Players per side', 'प्रति टोली खेलाडी')}</Text>
        <View style={styles.counterRow}>
          <IconButton
            icon="remove"
            variant="soft"
            accessibilityLabel={tx('Decrease players per side', 'प्रति टोली खेलाडी घटाउनुहोस्')}
            disabled={!selectedSport || playersCount <= selectedSport.min_team_size}
            onPress={() => setPlayersPerSide(Math.max(selectedSport?.min_team_size ?? 2, playersCount - 1))}
          />
          <Text style={styles.counterValue} accessibilityLiveRegion="polite">{playersCount}</Text>
          <IconButton
            icon="add"
            variant="soft"
            accessibilityLabel={tx('Increase players per side', 'प्रति टोली खेलाडी बढाउनुहोस्')}
            disabled={!selectedSport || playersCount >= selectedSport.max_team_size}
            onPress={() => setPlayersPerSide(Math.min(selectedSport?.max_team_size ?? 22, playersCount + 1))}
          />
          {selectedSport ? <Text style={styles.helpInline}>{language === 'ne' ? `${selectedSport.name} को लागि ${selectedSport.min_team_size}–${selectedSport.max_team_size} जना सम्म` : `${selectedSport.name} allows ${selectedSport.min_team_size}–${selectedSport.max_team_size}`}</Text> : null}
        </View>

        <TextArea
          label={tx('Note for the other team', 'अर्को टोलीको लागि नोट')}
          maxLength={200}
          placeholder={tx('Bring your own kit. Tennis ball, 20 overs.', 'आफ्नो किट ल्याउनुहोस्। टेनिस बल, २० ओभर।')}
          value={notes}
          onChangeText={setNotes}
          hint={`${notes.length}/200`}
        />

        {startsAt && selectedGround && teamId ? (
          <View style={styles.reviewCard}>
            <Ionicons name="calendar-outline" size={control.iconSm} color={colors.accent} />
            <Text style={styles.reviewText}>
              {matchingTeams.find((team) => team.id === teamId)?.name} · {startsAt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} at {startsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {selectedGround.name}
            </Text>
          </View>
        ) : null}

        {submitError ? <View style={styles.noticeBox}><Ionicons name="alert-circle" size={control.iconSm} color={colors.dangerSoft} /><Text style={styles.noticeText}>{submitError}</Text></View> : null}
        {!submitError && blockers.length ? <Text style={styles.helpText}>{blockers.join(' ')}</Text> : null}

        <Button
          variant="primary"
          block
          label={tx('Post open challenge', 'खुला चुनौती पोस्ट गर्नुहोस्')}
          loading={isSubmitting}
          disabled={isSubmitting || blockers.length > 0}
          onPress={() => void handleSubmit()}
          style={{ marginTop: spacing.xl }}
        />
      </ScrollView>
    </Screen>
  );
}
