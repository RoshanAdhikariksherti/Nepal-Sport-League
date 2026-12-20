import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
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
import { radii } from '@/theme/colors';
import { Button, EmptyState, ErrorState, Screen, Select } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { useSports, sportName } from '@/lib/sports';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { queryWithCache } from '@/lib/query-cache';
import { friendlyError } from '@/lib/errors';
import { useLanguage } from '@/lib/i18n';

type Tournament = {
  id: string;
  name: string;
  sport_id: number;
  description: string | null;
  starts_on: string;
  ends_on: string;
  registration_closes_at: string | null;
  status: string;
  teams_count: number;
  my_team_joined: boolean;
};

type StatusFilter = 'all' | 'upcoming' | 'active' | 'finished';

function extractVenueName(description?: string | null): string | null {
  if (!description) return null;
  const match = description.match(/Venue:\s*([^·—\n]+)/i);
  const name = match?.[1]?.trim();
  return name ? name : null;
}

export default function FindTournamentScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const router = useRouter();
  const adminState = usePlatformAdmin();
  const { sports } = useSports();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

  const [allTournaments, setAllTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sportFilter, setSportFilter] = useState<number | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
        headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        title: { fontSize: 18, fontWeight: 'bold' },
        searchBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface2,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.sm,
          paddingHorizontal: 10,
          paddingVertical: 7,
        },
        input: { flex: 1, fontSize: 13 },
        filterRow: { flexDirection: 'row', flexGrow: 0 },
        filterRowContent: { gap: 10, paddingRight: 16 },
        selectStatus: { width: 160, marginBottom: 0 },
        selectSport: { width: 160, marginBottom: 0 },
        container: { flex: 1, paddingHorizontal: 16 },
        tourCard: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          marginBottom: 10,
        },
        iconWrap: {
          width: 40,
          height: 40,
          borderRadius: 10,
          backgroundColor: colors.primaryLight,
          justifyContent: 'center',
          alignItems: 'center',
        },
        info: { flex: 1 },
        name: { fontSize: 14, fontWeight: 'bold' },
        meta: { fontSize: 11, marginTop: 2 },
        teams: { fontSize: 10, marginTop: 2 },
        createBtn: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
      }),
    [colors],
  );

  const fetchTournaments = useCallback(async (bypassCache = false) => {
    return queryWithCache(
      'tournaments:all',
      async () => {
        const { data: rows, error } = await supabase.rpc('list_leagues', {
          p_sport: null,
          p_status: null,
        });
        if (error) throw error;
        return (rows ?? []) as Tournament[];
      },
      { ttlMs: bypassCache ? 0 : 60_000, offlineFallback: true, staleWhileRevalidate: !bypassCache },
    );
  }, []);

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const data = await fetchTournaments(isRefresh);
        setAllTournaments(data);
      } catch (err) {
        setLoadError(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchTournaments],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const displayedTournaments = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return allTournaments
      .filter((row) => {
        if (statusFilter !== 'all' && row.status !== statusFilter) return false;
        if (sportFilter !== null && row.sport_id !== sportFilter) return false;
        if (
          needle &&
          !row.name.toLowerCase().includes(needle) &&
          !(row.description && row.description.toLowerCase().includes(needle))
        ) {
          return false;
        }
        return true;
      })
      .slice(0, 40);
  }, [allTournaments, query, statusFilter, sportFilter]);

  const joinLabel = (tour: Tournament) => {
    if (tour.my_team_joined) return tx('Joined', 'सामेल');
    if (tour.status === 'upcoming') return tx('Register', 'दर्ता गर्नुहोस्');
    return tour.status === 'active' ? tx('In progress', 'चलिरहेको') : tx('View', 'हेर्नुहोस्');
  };

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.titleRow}>
              {router.canGoBack() ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
                  <Ionicons name="chevron-back" size={24} color={colors.accent} />
                </TouchableOpacity>
              ) : null}
              <Text style={[styles.title, { color: colors.text }]}>{tx('Find Tournaments', 'प्रतियोगिता खोज्नुहोस्')}</Text>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Refresh tournaments"
                onPress={() => void load(true)}
              >
                <Ionicons name="refresh" size={20} color={colors.accent} />
              </TouchableOpacity>
              {adminState === 'yes' ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Manage tournaments"
                  onPress={() => navigation.navigate('ManageTournaments')}
                >
                  <Ionicons name="construct-outline" size={20} color={colors.accent} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              placeholder={tx('Search tournaments or venues...', 'प्रतियोगिता वा स्थल खोज्नुहोस्...')}
              value={query}
              onChangeText={setQuery}
              style={[styles.input, { color: colors.text }]}
              placeholderTextColor={colors.textMuted}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterRow}
            contentContainerStyle={styles.filterRowContent}
          >
            <Select
              label={tx('Status', 'स्थिति')}
              placeholder={tx('All', 'सबै')}
              style={styles.selectStatus}
              value={statusFilter}
              options={[
                { value: 'all', label: tx('All', 'सबै') },
                { value: 'upcoming', label: tx('Upcoming', 'आगामी') },
                { value: 'active', label: tx('Active', 'सक्रिय') },
                { value: 'finished', label: tx('Finished', 'सम्पन्न') },
              ]}
              onChange={(v) => setStatusFilter(v as StatusFilter)}
            />
            {sports.length > 0 ? (
              <Select
                label={tx('Sport', 'खेल')}
                placeholder={tx('All sports', 'सबै खेलहरू')}
                searchable
                style={styles.selectSport}
                value={sportFilter === null ? 'all' : String(sportFilter)}
                options={[
                  { value: 'all', label: tx('All sports', 'सबै खेलहरू') },
                  ...sports.map((sport) => ({ value: String(sport.id), label: sport.name })),
                ]}
                onChange={(v) => setSportFilter(v === 'all' ? null : Number(v))}
              />
            ) : null}
          </ScrollView>
        </View>
      }
    >
      {loading && allTournaments.length === 0 ? (
        <View style={styles.container}>
          <View style={styles.createBtn}>
            <Button label={tx('Create tournament', 'प्रतियोगिता बनाउनुहोस्')} variant="soft" size="sm" onPress={() => navigation.navigate('CreateTournament')} />
            <Button label={tx('League list', 'लिग सूची')} variant="outline" size="sm" onPress={() => navigation.navigate('LeagueList')} />
          </View>
          <ListSkeleton rows={3} />
        </View>
      ) : loadError && allTournaments.length === 0 ? (
        <View style={styles.container}>
          <ErrorState title={tx('Could not load tournaments', 'प्रतियोगिताहरू लोड गर्न सकिएन')} message={loadError} onRetry={() => void load()} />
        </View>
      ) : (
        <FlatList
          data={displayedTournaments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.accent} />
          }
          {...listPerfProps}
          ListHeaderComponent={
            <View style={styles.createBtn}>
              <Button label={tx('Create tournament', 'प्रतियोगिता बनाउनुहोस्')} variant="soft" size="sm" onPress={() => navigation.navigate('CreateTournament')} />
              <Button label={tx('League list', 'लिग सूची')} variant="outline" size="sm" onPress={() => navigation.navigate('LeagueList')} />
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              emoji="🏆"
              title={tx('No tournaments found', 'कुनै प्रतियोगिता भेटिएन')}
              subtitle={query || statusFilter !== 'all' || sportFilter !== null ? tx('Try adjusting your filters or search query.', 'आफ्नो फिल्टर वा खोज समायोजन गर्नुहोस्।') : tx('Check back soon, or create your own.', 'चाँडै फेरि हेर्नुहोस्, वा आफ्नै बनाउनुहोस्।')}
              actions={<Button label={tx('Create tournament', 'प्रतियोगिता बनाउनुहोस्')} variant="primary" size="sm" onPress={() => navigation.navigate('CreateTournament')} />}
            />
          }
          renderItem={({ item: tour }) => {
            const venue = extractVenueName(tour.description);
            return (
              <View key={tour.id} style={styles.tourCard}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Tournament ${tour.name}, starts ${new Date(tour.starts_on).toLocaleDateString()}`}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  onPress={() => navigation.navigate('TournamentDetails', { id: tour.id })}
                >
                  <View style={styles.iconWrap}>
                    <Ionicons name="trophy" size={24} color={colors.primary} />
                  </View>
                  <View style={styles.info}>
                    <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{tour.name}</Text>
                    <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>
                      {sportName(sports, tour.sport_id)} · {new Date(tour.starts_on).toLocaleDateString()} → {new Date(tour.ends_on).toLocaleDateString()} · {tour.status}
                    </Text>
                    <Text style={[styles.teams, { color: colors.textMuted }]} numberOfLines={1}>
                      {tx(`${tour.teams_count} team${tour.teams_count === 1 ? '' : 's'}`, `${tour.teams_count} टोली`)}
                      {venue ? ` · 📍 ${venue}` : ''}
                      {tour.my_team_joined ? tx(' · your team is in', ' · तपाईंको टोली सामेल छ') : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
                <Button
                  label={joinLabel(tour)}
                  variant={tour.my_team_joined ? 'soft' : tour.status === 'upcoming' ? 'primary' : 'soft'}
                  size="sm"
                  onPress={() => navigation.navigate('TournamentDetails', { id: tour.id })}
                />
              </View>
            );
          }}
        />
      )}
    </Screen>
  );
}
