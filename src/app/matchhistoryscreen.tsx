import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { z } from 'zod';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Avatar, ErrorState } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { screenColumn } from '@/lib/responsive';
import { useSports, sportName } from '@/lib/sports';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { friendlyError } from '@/lib/errors';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

type MatchHistoryItem = {
  id: string;
  sport_id: number;
  starts_at: string;
  ground_name: string;
  ground_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  status: string;
  team_a_id: string;
  team_a_name: string;
  team_b_id: string;
  team_b_name: string;
  a_score: number | null;
  b_score: number | null;
  winner: string | null;
  my_result?: 'won' | 'lost' | 'draw' | 'cancelled' | null;
};

export default function MatchHistoryScreen() {
  const router = useRouter();
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const { sports } = useSports();
  const { location: userLocation } = useLiveUserLocation(true);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchHistoryItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSport, setSelectedSport] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'cancelled'>('all');

  const fetchMatches = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setErrorMsg(null);
    if (!isSupabaseConfigured) {
      setLoading(false);
      setRefreshing(false);
      setErrorMsg('Match history is temporarily unavailable.');
      return;
    }
    try {
      let items: MatchHistoryItem[] = [];

      if (!teamId) {
        const [{ data: playedData, error: playedErr }, { data: cancelledData }] = await Promise.all([
          supabase.rpc('list_my_matches', { p_tab: 'played', p_limit: 50, p_offset: 0 }),
          supabase.rpc('list_my_matches', { p_tab: 'cancelled', p_limit: 25, p_offset: 0 }),
        ]);

        if (playedErr) throw playedErr;

        const merged = [
          ...(Array.isArray(playedData) ? playedData : []),
          ...(Array.isArray(cancelledData) ? cancelledData : []),
        ];

        const seen = new Set<string>();
        const unique = merged.filter((m: any) => {
          const id = m.match_id || m.id;
          if (!id || seen.has(id)) return false;
          seen.add(id);
          return true;
        });

        const matchIds = unique.map((m: any) => m.match_id || m.id).filter(Boolean);
        const geoByMatch = new Map<string, { ground_id: string | null; lat: number | null; lng: number | null }>();
        if (matchIds.length > 0) {
          const { data: geoRows } = await supabase
            .from('matches')
            .select('id, lat, lng, challenge:challenges(ground_id, lat, lng)')
            .in('id', matchIds);
          for (const g of (geoRows ?? []) as any[]) {
            const ch = Array.isArray(g.challenge) ? g.challenge[0] : g.challenge;
            geoByMatch.set(g.id, {
              ground_id: ch?.ground_id ?? null,
              lat: g.lat != null ? Number(g.lat) : ch?.lat != null ? Number(ch.lat) : null,
              lng: g.lng != null ? Number(g.lng) : ch?.lng != null ? Number(ch.lng) : null,
            });
          }
        }

        items = unique.map((m: any) => {
          const id = m.match_id || m.id;
          const geo = geoByMatch.get(id);
          return {
            id,
            sport_id: m.sport_id || 1,
            starts_at: m.starts_at,
            ground_name: m.ground_name || 'Ground',
            ground_id: geo?.ground_id ?? null,
            lat: geo?.lat ?? null,
            lng: geo?.lng ?? null,
            status: m.status || 'completed',
            team_a_id: m.my_team_id || '',
            team_a_name: m.my_team_name || 'My Team',
            team_b_id: m.opponent_team_id || '',
            team_b_name: m.opponent_name || 'Opponent',
            a_score: m.my_score ?? null,
            b_score: m.opponent_score ?? null,
            winner: m.result === 'won' ? 'team_a' : m.result === 'lost' ? 'team_b' : m.result,
            my_result: m.status === 'cancelled' ? 'cancelled' : m.result,
          };
        });
        items.sort((a, b) => b.starts_at.localeCompare(a.starts_at));
      }

      if (teamId) {
        if (!z.uuid().safeParse(teamId).success) throw new Error('Invalid team.');
        const { data: directMatches, error: directErr } = await supabase
          .from('matches')
          .select(`
            id,
            sport_id,
            starts_at,
            ground_name,
            lat,
            lng,
            status,
            team_a,
            team_b,
            challenge:challenges(ground_id, lat, lng),
            team_a_rel:teams!matches_team_a_fkey(id, name),
            team_b_rel:teams!matches_team_b_fkey(id, name),
            match_results(a_primary, b_primary, winner, status)
          `)
          .or(`team_a.eq.${teamId},team_b.eq.${teamId}`)
          .in('status', ['completed', 'cancelled', 'disputed', 'awaiting_result'])
          .order('starts_at', { ascending: false })
          .limit(50);

        if (directErr) throw directErr;
        if (Array.isArray(directMatches)) {
          items = directMatches.map((m: any) => {
            const res = Array.isArray(m.match_results) ? m.match_results[0] : m.match_results;
            const confirmed = res?.status === 'confirmed';
            const winner = confirmed ? res.winner : null;
            const teamA = Array.isArray(m.team_a_rel) ? m.team_a_rel[0] : m.team_a_rel;
            const teamB = Array.isArray(m.team_b_rel) ? m.team_b_rel[0] : m.team_b_rel;
            const ch = Array.isArray(m.challenge) ? m.challenge[0] : m.challenge;
            return {
              id: m.id,
              sport_id: m.sport_id,
              starts_at: m.starts_at,
              ground_name: m.ground_name,
              ground_id: ch?.ground_id ?? null,
              lat: m.lat != null ? Number(m.lat) : ch?.lat != null ? Number(ch.lat) : null,
              lng: m.lng != null ? Number(m.lng) : ch?.lng != null ? Number(ch.lng) : null,
              status: m.status,
              team_a_id: m.team_a,
              team_a_name: teamA?.name || 'Team A',
              team_b_id: m.team_b,
              team_b_name: teamB?.name || 'Team B',
              a_score: confirmed ? res.a_primary ?? null : null,
              b_score: confirmed ? res.b_primary ?? null : null,
              winner,
              my_result: m.status === 'cancelled' ? 'cancelled' : winner === 'draw' ? 'draw' : winner === 'team_a' || winner === 'team_b' ? ((winner === 'team_a') === (m.team_a === teamId) ? 'won' : 'lost') : null,
            };
          });
        }
      }

      setMatches(items);
    } catch (err) {
      setMatches([]);
      setErrorMsg(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [teamId]);

  useFocusEffect(useCallback(() => {
    void fetchMatches(false);
  }, [fetchMatches]));

  const onRefresh = useCallback(() => {
    void fetchMatches(true);
  }, [fetchMatches]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (selectedSport !== 'all' && m.sport_id !== selectedSport) return false;
      if (statusFilter === 'completed' && m.status !== 'completed') return false;
      if (statusFilter === 'cancelled' && m.status !== 'cancelled') return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesTeams =
          m.team_a_name.toLowerCase().includes(query) ||
          m.team_b_name.toLowerCase().includes(query);
        const matchesGround = m.ground_name.toLowerCase().includes(query);
        if (!matchesTeams && !matchesGround) return false;
      }
      return true;
    });
  }, [matches, selectedSport, statusFilter, searchQuery]);

  const summary = useMemo(() => {
    const completed = matches.filter((m) => m.status === 'completed');
    const wins = completed.filter((m) => m.my_result === 'won').length;
    const losses = completed.filter((m) => m.my_result === 'lost').length;
    const draws = completed.filter((m) => m.my_result === 'draw').length;
    return { total: matches.length, completed: completed.length, wins, losses, draws };
  }, [matches]);

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const formatTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <Screen
      header={
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Match History</Text>
            <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>
              {summary.completed} completed · {summary.wins}W {summary.losses}L {summary.draws}D
            </Text>
          </View>
        </View>
      }
    >
      <ScrollView
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        <View style={[styles.searchContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search team or venue..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.filterSection}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {(['all', 'completed', 'cancelled'] as const).map((key) => {
              const active = statusFilter === key;
              const label = key === 'all' ? 'All Matches' : key === 'completed' ? 'Completed' : 'Cancelled';
              return (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.chip,
                    active
                      ? { backgroundColor: colors.accent }
                      : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
                  ]}
                  onPress={() => setStatusFilter(key)}
                >
                  <Text style={[styles.chipText, { color: active ? colors.onPrimary : colors.textSecondary }]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {sports.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportFilterRow}>
              <TouchableOpacity
                style={[
                  styles.sportChip,
                  selectedSport === 'all'
                    ? { backgroundColor: colors.primary, borderColor: colors.primary }
                    : { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
                onPress={() => setSelectedSport('all')}
              >
                <Text style={[styles.sportChipText, { color: selectedSport === 'all' ? colors.onPrimary : colors.textMuted }]}>
                  All Sports
                </Text>
              </TouchableOpacity>
              {sports.map((sp) => (
                <TouchableOpacity
                  key={sp.id}
                  style={[
                    styles.sportChip,
                    selectedSport === sp.id
                      ? { backgroundColor: colors.primary, borderColor: colors.primary }
                      : { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                  onPress={() => setSelectedSport(sp.id)}
                >
                  <Text style={[styles.sportChipText, { color: selectedSport === sp.id ? colors.onPrimary : colors.textMuted }]}>
                    {sp.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ListSkeleton rows={3} />
          </View>
        ) : errorMsg ? (
          <ErrorState message={errorMsg} onRetry={() => void fetchMatches(false)} />
        ) : filteredMatches.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="time-outline" size={48} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No Match Records Found</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
              {searchQuery || selectedSport !== 'all' || statusFilter !== 'all'
                ? 'Try adjusting your filters or search query.'
                : 'Completed and verified match scores will appear here.'}
            </Text>
          </View>
        ) : (
          filteredMatches.map((item) => {
            const isCancelled = item.status === 'cancelled';
            const hasScores = item.a_score !== null && item.b_score !== null;

            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.85}
                style={[
                  styles.matchCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                onPress={() => navigation.navigate('MatchDetails', { id: item.id })}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.metaRow}>
                    <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
                    <Text style={[styles.dateText, { color: colors.textMuted }]}>
                      {formatDate(item.starts_at)} · {formatTime(item.starts_at)}
                    </Text>
                  </View>
                  <View style={styles.statusBadgeRow}>
                    <Text style={[styles.sportTag, { color: colors.accent }]}>
                      {sportName(sports, item.sport_id)}
                    </Text>
                    {isCancelled ? (
                      <View style={[styles.resultPill, { backgroundColor: colors.surfaceAlt }]}>
                        <Text style={[styles.resultPillText, { color: colors.textMuted }]}>Cancelled</Text>
                      </View>
                    ) : item.my_result === 'won' ? (
                      <View style={[styles.resultPill, { backgroundColor: '#10b98122' }]}>
                        <Text style={[styles.resultPillText, { color: '#10b981' }]}>Victory</Text>
                      </View>
                    ) : item.my_result === 'lost' ? (
                      <View style={[styles.resultPill, { backgroundColor: '#ef444422' }]}>
                        <Text style={[styles.resultPillText, { color: '#ef4444' }]}>Defeat</Text>
                      </View>
                    ) : item.my_result === 'draw' ? (
                      <View style={[styles.resultPill, { backgroundColor: '#f59e0b22' }]}>
                        <Text style={[styles.resultPillText, { color: '#f59e0b' }]}>Draw</Text>
                      </View>
                    ) : (
                      <View style={[styles.resultPill, { backgroundColor: colors.surfaceAlt }]}>
                        <Text style={[styles.resultPillText, { color: colors.textSecondary }]}>
                          {item.status}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                <View style={styles.scoreboardRow}>
                  <TouchableOpacity
                    style={styles.teamCol}
                    disabled={!item.team_a_id}
                    onPress={() => { if (item.team_a_id) navigation.navigate('TeamProfileDetail', { id: item.team_a_id }); }}
                  >
                    <Avatar name={item.team_a_name} size="sm" />
                    <Text
                      style={[
                        styles.teamName,
                        { color: colors.text },
                        item.winner === 'team_a' && styles.winnerText,
                      ]}
                      numberOfLines={1}
                    >
                      {item.team_a_name}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.scoreCol}>
                    {hasScores ? (
                      <View style={styles.scoreBox}>
                        <Text style={[styles.scoreNum, { color: colors.text }]}>{item.a_score}</Text>
                        <Text style={[styles.scoreDivider, { color: colors.textMuted }]}>-</Text>
                        <Text style={[styles.scoreNum, { color: colors.text }]}>{item.b_score}</Text>
                      </View>
                    ) : (
                      <Text style={[styles.scorePending, { color: colors.textMuted }]}>vs</Text>
                    )}
                    <Text style={[styles.venueText, { color: colors.textMuted }]} numberOfLines={1}>
                      {item.ground_name}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[styles.teamCol, styles.teamColRight]}
                    disabled={!item.team_b_id}
                    onPress={() => { if (item.team_b_id) navigation.navigate('TeamProfileDetail', { id: item.team_b_id }); }}
                  >
                    <Text
                      style={[
                        styles.teamName,
                        { color: colors.text, textAlign: 'right' },
                        item.winner === 'team_b' && styles.winnerText,
                      ]}
                      numberOfLines={1}
                    >
                      {item.team_b_name}
                    </Text>
                    <Avatar name={item.team_b_name} size="sm" />
                  </TouchableOpacity>
                </View>

                <GroundLocationActions
                  groundId={item.ground_id}
                  groundName={item.ground_name}
                  lat={item.lat}
                  lng={item.lng}
                  userLocation={userLocation}
                  compact
                  hideTitle
                />
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 13,
  },
  filterSection: {
    marginBottom: 16,
  },
  filterRow: {
    gap: 8,
    paddingBottom: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sportFilterRow: {
    gap: 6,
    paddingTop: 4,
  },
  sportChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  sportChipText: {
    fontSize: 11,
    fontWeight: '500',
  },
  loadingContainer: {
    paddingTop: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 8,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 280,
  },
  matchCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#8882',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateText: {
    fontSize: 11,
  },
  statusBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sportTag: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  resultPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  resultPillText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  scoreboardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  teamCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  teamColRight: {
    justifyContent: 'flex-end',
  },
  teamName: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  winnerText: {
    fontWeight: '800',
  },
  scoreCol: {
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  scoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scoreNum: {
    fontSize: 20,
    fontWeight: '900',
  },
  scoreDivider: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  scorePending: {
    fontSize: 14,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  venueText: {
    fontSize: 10,
    marginTop: 2,
    maxWidth: 100,
  },
});
