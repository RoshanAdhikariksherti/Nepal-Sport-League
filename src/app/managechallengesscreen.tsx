import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, EmptyState, Pill, Select, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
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
  const { location: userLocation } = useLiveUserLocation(true);
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const statusLabel = (status: string) =>
    tx(status, status === 'all' ? 'सबै' : status === 'open' ? 'खुला' : status === 'confirmed' ? 'पुष्टि' : status === 'cancelled' ? 'रद्द' : status);

  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadChallenges = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        setChallenges([]);
        return;
      }

      let query = supabase
        .from('challenges')
        .select('id, team_id, sport_id, ground_id, ground_name, lat, lng, starts_at, players_per_side, skill, notes, status, team:teams!challenges_team_id_fkey(name)')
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

      const { data, error } = await query;
      if (error) throw error;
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
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [adminState, toast, language]);

  useFocusEffect(useCallback(() => {
    let active = true;
    void loadChallenges(false);
    // Live: when challenge_requests change (new request, accept, decline), refetch
    // so the manage list reflects pending counts without manual refresh.
    let scheduled: ReturnType<typeof debounce> | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured) {
      scheduled = debounce(() => { if (active) void loadChallenges(false); }, 1200);
      channel = supabase
        .channel('manage-challenges')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'challenge_requests' }, () => { scheduled?.run(); })
        .subscribe(realtimeStatusLogger('manage-challenges'));
    }
    return () => {
      active = false;
      scheduled?.cancel();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [loadChallenges]));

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

  const handleCancelOrDelete = (c: ChallengeRow) => {
    const isAdminDelete = adminState === 'yes' && c.status !== 'open';
    Alert.alert(
      isAdminDelete ? tx('Remove challenge?', 'चुनौती हटाउने?') : tx('Cancel open challenge?', 'खुला चुनौती रद्द गर्ने?'),
      isAdminDelete
        ? tx('This removes the challenge record permanently.', 'यसले चुनौती रेकर्ड स्थायी रूपमा हटाउँछ।')
        : tx(`${c.team_name} challenge at ${c.ground_name} will be cancelled.`, `${c.ground_name} मा ${c.team_name} को चुनौती रद्द हुनेछ।`),
      [
        { text: tx('Keep', 'राख्नुहोस्'), style: 'cancel' },
        {
          text: isAdminDelete ? tx('Delete', 'मेटाउनुहोस्') : tx('Cancel Challenge', 'चुनौती रद्द'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusyId(c.id);
              try {
                if (c.status === 'open') {
                  const { error } = await supabase.rpc('cancel_challenge', { p_challenge_id: c.id });
                  if (error) throw error;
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
            })();
          },
        },
      ],
    );
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: colors.text }]}>
        {adminState === 'yes' ? tx('Moderate Challenges', 'चुनौती मध्यस्थता') : tx('Manage Challenges', 'चुनौती व्यवस्थापन')}
      </Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={tx('Post new challenge', 'नयाँ चुनौती पोस्ट गर्नुहोस्')}
        onPress={() => navigation.navigate('NewChallenge')}
      >
        <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  return (
    <Screen header={header}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadChallenges(true)} tintColor={colors.accent} />}
      >
        <View style={[styles.searchRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="search-outline" size={16} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder={tx('Search team or ground...', 'टोली वा मैदान खोज्नुहोस्...')}
            placeholderTextColor={colors.textPlaceholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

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

        {loading ? (
          <ListSkeleton rows={3} />
        ) : filtered.length > 0 ? (
          <View style={[styles.cardGrid, columns > 1 && styles.cardGridMulti]}>
          {filtered.map((c) => (
            <Card key={c.id} style={[styles.card, { width: columns > 1 ? '47%' : '100%' }]}>
              <View style={styles.topRow}>
                <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                  {c.team_name} · {sportName(sports, c.sport_id)}
                </Text>
                <Pill
                  label={statusLabel(c.status)}
                  variant={c.status === 'open' ? 'success' : c.status === 'confirmed' ? 'info' : 'muted'}
                />
              </View>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {new Date(c.starts_at).toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {c.players_per_side}{tx('-a-side', ' जना एकतर्फ')} · {c.skill}
              </Text>
              {c.notes ? <Text style={[styles.notes, { color: colors.textMuted }]}>{c.notes}</Text> : null}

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
                  onPress={() => router.navigate({ pathname: '/challengedetailscreen', params: { id: c.id } })}
                />
                {(c.status === 'open' || adminState === 'yes') ? (
                  <Button
                    label={busyId === c.id ? tx('Updating…', 'अपडेट हुँदैछ…') : c.status === 'open' ? tx('Cancel', 'रद्द') : tx('Delete', 'मेटाउनुहोस्')}
                    variant="danger"
                    size="sm"
                    loading={busyId === c.id}
                    onPress={() => handleCancelOrDelete(c)}
                  />
                ) : null}
              </View>
            </Card>
          ))}
          </View>
        ) : (
          <EmptyState
            emoji="⚔️"
            title={searchQuery ? tx('No matching challenges', 'कुनै मिल्ने चुनौती छैन') : tx('No challenges found', 'कुनै चुनौती भेटिएन')}
            subtitle={searchQuery ? tx('Try adjusting your search or filter.', 'आफ्नो खोज वा फिल्टर मिलाएर हेर्नुहोस्।') : tx('Post an open challenge to find opponents.', 'प्रतिद्वन्द्वी खोज्न खुला चुनौती पोस्ट गर्नुहोस्।')}
            actions={<Button label={tx('Post Challenge', 'चुनौती पोस्ट')} variant="primary" size="sm" onPress={() => navigation.navigate('NewChallenge')} />}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: 'bold' },
  cardTitle: { fontSize: 15, fontWeight: 'bold', flex: 1 },
  container: { flex: 1, paddingHorizontal: 16 },
  searchRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, height: 40, marginBottom: 10, gap: 8 },
  searchInput: { flex: 1, fontSize: 13 },
  filterRow: { gap: 8, paddingBottom: 12 },
  selectStatus: { width: 160, marginBottom: 0 },
  card: { padding: 14, marginBottom: 10 },
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cardGridMulti: { justifyContent: 'space-between' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 12, marginTop: 4 },
  notes: { fontSize: 11.5, marginTop: 4, fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
});
