import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, Button, EmptyState } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { queryWithCache } from '@/lib/query-cache';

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

export default function FindTournamentScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, borderRadius: radii.sm, paddingHorizontal: 10, paddingVertical: 7 },
  input: { flex: 1, fontSize: 13 },
  container: { flex: 1, paddingHorizontal: 16 },
  tourCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10 },
  iconWrap: { width: 40, height: 40, borderRadius: 10, backgroundColor: colors.primaryLight, justifyContent: 'center', alignItems: 'center' },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  meta: { fontSize: 11, marginTop: 2 },
  teams: { fontSize: 10, marginTop: 2 },
  createBtn: { alignSelf: 'flex-start', marginBottom: 10 },
}), [colors]);

  const navigation = useAppNavigation();
  const [allTournaments, setAllTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  const fetchTournaments = useCallback(async () => queryWithCache('tournaments:all', async () => {
    const { data: rows, error } = await supabase.rpc('list_leagues', { p_sport: null, p_status: null });
    if (error) throw error;
    return (rows ?? []) as Tournament[];
  }, { ttlMs: 60_000, offlineFallback: true, staleWhileRevalidate: true }), []);

  useEffect(() => {
    void fetchTournaments().then(setAllTournaments).catch(() => {}).finally(() => setLoading(false));
  }, [fetchTournaments]);

  // Client-side filtering eliminates unnecessary 2G network requests on keystrokes
  const displayedTournaments = useMemo(() => {
    if (!query.trim()) return allTournaments.slice(0, 25);
    const needle = query.trim().toLowerCase();
    return allTournaments.filter((row) => row.name.toLowerCase().includes(needle)).slice(0, 25);
  }, [allTournaments, query]);

  const joinLabel = (tour: Tournament) => {
    if (tour.my_team_joined) return 'Joined';
    if (tour.status === 'upcoming') return 'Join';
    return tour.status === 'active' ? 'In progress' : 'View';
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Find Tournaments</Text>
      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput placeholder="Search tournaments..." value={query} onChangeText={setQuery} style={[styles.input, { color: colors.text }]} placeholderTextColor={colors.textMuted} />
      </View>
    </View>}>
      {loading && allTournaments.length === 0 ? (
        <View style={styles.container}>
          <View style={styles.createBtn}>
            <Button label="Create tournament" variant="soft" size="sm" onPress={() => navigation.navigate('CreateTournament')} />
            <Button label="League list" variant="outline" size="sm" onPress={() => navigation.navigate('LeagueList')} style={{ marginLeft: 8 }} />
          </View>
          <ListSkeleton rows={3} />
        </View>
      ) : (
        <FlatList
          data={displayedTournaments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          ListHeaderComponent={
            <View style={styles.createBtn}>
              <Button label="Create tournament" variant="soft" size="sm" onPress={() => navigation.navigate('CreateTournament')} />
              <Button label="League list" variant="outline" size="sm" onPress={() => navigation.navigate('LeagueList')} style={{ marginLeft: 8 }} />
            </View>
          }
          ListEmptyComponent={
            <EmptyState emoji="🏆" title="No tournaments found" subtitle="Check back soon, or create your own." />
          }
          renderItem={({ item: tour }) => (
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
                  <Text style={[styles.name, { color: colors.text }]}>{tour.name}</Text>
                  <Text style={[styles.meta, { color: colors.textSecondary }]}>{new Date(tour.starts_on).toLocaleDateString()} → {new Date(tour.ends_on).toLocaleDateString()} · {tour.status}</Text>
                  <Text style={[styles.teams, { color: colors.textMuted }]}>{tour.teams_count} team{tour.teams_count === 1 ? '' : 's'}{tour.my_team_joined ? ' · your team is in' : ''}</Text>
                </View>
              </TouchableOpacity>
              <Button
                label={joinLabel(tour)}
                variant={tour.my_team_joined ? 'soft' : tour.status === 'upcoming' ? 'primary' : 'soft'}
                size="sm"
                onPress={() => navigation.navigate('TournamentDetails', { id: tour.id })}
              />
            </View>
          )}
        />
      )}
    </Screen>
  );
}
