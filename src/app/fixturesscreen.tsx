import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { Screen, EmptyState, ErrorState, Skeleton, Chip, Pill } from '@/components/ui';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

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
  const { location: userLocation } = useLiveUserLocation(true);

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
        dayRow: { paddingVertical: 10 },
        fixtureCard: {
          backgroundColor: colors.surface,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 14,
          marginBottom: 10,
        },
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
            accessibilityLabel="Go back"
            style={styles.headerBtn}
            onPress={navigation.goBack}
          >
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>{leagueId ? 'League Fixtures' : 'Fixtures'}</Text>
            <Text style={styles.headerSub}>Your team&apos;s upcoming matches, by day</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Publish new match"
            style={styles.headerBtn}
            onPress={() => navigation.navigate('CreateMatch')}
          >
            <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
          </TouchableOpacity>
        </View>
      }
      scrollViewProps={{
        refreshControl: (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchFixtures(true)}
            tintColor={colors.accent}
          />
        ),
      }}
    >
      {loading ? (
        <View style={styles.container}>
          <Skeleton lines={4} />
        </View>
      ) : loadError ? (
        <ErrorState
          title="Could not load fixtures"
          message={loadError}
          onRetry={() => void fetchFixtures(false)}
        />
      ) : !fixtures.length ? (
        <EmptyState
          emoji="📅"
          title="No upcoming fixtures"
          subtitle="Publish a match or get one accepted to see it here."
          actions={
            <Chip
              label="Publish a match"
              selected
              onPress={() => navigation.navigate('CreateMatch')}
            />
          }
        />
      ) : (
        <View style={styles.container}>
          <View style={styles.searchRow}>
            <Ionicons name="search-outline" size={16} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search team, ground, or format..."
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

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
            <View style={{ flexDirection: 'row', gap: 7 }}>
              <Chip label={`All (${fixtures.length})`} selected={day === 'all'} onPress={() => setDay('all')} />
              {days.map((key) => (
                <Chip key={key} label={key} selected={key === day} onPress={() => setDay(key)} />
              ))}
            </View>
          </ScrollView>

          {visible.length === 0 ? (
            <EmptyState
              emoji="🔎"
              title="No matching fixtures"
              subtitle="Try a different day filter or search query."
            />
          ) : (
            visible.map((fixture) => (
              <View key={fixture.match_id} style={styles.fixtureCard}>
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
                    {fixture.my_team_name} vs {fixture.opponent_name}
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
            ))
          )}

          <Text style={styles.note}>Times are shown in your device timezone.</Text>
        </View>
      )}
    </Screen>
  );
}
