import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { Screen, EmptyState, ErrorState, Select, Skeleton, Chip, Pill } from '@/components/ui';
import { listPerfProps } from '@/lib/list-perf';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useResponsive } from '@/lib/responsive';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type Fixture = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  format: string | null;
  my_team_name: string;
  opponent_name: string;
  league_id: string | null;
};

function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString('en-NP', { weekday: 'short', day: 'numeric', month: 'short' });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-NP', { hour: '2-digit', minute: '2-digit' });
}

export default function FixturesScreen() {
  const colors = useThemeColors();
  const params = useLocalSearchParams();
  const navigation = useAppNavigation();
  const { columns } = useResponsive();
  const { location: userLocation } = useLiveUserLocation(true);
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 12,
        },
        headerBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
        headerTitleWrap: { flex: 1, alignItems: 'center' },
        headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold' },
        headerSub: { color: colors.textMuted, fontSize: 11.5, marginTop: 2 },
        container: { paddingHorizontal: 4, paddingBottom: 32 },
        searchRow: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          height: 40,
          marginTop: 8,
          gap: 8,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 13 },
        dropdownRow: { gap: 12, paddingVertical: 10, paddingRight: 4 },
        daySelect: { width: 160, marginBottom: 0 },
        fixtureCard: {
          backgroundColor: colors.surface,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 14,
          marginBottom: 10,
        },
        fixtureCardGrid: { flex: 1 },
        columnRow: { gap: 10 },
        fixtureTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        time: { color: colors.accent, fontSize: 13, fontWeight: '800' },
        formatText: { color: colors.textMuted, fontSize: 11 },
        teams: { color: colors.text, fontSize: 14.5, fontWeight: '700', marginTop: 8 },
        venueRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
        venue: { color: colors.textMuted, fontSize: 12, flex: 1 },
        spacer: { flex: 1 },
        note: { color: colors.textMuted, fontSize: 11.5, textAlign: 'center', marginTop: 12 },
      }),
    [colors],
  );

  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [day, setDay] = useState<string>('all');
  const [search, setSearch] = useState('');

  const leagueId = params.id ? String(params.id) : null;

  const fetchFixtures = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      if (!isSupabaseConfigured) {
        setFixtures([]);
        setLoadError(tx('Fixtures are temporarily unavailable. Please try again later.', 'खेल तालिका अस्थायी रूपमा अनुपलब्ध छन्। कृपया पछि फेरि प्रयास गर्नुहोस्।'));
        setLoading(false);
        setRefreshing(false);
        return;
      }
      try {
        const { data, error } = await supabase.rpc('list_my_matches', {
          p_tab: 'upcoming',
          p_limit: 50,
          p_offset: 0,
        });
        if (error) throw error;
        let rows = (data ?? []) as Fixture[];
        if (leagueId) rows = rows.filter((row) => row.league_id === leagueId);
        rows.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
        setFixtures(rows);
        setDay((prev) => {
          if (prev === 'all') return 'all';
          const available = new Set(rows.map((row) => dayKey(row.starts_at)));
          return available.has(prev) ? prev : 'all';
        });
      } catch (err) {
        setLoadError(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [leagueId],
  );

  useFocusEffect(
    useCallback(() => {
      void fetchFixtures(false);
    }, [fetchFixtures]),
  );

  const days = useMemo(
    () => Array.from(new Set(fixtures.map((row) => dayKey(row.starts_at)))),
    [fixtures],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fixtures.filter((row) => {
      if (day !== 'all' && dayKey(row.starts_at) !== day) return false;
      if (!q) return true;
      return (
        row.my_team_name.toLowerCase().includes(q) ||
        row.opponent_name.toLowerCase().includes(q) ||
        row.ground_name.toLowerCase().includes(q) ||
        Boolean(row.format && row.format.toLowerCase().includes(q))
      );
    });
  }, [fixtures, day, search]);

  return (
    <Screen
      header={
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
            style={styles.headerBtn}
            onPress={navigation.goBack}
          >
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>{leagueId ? tx('League Fixtures', 'लिग खेल तालिका') : tx('Fixtures', 'खेल तालिका')}</Text>
            <Text style={styles.headerSub}>{tx("Your team's upcoming matches, by day", 'तपाईंको टोलीका आगामी खेलहरू, दिनअनुसार')}</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Publish new match', 'नयाँ खेल प्रकाशित गर्नुहोस्')}
            style={styles.headerBtn}
            onPress={() => navigation.navigate('CreateMatch')}
          >
            <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
          </TouchableOpacity>
        </View>
      }
      scroll={false}
    >
      {loading ? (
        <View style={styles.container}>
          <Skeleton lines={4} />
        </View>
      ) : loadError ? (
        <ErrorState
          title={tx('Could not load fixtures', 'खेल तालिका लोड गर्न सकिएन')}
          message={loadError}
          onRetry={() => void fetchFixtures(false)}
        />
      ) : !fixtures.length ? (
        <EmptyState
          emoji="📅"
          title={tx('No upcoming fixtures', 'कुनै आगामी खेल तालिका छैन')}
          subtitle={tx('Publish a match or get one accepted to see it here.', 'यहाँ हेर्न खेल प्रकाशित गर्नुहोस् वा स्वीकार गराउनुहोस्।')}
          actions={
            <Chip
              label={tx('Publish a match', 'खेल प्रकाशित गर्नुहोस्')}
              selected
              onPress={() => navigation.navigate('CreateMatch')}
            />
          }
        />
      ) : (
        <FlatList
          key={`fixtures-${columns}`}
          data={visible}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? styles.columnRow : undefined}
          keyExtractor={(item) => item.match_id}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          {...listPerfProps}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void fetchFixtures(true)}
              tintColor={colors.accent}
            />
          }
          ListHeaderComponent={
            <View>
              <View style={styles.searchRow}>
                <Ionicons name="search-outline" size={16} color={colors.textMuted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder={tx('Search team, ground, or format...', 'टोली, मैदान वा ढाँचा खोज्नुहोस्...')}
                  placeholderTextColor={colors.textPlaceholder}
                  value={search}
                  onChangeText={setSearch}
                />
                {search ? (
                  <TouchableOpacity onPress={() => setSearch('')}>
                    <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
                <Select
                  label={tx('Day', 'दिन')}
                  placeholder={tx('All days', 'सबै दिन')}
                  searchable
                  style={styles.daySelect}
                  value={day}
                  options={[
                    { value: 'all', label: `${tx('All', 'सबै')} (${fixtures.length})` },
                    ...days.map((key) => ({ value: key, label: key })),
                  ]}
                  onChange={setDay}
                />
              </ScrollView>
            </View>
          }
          renderItem={({ item: fixture }) => (
            <View style={[styles.fixtureCard, columns > 1 && styles.fixtureCardGrid]}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => navigation.navigate('MatchDetails', { id: fixture.match_id })}
              >
                <View style={styles.fixtureTop}>
                  <Text style={styles.time}>
                    {day === 'all' ? `${dayKey(fixture.starts_at)} · ` : ''}
                    {timeLabel(fixture.starts_at)}
                  </Text>
                  <Text style={styles.formatText}>{fixture.format ?? ''}</Text>
                  <View style={styles.spacer} />
                  <Pill
                    label={fixture.status}
                    variant={
                      fixture.status === 'scheduled'
                        ? 'info'
                        : fixture.status === 'cancelled'
                          ? 'danger'
                          : 'muted'
                    }
                  />
                </View>
                <Text style={styles.teams} numberOfLines={1}>
                  {fixture.my_team_name} {tx('vs', 'vs')} {fixture.opponent_name}
                </Text>
                <View style={styles.venueRow}>
                  <Ionicons name="location-outline" size={13} color={colors.textMuted} />
                  <Text style={styles.venue} numberOfLines={1}>
                    {fixture.ground_name}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </View>
              </TouchableOpacity>

              <GroundLocationActions
                groundName={fixture.ground_name}
                userLocation={userLocation}
                compact
                hideTitle
              />
            </View>
          )}
          ListEmptyComponent={
            <EmptyState
              emoji="🔎"
              title={tx('No matching fixtures', 'मिल्दो खेल तालिका भेटिएन')}
              subtitle={tx('Try a different day filter or search query.', 'अर्को दिन फिल्टर वा खोज प्रयास गर्नुहोस्।')}
            />
          }
          ListFooterComponent={<Text style={styles.note}>{tx('Times are shown in your device timezone.', 'समय तपाईंको यन्त्रको समय क्षेत्रमा देखाइएको छ।')}</Text>}
        />
      )}
    </Screen>
  );
}
