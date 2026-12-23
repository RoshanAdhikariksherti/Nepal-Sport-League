import React, { useState, useMemo, useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { z } from 'zod';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';
import {
  Screen,
  ScreenHeader,
  IconButton,
  Input,
  Chip,
  Select,
  Card,
  Avatar,
  StatusPill,
  EmptyState,
  ErrorState,
  VirtualizedList,
} from '@/components/ui';
import { screenColumn } from '@/lib/responsive';
import { useSports, sportName } from '@/lib/sports';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { friendlyError } from '@/lib/errors';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useLanguage } from '@/lib/i18n';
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
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const navigation = useAppNavigation();
  const { colors, spacing, fontSize, fontWeight } = useTheme();
  const { sports } = useSports();
  const { location: userLocation } = useLiveUserLocation(true);
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );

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
      setErrorMsg(tx('Match history is temporarily unavailable.', 'खेल इतिहास अस्थायी रूपमा अनुपलब्ध छ।'));
      return;
    }
    try {
      let items: MatchHistoryItem[] = [];

      if (!teamId) {
        const [{ data: playedData, error: playedErr }, { data: cancelledData }] = await Promise.all([
          cachedRpc('list_my_matches', { p_tab: 'played', p_limit: 50, p_offset: 0 }, 12000),
          cachedRpc('list_my_matches', { p_tab: 'cancelled', p_limit: 25, p_offset: 0 }, 12000),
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
  }, [teamId, tx]);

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

  const formatDate = useCallback((dateStr: string) => {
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
  }, []);

  const formatTime = useCallback((dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    } catch {
      return '';
    }
  }, []);

  const openDetails = useCallback((id: string) => {
    navigation.navigate('MatchDetails', { id });
  }, [navigation]);

  const openTeam = useCallback((id: string) => {
    navigation.navigate('TeamProfileDetail', { id });
  }, [navigation]);

  const styles = useMemo(() => StyleSheet.create({
    content: {
      paddingTop: spacing.md,
      paddingBottom: spacing.xxxl,
    },
    filterBlock: {
      gap: spacing.sm,
      marginBottom: spacing.base,
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.sm,
    },
    searchInput: { flex: 1 },
    chipScroll: { paddingVertical: spacing.xs },
    chipRow: { gap: spacing.sm, paddingRight: spacing.base },
    sportFilterRow: { paddingTop: spacing.xs },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    matchCard: {
      marginBottom: spacing.md,
    },
    cardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.md,
      paddingBottom: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    dateText: {
      color: colors.textMuted,
      fontSize: fontSize.caption,
    },
    statusBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    sportTag: {
      color: colors.accent,
      fontSize: fontSize.caption,
      fontWeight: fontWeight.bold,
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
      gap: spacing.sm,
    },
    teamColRight: {
      justifyContent: 'flex-end',
    },
    teamName: {
      color: colors.text,
      fontSize: fontSize.note,
      fontWeight: fontWeight.semibold,
      flexShrink: 1,
    },
    teamNameRight: {
      textAlign: 'right',
    },
    winnerText: {
      fontWeight: fontWeight.extrabold,
    },
    scoreCol: {
      alignItems: 'center',
      paddingHorizontal: spacing.md,
    },
    scoreBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    scoreNum: {
      color: colors.text,
      fontSize: fontSize.h3,
      fontWeight: fontWeight.extrabold,
    },
    scoreDivider: {
      color: colors.textMuted,
      fontSize: fontSize.h3,
      fontWeight: fontWeight.bold,
    },
    scorePending: {
      color: colors.textMuted,
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
      textTransform: 'uppercase',
    },
    venueText: {
      color: colors.textMuted,
      fontSize: fontSize.label,
      marginTop: spacing.xs,
      maxWidth: 100,
    },
  }), [colors, spacing, fontSize, fontWeight]);

  const renderItem = useCallback((item: MatchHistoryItem) => {
    const isCancelled = item.status === 'cancelled';
    const hasScores = item.a_score !== null && item.b_score !== null;
    const resultTone = isCancelled
      ? 'muted'
      : item.my_result === 'won'
        ? 'success'
        : item.my_result === 'lost'
          ? 'danger'
          : item.my_result === 'draw'
            ? 'warn'
            : 'muted';
    const resultLabel = isCancelled
      ? tx('Cancelled', 'रद्द')
      : item.my_result === 'won'
        ? tx('Victory', 'विजय')
        : item.my_result === 'lost'
          ? tx('Defeat', 'पराजय')
          : item.my_result === 'draw'
            ? tx('Draw', 'बराबरी')
            : item.status;

    return (
      <Card style={styles.matchCard} onPress={() => openDetails(item.id)}>
        <View style={styles.cardHeader}>
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
            <Text style={styles.dateText}>
              {formatDate(item.starts_at)} · {formatTime(item.starts_at)}
            </Text>
          </View>
          <View style={styles.statusBadgeRow}>
            <Text style={styles.sportTag}>{sportName(sports, item.sport_id)}</Text>
            <StatusPill label={resultLabel} tone={resultTone} />
          </View>
        </View>

        <View style={styles.scoreboardRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx('Open team {name}', '{name} टोली हेर्नुहोस्').replace('{name}', item.team_a_name)}
            disabled={!item.team_a_id}
            onPress={() => { if (item.team_a_id) openTeam(item.team_a_id); }}
            style={styles.teamCol}
          >
            <Avatar name={item.team_a_name} size="sm" />
            <Text
              style={[styles.teamName, item.winner === 'team_a' && styles.winnerText]}
              numberOfLines={2}
            >
              {item.team_a_name}
            </Text>
          </Pressable>

          <View style={styles.scoreCol}>
            {hasScores ? (
              <View style={styles.scoreBox}>
                <Text style={styles.scoreNum}>{item.a_score}</Text>
                <Text style={styles.scoreDivider}>-</Text>
                <Text style={styles.scoreNum}>{item.b_score}</Text>
              </View>
            ) : (
              <Text style={styles.scorePending}>{tx('vs', 'बनाम')}</Text>
            )}
            <Text style={styles.venueText} numberOfLines={2}>
              {item.ground_name}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx('Open team {name}', '{name} टोली हेर्नुहोस्').replace('{name}', item.team_b_name)}
            disabled={!item.team_b_id}
            onPress={() => { if (item.team_b_id) openTeam(item.team_b_id); }}
            style={[styles.teamCol, styles.teamColRight]}
          >
            <Text
              style={[
                styles.teamName,
                styles.teamNameRight,
                item.winner === 'team_b' && styles.winnerText,
              ]}
              numberOfLines={2}
            >
              {item.team_b_name}
            </Text>
            <Avatar name={item.team_b_name} size="sm" />
          </Pressable>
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
      </Card>
    );
  }, [styles, colors.textMuted, sports, tx, formatDate, formatTime, openDetails, openTeam, userLocation]);

  const listHeader = useMemo(() => (
    <View style={styles.filterBlock}>
      <View style={styles.searchRow}>
        <Input
          style={styles.searchInput}
          leftIcon="search-outline"
          placeholder={tx('Search team or venue...', 'टोली वा स्थल खोज्नुहोस्...')}
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {searchQuery.length > 0 ? (
          <IconButton
            icon="close-circle"
            size="sm"
            accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')}
            onPress={() => setSearchQuery('')}
          />
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={styles.chipRow}
      >
        {(['all', 'completed', 'cancelled'] as const).map((key) => {
          const active = statusFilter === key;
          const label = key === 'all'
            ? tx('All Matches', 'सबै खेलहरू')
            : key === 'completed'
              ? tx('Completed', 'सम्पन्न')
              : tx('Cancelled', 'रद्द');
          return (
            <Chip
              key={key}
              label={label}
              selected={active}
              onPress={() => setStatusFilter(key)}
            />
          );
        })}
      </ScrollView>

      {sports.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sportFilterRow}
        >
          <Select
            label={tx('Sport', 'खेल')}
            style={styles.dropdownItem}
            value={String(selectedSport)}
            options={[
              { value: 'all', label: tx('All Sports', 'सबै खेलहरू') },
              ...sports.map((sp) => ({ value: String(sp.id), label: sp.name })),
            ]}
            onChange={(v) => setSelectedSport(v === 'all' ? 'all' : Number(v))}
            placeholder={tx('All Sports', 'सबै खेलहरू')}
            searchable
          />
        </ScrollView>
      ) : null}
    </View>
  ), [styles, searchQuery, statusFilter, selectedSport, sports, tx]);

  const listEmpty = useMemo(() => {
    if (errorMsg) {
      return <ErrorState message={errorMsg} onRetry={() => void fetchMatches(false)} />;
    }
    return (
      <EmptyState
        emoji="⏱️"
        title={tx('No Match Records Found', 'कुनै खेल रेकर्ड भेटिएन')}
        subtitle={searchQuery || selectedSport !== 'all' || statusFilter !== 'all'
          ? tx('Try adjusting your filters or search query.', 'आफ्नो फिल्टर वा खोज समायोजन गर्नुहोस्।')
          : tx('Completed and verified match scores will appear here.', 'सम्पन्न र प्रमाणित खेल नतिजा यहाँ देखा पर्नेछ।')}
      />
    );
  }, [errorMsg, searchQuery, selectedSport, statusFilter, tx, fetchMatches]);

  const keyOf = useCallback((item: MatchHistoryItem) => item.id, []);
  const contentContainerStyle = useMemo(
    () => [styles.content, screenColumn],
    [styles.content],
  );

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Match History', 'खेल इतिहास')}
          subtitle={tx(
            `${summary.completed} completed · ${summary.wins}W ${summary.losses}L ${summary.draws}D`,
            `${summary.completed} सम्पन्न · ${summary.wins}जि ${summary.losses}हा ${summary.draws}ब`,
          )}
          left={<IconButton icon="arrow-back" accessibilityLabel={tx('Back', 'पछाडि')} onPress={() => navigation.goBack('/(tabs)/home')} />}
        />
      }
    >
      <VirtualizedList<MatchHistoryItem>
        style={{ flex: 1 }}
        data={filteredMatches}
        loading={loading}
        error={null}
        keyOf={keyOf}
        renderItem={renderItem}
        extraData={{ searchQuery, selectedSport, statusFilter }}
        contentContainerStyle={contentContainerStyle}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        skeleton={3}
        skeletonVariant="card"
        refreshing={refreshing}
        onRefresh={onRefresh}
        refreshTintColor={colors.accent}
      />
    </Screen>
  );
}
