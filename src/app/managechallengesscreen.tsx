import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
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
      const isAdminDelete = adminState === 'yes' && c.status !== 'open';
      const ok = await showConfirm({
        title: isAdminDelete
          ? tx('Remove challenge?', 'चुनौती हटाउने?')
          : tx('Cancel open challenge?', 'खुला चुनौती रद्द गर्ने?'),
        message: isAdminDelete
          ? tx('This removes the challenge record permanently.', 'यसले चुनौती रेकर्ड स्थायी रूपमा हटाउँछ।')
          : tx(
              `${c.team_name} challenge at ${c.ground_name} will be cancelled.`,
              `${c.ground_name} मा ${c.team_name} को चुनौती रद्द हुनेछ।`,
            ),
        cancelText: tx('Keep', 'राख्नुहोस्'),
        confirmText: isAdminDelete ? tx('Delete', 'मेटाउनुहोस्') : tx('Cancel Challenge', 'चुनौती रद्द'),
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
    [adminState, toast, tx],
  );

  const handleReview = useCallback(
    (c: ChallengeRow) => {
      router.navigate({ pathname: '/challengedetailscreen', params: { id: c.id } });
    },
    [router],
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
      </Card>
    ),
    [
      colors.text,
      colors.textSecondary,
      colors.textMuted,
      sports,
      statusLabel,
      tx,
      userLocation,
      busyId,
      adminState,
      handleReview,
      handleCancelOrDelete,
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
        extraData={busyId}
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
  offlineBar: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    padding: 10,
    borderRadius: radii.md2,
  },
});
