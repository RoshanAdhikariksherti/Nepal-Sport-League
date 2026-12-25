import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { invalidateChallenges, invalidateMatches } from '@/lib/queries';
import { control, radii } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import {
  Screen,
  ScreenHeader,
  IconButton,
  Card,
  Button,
  EmptyState,
  StatusPill,
  Input,
  Select,
  VirtualizedList,
  showConfirm,
  useToast,
} from '@/components/ui';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useSports, sportName } from '@/lib/sports';
import { friendlyError } from '@/lib/errors';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useResponsive } from '@/lib/responsive';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type ChallengeRow = {
  id: string;
  team_id: string;
  team_name: string;
  sport_id: number;
  ground_id: string | null;
  ground_name: string;
  lat: number | null;
  lng: number | null;
  starts_at: string;
  players_per_side: number;
  skill: string;
  notes: string | null;
  status: string;
};

type FilterTab = 'all' | 'open' | 'confirmed' | 'cancelled';

// Same scheduling model as NewChallengeScreen: whole-hour slots over the next
// 10 days, at least an hour ahead. Device-local Date -> ISO keeps the backend
// window check (now + 1h .. now + 90d) honest.
const MIN_LEAD_MS = 60 * 60 * 1000;
const OPEN_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const DAY_COUNT = 10;
const SKILLS = ['beginner', 'intermediate', 'pro'];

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

