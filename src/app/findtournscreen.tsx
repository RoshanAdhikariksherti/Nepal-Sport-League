import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, Button, EmptyState } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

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
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  const fetchTournaments = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('list_leagues', { p_sport: null, p_status: null });
    let rows = !error && data ? (data as Tournament[]) : [];
    if (query) {
      const needle = query.toLowerCase();
      rows = rows.filter((row) => row.name.toLowerCase().includes(needle));
    }
    setTournaments(rows.slice(0, 20));
    setLoading(false);
  }, [query]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void fetchTournaments(); }, [fetchTournaments]);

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
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        <View style={styles.createBtn}>
          <Button label="Create tournament" variant="soft" size="sm" onPress={() => navigation.navigate('CreateTournament')} />
          <Button label="League list" variant="outline" size="sm" onPress={() => navigation.navigate('LeagueList')} style={{ marginLeft: 8 }} />
        </View>
        {loading ? (
          <ListSkeleton rows={3} />
        ) : tournaments.length > 0 ? (
          tournaments.map((tour) => (
            <TouchableOpacity key={tour.id} style={styles.tourCard} onPress={() => navigation.navigate('TournamentDetails', { id: tour.id })}>
              <View style={styles.iconWrap}>
                <Ionicons name="trophy" size={24} color={colors.primary} />
              </View>
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{tour.name}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>{new Date(tour.starts_on).toLocaleDateString()} → {new Date(tour.ends_on).toLocaleDateString()} · {tour.status}</Text>
                <Text style={[styles.teams, { color: colors.textMuted }]}>{tour.teams_count} team{tour.teams_count === 1 ? '' : 's'}{tour.my_team_joined ? ' · your team is in' : ''}</Text>
              </View>
              <Button
                label={joinLabel(tour)}
                variant={tour.my_team_joined ? 'soft' : tour.status === 'upcoming' ? 'primary' : 'soft'}
                size="sm"
                onPress={() => navigation.navigate('TournamentDetails', { id: tour.id })}
              />
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="🏆" title="No tournaments found" subtitle="Check back soon, or create your own." />
        )}
      </ScrollView>
    </Screen>
  );
}
