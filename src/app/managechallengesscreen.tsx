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
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, EmptyState, Pill, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useSports, sportName } from '@/lib/sports';
import { friendlyError } from '@/lib/errors';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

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
  const { location: userLocation } = useLiveUserLocation(true);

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
        .select('id, team_id, sport_id, ground_id, ground_name, lat, lng, starts_at, players_per_side, skill, notes, status, team:teams(name)')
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
          team_name: teamRel?.name ?? 'Team',
          sport_id: c.sport_id,
          ground_id: c.ground_id ?? null,
          ground_name: c.ground_name ?? 'Ground',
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
  }, [adminState, toast]);

  useFocusEffect(useCallback(() => {
    void loadChallenges(false);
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
      isAdminDelete ? 'Remove challenge?' : 'Cancel open challenge?',
      isAdminDelete
        ? 'This removes the challenge record permanently.'
        : `${c.team_name} challenge at ${c.ground_name} will be cancelled.`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: isAdminDelete ? 'Delete' : 'Cancel Challenge',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusyId(c.id);
              try {
                if (c.status === 'open') {
                  const { error } = await supabase.rpc('cancel_challenge', { p_challenge_id: c.id });
                  if (error) {
                    if (adminState === 'yes') {
                      const { error: delErr } = await supabase.from('challenges').delete().eq('id', c.id);
                      if (delErr) throw delErr;
                      setChallenges((prev) => prev.filter((item) => item.id !== c.id));
                      toast.success('Challenge deleted.');
                      return;
                    }
                    throw error;
                  }
                  setChallenges((prev) =>
                    prev.map((item) => (item.id === c.id ? { ...item, status: 'cancelled' } : item)),
                  );
                  toast.success('Challenge cancelled.');
                } else {
                  const { error: delErr } = await supabase.from('challenges').delete().eq('id', c.id);
                  if (delErr) throw delErr;
                  setChallenges((prev) => prev.filter((item) => item.id !== c.id));
                  toast.success('Challenge removed.');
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
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: colors.text }]}>
        {adminState === 'yes' ? 'Moderate Challenges' : 'Manage Challenges'}
      </Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Post new challenge"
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
            placeholder="Search team or ground..."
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
          {(['all', 'open', 'confirmed', 'cancelled'] as const).map((tab) => {
            const active = statusFilter === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.accent : colors.surface,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
                onPress={() => setStatusFilter(tab)}
              >
                <Text style={{ color: active ? colors.onPrimary : colors.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' }}>
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading ? (
          <ListSkeleton rows={3} />
        ) : filtered.length > 0 ? (
          filtered.map((c) => (
            <Card key={c.id} style={styles.card}>
              <View style={styles.topRow}>
                <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                  {c.team_name} · {sportName(sports, c.sport_id)}
                </Text>
                <Pill
                  label={c.status}
                  variant={c.status === 'open' ? 'success' : c.status === 'confirmed' ? 'info' : 'muted'}
                />
              </View>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {new Date(c.starts_at).toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {c.players_per_side}-a-side · {c.skill}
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
                  label={c.status === 'open' ? 'Review Requests' : 'View Details'}
                  variant="soft"
                  size="sm"
                  onPress={() => router.navigate({ pathname: '/challengedetailscreen', params: { id: c.id } })}
                />
                {(c.status === 'open' || adminState === 'yes') ? (
                  <Button
                    label={busyId === c.id ? 'Updating…' : c.status === 'open' ? 'Cancel' : 'Delete'}
                    variant="danger"
                    size="sm"
                    loading={busyId === c.id}
                    onPress={() => handleCancelOrDelete(c)}
                  />
                ) : null}
              </View>
            </Card>
          ))
        ) : (
          <EmptyState
            emoji="⚔️"
            title={searchQuery ? 'No matching challenges' : 'No challenges found'}
            subtitle={searchQuery ? 'Try adjusting your search or filter.' : 'Post an open challenge to find opponents.'}
            actions={<Button label="Post Challenge" variant="primary" size="sm" onPress={() => navigation.navigate('NewChallenge')} />}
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
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  card: { padding: 14, marginBottom: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 12, marginTop: 4 },
  notes: { fontSize: 11.5, marginTop: 4, fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
});