export default function ManageChallengesScreen() {
  const router = useRouter();
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const toast = useToast();
  const adminState = usePlatformAdmin();
  const { sports } = useSports();
  const { columns } = useResponsive();
  const { isOnline } = useNetworkStatus();
  const { location: userLocation } = useLiveUserLocation(true);
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const statusLabel = useCallback(
    (status: string) =>
      tx(
        status,
        status === 'all'
          ? 'सबै'
          : status === 'open'
            ? 'खुला'
            : status === 'confirmed'
              ? 'पुष्टि'
              : status === 'cancelled'
                ? 'रद्द'
                : status,
      ),
    [tx],
  );

  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busyId, setBusyId] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  // Edit (update_challenge) panel state — only 'open' challenges are editable.
  const [editingId, setEditingId] = useState('');
  const [editDayKey, setEditDayKey] = useState(0);
  const [editHour, setEditHour] = useState<number | null>(null);
  const [editPps, setEditPps] = useState('');
  const [editSkill, setEditSkill] = useState('beginner');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const editDays = useMemo(() => buildDays(), []);

  const loadChallenges = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        const { data: authData } = await supabase.auth.getUser();
        const userId = authData.user?.id;
        if (!userId) {
          setChallenges([]);
          setError(null);
          return;
        }

        let query = supabase
          .from('challenges')
          .select(
            'id, team_id, sport_id, ground_id, ground_name, lat, lng, starts_at, players_per_side, skill, notes, status, team:teams!challenges_team_id_fkey(name)',
          )
          .order('starts_at', { ascending: false })
          .limit(60);

        if (adminState !== 'yes') {
          const { data: memberships } = await supabase
            .from('team_members')
            .select('team_id')
            .eq('user_id', userId)
            .in('role', ['admin', 'captain', 'vice_captain']);
          const myTeamIds = (memberships ?? []).map((m) => m.team_id);
          if (myTeamIds.length > 0) {
            query = query.in('team_id', myTeamIds);
          } else {
            query = query.eq('created_by', userId);
          }
        }

        const { data, error: queryError } = await query;
        if (queryError) throw queryError;
        const mapped: ChallengeRow[] = ((data ?? []) as any[]).map((c) => {
          const teamRel = Array.isArray(c.team) ? c.team[0] : c.team;
          return {
            id: c.id,
            team_id: c.team_id,
            team_name: teamRel?.name ?? tx('Team', 'टोली'),
            sport_id: c.sport_id,
            ground_id: c.ground_id ?? null,
            ground_name: c.ground_name ?? tx('Ground', 'मैदान'),
            lat: c.lat != null ? Number(c.lat) : null,
            lng: c.lng != null ? Number(c.lng) : null,
            starts_at: c.starts_at,
            players_per_side: c.players_per_side,
            skill: c.skill,
            notes: c.notes ?? null,
            status: c.status,
          };
        });
        setChallenges(mapped);
        setError(null);
      } catch (err) {
        setError(err);
        toast.error(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [adminState, toast, tx],
  );

  useFocusEffect(
    useCallback(() => {
      void loadChallenges(false);
    }, [loadChallenges]),
  );

  // Live: when challenge_requests change (new request, accept, decline), refetch
  // so the manage list reflects pending counts without manual refresh. The
  // central hook owns subscribe + guaranteed teardown (focus/AppState gated).
  useRealtimeChannel({
    name: 'manage-challenges',
    table: 'challenge_requests',
    event: '*',
    enabled: isSupabaseConfigured,
    debounceMs: 1200,
    onEvent: () => {
      void loadChallenges(false);
    },
  });

  const filtered = useMemo(() => {
    return challenges.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (
          !c.team_name.toLowerCase().includes(q) &&
          !c.ground_name.toLowerCase().includes(q) &&
          !(c.notes ?? '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [challenges, statusFilter, searchQuery]);

  const handleCancelOrDelete = useCallback(
    async (c: ChallengeRow) => {
        // The action below is chosen by status (open -> cancel, otherwise ->
        // delete_challenge), and the backend allows the team's own admin to
        // delete too — so the confirmation copy must follow the same rule, not
        // the platform-admin flag.
        const willDelete = c.status !== 'open';
        const ok = await showConfirm({
          title: willDelete
            ? tx('Remove challenge?', 'चुनौती हटाउने?')
            : tx('Cancel open challenge?', 'खुला चुनौती रद्द गर्ने?'),
          message: willDelete
            ? tx('This removes the challenge record permanently.', 'यसले चुनौती रेकर्ड स्थायी रूपमा हटाउँछ।')
            : tx(
                `${c.team_name} challenge at ${c.ground_name} will be cancelled.`,
                `${c.ground_name} मा ${c.team_name} को चुनौती रद्द हुनेछ।`,
              ),
          cancelText: tx('Keep', 'राख्नुहोस्'),
          confirmText: willDelete ? tx('Delete', 'मेटाउनुहोस्') : tx('Cancel Challenge', 'चुनौती रद्द'),
          destructive: true,
        });
      if (!ok) return;
      setBusyId(c.id);
      try {
        if (c.status === 'open') {
          const { error: rpcError } = await supabase.rpc('cancel_challenge', { p_challenge_id: c.id });
          if (rpcError) throw rpcError;
          invalidateChallenges();
          invalidateMatches();
          setChallenges((prev) =>
            prev.map((item) => (item.id === c.id ? { ...item, status: 'cancelled' } : item)),
          );
          toast.success(tx('Challenge cancelled.', 'चुनौती रद्द भयो।'));
        } else {
          // RLS has no DELETE policy on `challenges` (all writes go through RPCs),
          // so a direct delete was always rejected. Removal now goes through the
          // delete_challenge RPC, which enforces owner-admin / platform-admin and
          // refuses open challenges (cancel those) and challenges that became a match.
          const { error: delErr } = await supabase.rpc('delete_challenge', { p_challenge_id: c.id });
          if (delErr) throw delErr;
          setChallenges((prev) => prev.filter((item) => item.id !== c.id));
          toast.success(tx('Challenge removed.', 'चुनौती हटाइयो।'));
        }
      } catch (err) {
        toast.error(friendlyError(err));
      } finally {
        setBusyId('');
      }
    },
    [toast, tx],
  );

  const handleReview = useCallback(
    (c: ChallengeRow) => {
      router.navigate({ pathname: '/challengedetailscreen', params: { id: c.id } });
    },
    [router],
  );

  const startEdit = useCallback(
    (c: ChallengeRow) => {
      const current = new Date(c.starts_at);
      const sameDay = editDays.find((key) => new Date(key).toDateString() === current.toDateString());
      setEditingId(c.id);
      setEditDayKey(sameDay ?? editDays[0]);
      setEditHour(OPEN_HOURS.includes(current.getHours()) ? current.getHours() : null);
      setEditPps(String(c.players_per_side));
      setEditSkill(SKILLS.includes(c.skill) ? c.skill : 'beginner');
      setEditNotes(c.notes ?? '');
    },
    [editDays],
  );

  const handleSaveEdit = useCallback(
    async (c: ChallengeRow) => {
      if (savingEdit || editHour == null) {
        if (editHour == null) {
          toast.error(tx('Pick a start time.', 'सुरु समय छान्नुहोस्।'));
        }
        return;
      }
      const startsAt = slotDate(editDayKey, editHour);
      if (startsAt.getTime() < Date.now() + MIN_LEAD_MS) {
        toast.error(tx('Choose a time at least an hour ahead.', 'कम्तीमा एक घण्टा पछिको समय छान्नुहोस्।'));
        return;
      }
      const pps = Number(editPps);
      if (!Number.isInteger(pps) || pps < 2 || pps > 22) {
        toast.error(tx('Players per side must be between 2 and 22.', 'प्रति टोली खेलाडी २ देखि २२ बीच हुनुपर्छ।'));
        return;
      }
      if (editNotes.length > 200) {
        toast.error(tx('Notes must be 200 characters or fewer.', 'नोट २०० अक्षरभन्दा लामो हुन सक्दैन।'));
        return;
      }
      setSavingEdit(true);
      try {
        const nextNotes = editNotes.trim();
        const { error: rpcError } = await supabase.rpc('update_challenge', {
          p_challenge_id: c.id,
          p_starts_at: startsAt.toISOString(),
          p_players_per_side: pps,
          p_skill: editSkill,
          // Omitted (null) means "keep the stored note" in update_challenge.
          p_notes: nextNotes === (c.notes ?? '') ? null : nextNotes,
        });
        if (rpcError) {
          const message = rpcError.message ?? '';
          if (message.includes('invalid_state')) {
            throw new Error(tx('Only an open challenge can be edited.', 'खुला चुनौती मात्र सम्पादन गर्न सकिन्छ।'));
          }
          if (message.includes('time_conflict')) {
            throw new Error(tx('Your team already has a match at that time.', 'त्यो समयमा तपाईंको टोलीको खेल पहिले नै छ।'));
          }
          if (message.includes('validation')) {
            throw new Error(tx('Check the time (within 90 days) and details.', 'समय (९० दिनभित्र) र विवरण जाँच्नुहोस्।'));
          }
          throw rpcError;
        }
        invalidateChallenges();
        setChallenges((prev) =>
          prev.map((item) =>
            item.id === c.id
              ? {
                  ...item,
                  starts_at: startsAt.toISOString(),
                  players_per_side: pps,
                  skill: editSkill,
                  notes: nextNotes || null,
                }
              : item,
          ),
        );
        setEditingId('');
        toast.success(tx('Challenge updated.', 'चुनौती अद्यावधिक भयो।'));
      } catch (err) {
        toast.error(friendlyError(err));
      } finally {
        setSavingEdit(false);
      }
    },
    [savingEdit, editHour, editDayKey, editPps, editSkill, editNotes, toast, tx],
  );

  const renderItem = useCallback(
    (c: ChallengeRow) => (
      <Card style={styles.card}>
        <View style={styles.topRow}>
          <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
            {c.team_name} · {sportName(sports, c.sport_id)}
          </Text>
          <StatusPill
            label={statusLabel(c.status)}
            tone={c.status === 'open' ? 'success' : c.status === 'confirmed' ? 'info' : 'muted'}
          />
        </View>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {new Date(c.starts_at).toLocaleString('en-NP', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          · {c.players_per_side}
          {tx('-a-side', ' जना एकतर्फ')} · {c.skill}
        </Text>
        {c.notes ? (
          <Text style={[styles.notes, { color: colors.textMuted }]}>{c.notes}</Text>
        ) : null}

        <GroundLocationActions
          groundId={c.ground_id}
          groundName={c.ground_name}
          lat={c.lat}
          lng={c.lng}
          userLocation={userLocation}
          compact
        />

        <View style={styles.actions}>
          <Button
            label={c.status === 'open' ? tx('Review Requests', 'अनुरोधहरू हेर्नुहोस्') : tx('View Details', 'विवरण हेर्नुहोस्')}
            variant="soft"
            size="sm"
            onPress={() => handleReview(c)}
          />
          {c.status === 'open' ? (
            <Button
              label={editingId === c.id ? tx('Close', 'बन्द') : tx('Edit', 'सम्पादन')}
              variant="outline"
              size="sm"
              onPress={() => (editingId === c.id ? setEditingId('') : startEdit(c))}
            />
          ) : null}
          {c.status === 'open' || adminState === 'yes' ? (
            <Button
              label={
                busyId === c.id
                  ? tx('Updating…', 'अपडेट हुँदैछ…')
                  : c.status === 'open'
                    ? tx('Cancel', 'रद्द')
                    : tx('Delete', 'मेटाउनुहोस्')
              }
              variant="danger"
              size="sm"
              loading={busyId === c.id}
              onPress={() => void handleCancelOrDelete(c)}
            />
          ) : null}
        </View>

        {editingId === c.id ? (
          <View style={[styles.editPanel, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.editTitle, { color: colors.text }]}>{tx('New start time', 'नयाँ सुरु समय')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {editDays.map((key, index) => {
                const active = key === editDayKey;
                const day = new Date(key);
                const label =
                  index === 0
                    ? tx('Today', 'आज')
                    : index === 1
                      ? tx('Tomorrow', 'भोलि')
                      : day.toLocaleDateString('en-NP', { weekday: 'short', day: 'numeric', month: 'short' });
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.chip, active && { backgroundColor: colors.primary }]}
                    onPress={() => setEditDayKey(key)}
                  >
                    <Text style={[styles.chipText, { color: active ? colors.onPrimary : colors.text }]}>{label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.chipWrap}>
              {OPEN_HOURS.map((hour) => {
                const active = hour === editHour;
                const disabled = slotDate(editDayKey, hour).getTime() < Date.now() + MIN_LEAD_MS;
                return (
                  <Pressable
                    key={hour}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled }}
                    disabled={disabled}
                    style={[styles.chip, active && { backgroundColor: colors.primary }, disabled && styles.chipDisabled]}
                    onPress={() => setEditHour(hour)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? colors.onPrimary : disabled ? colors.textMuted : colors.text },
                      ]}
                    >
                      {slotDate(editDayKey, hour).toLocaleTimeString('en-NP', { hour: 'numeric', minute: '2-digit' })}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.editFields}>
              <Select
                label={tx('Skill', 'सीह')}
                value={editSkill}
                options={SKILLS.map((value) => ({
                  value,
                  label: tx(value, value === 'beginner' ? 'सुरुवाती' : value === 'intermediate' ? 'मध्यम' : 'पेशावर'),
                }))}
                onChange={(v) => setEditSkill(String(v))}
                style={styles.editSelect}
              />
              <Input
                label={tx('Players per side', 'प्रति टोली खेलाडी')}
                value={editPps}
                onChangeText={setEditPps}
                keyboardType="number-pad"
                maxLength={2}
                style={styles.editInput}
              />
            </View>
            <Input
              label={tx('Notes', 'नोट')}
              value={editNotes}
              onChangeText={setEditNotes}
              placeholder={tx('Optional note for opponents', 'प्रतिद्वन्द्वीको लागि वैकल्पिक नोट')}
              maxLength={200}
              multiline
            />
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {tx('The venue stays as it is. Only open challenges can be changed.', 'मैदान उही रहन्छ। खुला चुनौती मात्र परिवर्तन गर्न सकिन्छ।')}
            </Text>
            <View style={styles.actions}>
              <Button
                label={tx('Save changes', 'परिवर्तन सुरक्षित')}
                variant="primary"
                size="sm"
                loading={savingEdit}
                onPress={() => void handleSaveEdit(c)}
              />
              <Button
                label={tx('Cancel', 'रद्द')}
                variant="outline"
                size="sm"
                disabled={savingEdit}
                onPress={() => setEditingId('')}
              />
            </View>
          </View>
        ) : null}
      </Card>
    ),
    [
      colors.text,
      colors.textSecondary,
      colors.textMuted,
      colors.onPrimary,
      colors.primary,
      colors.surfaceAlt,
      colors.border,
      sports,
      statusLabel,
      tx,
      userLocation,
      busyId,
      adminState,
      handleReview,
      handleCancelOrDelete,
      startEdit,
      handleSaveEdit,
      editingId,
      editDays,
      editDayKey,
      editHour,
      editPps,
      editSkill,
      editNotes,
      savingEdit,
    ],
  );

  const listHeader = (
    <View>
      <Input
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={tx('Search team or ground...', 'टोली वा मैदान खोज्नुहोस्...')}
        leftIcon="search-outline"
        rightIcon={searchQuery ? 'close-circle' : undefined}
        onRightIconPress={searchQuery ? () => setSearchQuery('') : undefined}
        rightIconAccessibilityLabel="Clear search"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={styles.searchField}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        <Select
          label={tx('Status', 'स्थिति')}
          style={styles.selectStatus}
          value={statusFilter}
          options={[
            { value: 'all', label: tx('All', 'सबै') },
            { value: 'open', label: tx('Open', 'खुला') },
            { value: 'confirmed', label: tx('Confirmed', 'पुष्टि') },
            { value: 'cancelled', label: tx('Cancelled', 'रद्द') },
          ]}
          onChange={(v) => setStatusFilter(v as FilterTab)}
        />
      </ScrollView>
    </View>
  );

  const header = (
    <ScreenHeader
      title={adminState === 'yes' ? tx('Moderate Challenges', 'चुनौती मध्यस्थता') : tx('Manage Challenges', 'चुनौती व्यवस्थापन')}
      left={
        <IconButton
          icon="chevron-back"
          onPress={navigation.goBack}
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
        />
      }
      right={
        <IconButton
          icon="add-circle-outline"
          onPress={() => navigation.navigate('NewChallenge')}
          accessibilityLabel={tx('Post new challenge', 'नयाँ चुनौती पोस्ट गर्नुहोस्')}
        />
      }
    />
  );

  return (
    <Screen header={header} scroll={false}>
      {!isOnline ? (
        <View style={[styles.offlineBar, { backgroundColor: colors.warningSoft }]}>
          <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '700' }} accessibilityRole="alert">
            {tx('Offline — showing the latest loaded challenges.', 'अफलाइन — भर्खर लोड भएका चुनौती देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      <VirtualizedList<ChallengeRow>
        data={filtered}
        loading={loading}
        error={error}
        keyOf={(c) => c.id}
        renderItem={renderItem}
        extraData={`${busyId}:${editingId}:${editDayKey}:${editHour}:${savingEdit}`}
        numColumns={columns}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={styles.listContent}
        refreshing={refreshing}
        onRefresh={() => void loadChallenges(true)}
        refreshTintColor={colors.accent}
        skeleton={3}
        skeletonVariant="card"
        onRetry={() => void loadChallenges(false)}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <EmptyState
            emoji="⚔️"
            title={searchQuery ? tx('No matching challenges', 'कुनै मिल्ने चुनौती छैन') : tx('No challenges found', 'कुनै चुनौती भेटिएन')}
            subtitle={
              searchQuery
                ? tx('Try adjusting your search or filter.', 'आफ्नो खोज वा फिल्टर मिलाएर हेर्नुहोस्।')
                : tx('Post an open challenge to find opponents.', 'प्रतिद्वन्द्वी खोज्न खुला चुनौती पोस्ट गर्नुहोस्।')
            }
            actions={
              <Button
                label={tx('Post Challenge', 'चुनौती पोस्ट')}
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('NewChallenge')}
              />
            }
          />
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 15, fontWeight: 'bold', flex: 1 },
  searchField: { marginBottom: 10 },
  filterRow: { gap: 8, paddingBottom: 12 },
  selectStatus: { width: control.selectRowWidth, marginBottom: 0 },
  card: { padding: 14, marginBottom: 10 },
  listContent: { paddingHorizontal: 16, paddingBottom: 24 },
  columnWrapper: { gap: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 12, marginTop: 4 },
  notes: { fontSize: 11.5, marginTop: 4, fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  editPanel: {
    marginTop: 12,
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: 8,
  },
  editTitle: { fontSize: 12.5, fontWeight: '800' },
  editFields: { flexDirection: 'row', gap: 10 },
  editSelect: { flex: 1, marginBottom: 0 },
  editInput: { flex: 1 },
  chipRow: { gap: 6, paddingVertical: 2 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: 'rgba(128,128,128,0.25)',
  },
  chipDisabled: { opacity: 0.4 },
  chipText: { fontSize: 12, fontWeight: '700' },
  offlineBar: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    padding: 10,
    borderRadius: radii.md2,
  },
});
