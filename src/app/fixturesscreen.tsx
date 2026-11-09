import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, EmptyState, Skeleton, Chip, Pill } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';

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

  const styles = useMemo(() => StyleSheet.create({
    container: { paddingHorizontal: 16, paddingBottom: 32 },
    dayRow: { paddingVertical: 10 },
    fixtureCard: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10 },
    fixtureTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    time: { color: colors.accent, fontSize: 13, fontWeight: '800' },
    formatText: { color: colors.textMuted, fontSize: 11 },
    teams: { color: colors.text, fontSize: 14.5, fontWeight: '700', marginTop: 8 },
    venueRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
    venue: { color: colors.textMuted, fontSize: 12, flex: 1 },
    spacer: { flex: 1 },
    chevron: { marginTop: 8 },
    note: { color: colors.textMuted, fontSize: 11.5, textAlign: 'center', marginTop: 12 },
  }), [colors]);

  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [loading, setLoading] = useState(true);
  const [day, setDay] = useState('');

  const leagueId = params.id ? String(params.id) : null;

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.rpc('list_my_matches', {
        p_tab: 'upcoming',
        p_limit: 50,
        p_offset: 0,
      });
      let rows = !error && data ? (data as Fixture[]) : [];
      if (leagueId) rows = rows.filter((row) => row.league_id === leagueId);
      rows.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      setFixtures(rows);
      setDay((prev) => {
        const days = Array.from(new Set(rows.map((row) => dayKey(row.starts_at))));
        if (prev && days.includes(prev)) return prev;
        return days[0] ?? '';
      });
      setLoading(false);
    })();
  }, [leagueId]);

  const days = useMemo(
    () => Array.from(new Set(fixtures.map((row) => dayKey(row.starts_at)))),
    [fixtures],
  );
  const visible = useMemo(
    () => fixtures.filter((row) => dayKey(row.starts_at) === day),
    [fixtures, day],
  );

  return (
    <Screen>
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: 'bold' }}>Fixtures</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
          {'Your team’s upcoming matches, by day.'}
        </Text>
      </View>

      {loading ? (
        <View style={styles.container}>
          <Skeleton lines={4} />
        </View>
      ) : !fixtures.length ? (
        <EmptyState
          emoji="📅"
          title="No upcoming fixtures"
          subtitle="Publish a match or get one accepted to see it here."
          actions={<Chip label="Publish a match" selected onPress={() => navigation.navigate('CreateMatch')} />}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
            <View style={{ flexDirection: 'row', gap: 7 }}>
              {days.map((key) => (
                <Chip key={key} label={key} selected={key === day} onPress={() => setDay(key)} />
              ))}
            </View>
          </ScrollView>

          {visible.map((fixture) => (
            <TouchableOpacity
              key={fixture.match_id}
              accessibilityRole="button"
              style={styles.fixtureCard}
              onPress={() => navigation.navigate('MatchDetails', { id: fixture.match_id })}
            >
              <View style={styles.fixtureTop}>
                <Text style={styles.time}>{timeLabel(fixture.starts_at)}</Text>
                <Text style={styles.formatText}>{fixture.format ?? ''}</Text>
                <View style={styles.spacer} />
                <Pill
                  label={fixture.status}
                  variant={fixture.status === 'scheduled' ? 'info' : fixture.status === 'cancelled' ? 'danger' : 'muted'}
                />
              </View>
              <Text style={styles.teams} numberOfLines={1}>
                {fixture.my_team_name} vs {fixture.opponent_name}
              </Text>
              <View style={styles.venueRow}>
                <Ionicons name="location-outline" size={13} color={colors.textMuted} />
                <Text style={styles.venue} numberOfLines={1}>{fixture.ground_name}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} style={styles.chevron} />
              </View>
            </TouchableOpacity>
          ))}

          <Text style={styles.note}>Times are shown in your device timezone.</Text>
        </ScrollView>
      )}
    </Screen>
  );
}
