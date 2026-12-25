import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { control, radii } from '@/theme/colors';
import { Button, EmptyState, IconButton, BackButton, Screen, Select, VirtualizedList } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useThemeColors } from '@/theme/theme-context';
import { useSports, sportName } from '@/lib/sports';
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

function statusLabel(s: string, tx: (en: string, ne: string) => string): string {
  const cap = s.charAt(0).toUpperCase() + s.slice(1);
  const ne = s === 'all' ? 'सबै' : s === 'upcoming' ? 'आगामी' : s === 'active' ? 'सक्रिय' : s === 'finished' ? 'सम्पन्न' : s === 'cancelled' ? 'रद्द' : cap;
  return tx(cap, ne);
}

export default function FindTournamentScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const adminState = usePlatformAdmin();
  const { isOnline } = useNetworkStatus();
  const { sports } = useSports();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => language === 'ne' ? nepali : english, [language]);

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
        selectStatus: { width: control.selectRowWidth, marginBottom: 0 },
        selectSport: { width: control.selectRowWidth, marginBottom: 0 },
        container: { flex: 1, paddingHorizontal: 16 },
        offlineBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.warningSoft },
        offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
        tourCard: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          marginBottom: 10,
        },
        cardBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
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

  const joinLabel = useCallback(
    (tour: Tournament) => {
      if (tour.my_team_joined) return tx('Joined', 'सामेल');
      if (tour.status === 'upcoming') return tx('Register', 'दर्ता गर्नुहोस्');
      return tour.status === 'active' ? tx('In progress', 'चलिरहेको') : tx('View', 'हेर्नुहोस्');
    },
    [tx],
  );

  const renderTournament = useCallback(
    (tour: Tournament) => {
      const venue = extractVenueName(tour.description);
      const openDetails = () => navigation.navigate('TournamentDetails', { id: tour.id });
      return (
        <View style={styles.tourCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx(`Tournament ${tour.name}, starts ${new Date(tour.starts_on).toLocaleDateString()}`, `प्रतियोगिता ${tour.name}, सुरु ${new Date(tour.starts_on).toLocaleDateString()}`)}
            onPress={openDetails}
            style={({ pressed }) => [styles.cardBody, pressed && { opacity: 0.9 }]}
          >
            <View style={styles.iconWrap}>
              <Ionicons name="trophy" size={24} color={colors.primary} />
            </View>
            <View style={styles.info}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>{tour.name}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>
                {sportName(sports, tour.sport_id)} · {new Date(tour.starts_on).toLocaleDateString()} → {new Date(tour.ends_on).toLocaleDateString()} · {statusLabel(tour.status, tx)}
              </Text>
              <Text style={[styles.teams, { color: colors.textMuted }]} numberOfLines={2}>
                {tx(`${tour.teams_count} team${tour.teams_count === 1 ? '' : 's'}`, `${tour.teams_count} टोली`)}
                {venue ? ` · 📍 ${venue}` : ''}
                {tour.my_team_joined ? tx(' · your team is in', ' · तपाईंको टोली सामेल छ') : ''}
              </Text>
            </View>
          </Pressable>
          <Button
            label={joinLabel(tour)}
            variant={tour.my_team_joined ? 'soft' : tour.status === 'upcoming' ? 'primary' : 'soft'}
            size="sm"
            onPress={openDetails}
          />
        </View>
      );
    },
    [styles, sports, colors, navigation, joinLabel, tx],
  );

  return (
    <Screen
      scroll={false}
      header={
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.titleRow}>
              <BackButton fallback="/(tabs)/home" size="lg" />
              <Text style={[styles.title, { color: colors.text }]}>{tx('Find Tournaments', 'प्रतियोगिता खोज्नुहोस्')}</Text>
            </View>
            <View style={styles.headerActions}>
              <IconButton icon="refresh" accessibilityLabel={tx('Refresh tournaments', 'प्रतियोगिताहरू रिफ्रेस गर्नुहोस्')} onPress={() => void load(true)} />
              {adminState === 'yes' ? (
                <IconButton icon="construct-outline" accessibilityLabel={tx('Manage tournaments', 'प्रतियोगिताहरू व्यवस्थापन गर्नुहोस्')} onPress={() => navigation.navigate('ManageTournaments')} />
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')}
                hitSlop={10}
                onPress={() => setQuery('')}
                style={({ pressed }) => [{ width: control.touchTargetMin, height: control.touchTargetMin, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}
              >
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </Pressable>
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
      {!isOnline ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>{tx('Offline — showing cached tournaments.', 'अफलाइन — भण्डारित प्रतियोगिताहरू देखाइँदैछ।')}</Text>
        </View>
      ) : null}
      <VirtualizedList<Tournament>
        data={displayedTournaments}
        loading={loading}
        error={loadError}
        keyOf={(tour) => tour.id}
        renderItem={renderTournament}
        onRetry={() => void load()}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        refreshTintColor={colors.accent}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.container}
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
      />
    </Screen>
  );
}
