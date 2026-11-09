import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { Screen, Card, Button, EmptyState, useToast } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { ListSkeleton } from '@/components/shimmer';
import { friendlyError } from '@/lib/errors';

type Tournament = {
  id: string;
  name: string;
  status: string;
  starts_on: string;
  ends_on: string;
  league_teams?: { count: number }[];
};

export default function ManageTournamentsScreen() {
  const go = useAppNavigation();
  const colors = useThemeColors();
  const toast = useToast();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  const loadTournaments = useCallback(async () => {
    const { data } = await supabase
      .from('leagues')
      .select('*, league_teams(count)')
      .order('starts_on')
      .limit(50);
    if (data) setTournaments(data as unknown as Tournament[]);
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    void loadTournaments();
    return () => { active = false; };
  }, [loadTournaments]));

  const handleGenerateFixtures = (t: Tournament) => {
    const teamCount = t.league_teams?.[0]?.count ?? 0;
    if (teamCount < 2) {
      Alert.alert('Cannot generate fixtures', 'At least 2 teams must register before generating fixtures.');
      return;
    }

    Alert.alert(
      'Generate Round-Robin Fixtures?',
      `This will schedule matches between all ${teamCount} registered teams across tournament dates and activate the tournament.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate Fixtures',
          onPress: () => {
            void (async () => {
              setBusyId(t.id);
              try {
                const { data, error } = await supabase.rpc('generate_league_fixtures', {
                  p_league_id: t.id,
                });
                if (error) {
                  if (error.message?.includes('fixtures_already_exist')) {
                    throw new Error('Fixtures have already been generated for this tournament.');
                  }
                  throw error;
                }
                const result = data as any;
                toast.success(
                  `${result?.matches_created ?? 'Matches'} generated across ${result?.rounds ?? ''} rounds!`,
                  'Fixtures Created'
                );
                Alert.alert('Fixtures generated!', `${result?.matches_created ?? 'Matches'} scheduled successfully.`);
                void loadTournaments();
              } catch (err) {
                const msg = friendlyError(err);
                toast.error(msg, 'Generation Failed');
                Alert.alert('Could not generate fixtures', msg);
              } finally {
                setBusyId('');
              }
            })();
          },
        },
      ]
    );
  };

  const handleCancel = useCallback(async (id: string) => {
    setBusyId(id);
    const { error } = await supabase.rpc('admin_set_league_status', {
      p_league_id: id,
      p_status: 'cancelled',
    });
    setBusyId('');
    if (!error) {
      setTournaments((prev) => prev.filter((t) => t.id !== id));
    } else {
      void writeDiagnosticLog('manage.tournaments.cancel', error);
    }
  }, []);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Tournaments</Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => go.navigate('CreateTournament')}>
        <Text style={{ color: colors.primary, fontWeight: 'bold', fontSize: 13 }}>+ Create</Text>
      </TouchableOpacity>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : tournaments.length > 0 ? (
          tournaments.map((t) => (
            <Card key={t.id} style={styles.card}>
              <Text style={[styles.title, { color: colors.text, fontWeight: 'bold' }]}>{t.name}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {new Date(t.starts_on).toLocaleDateString()} → {new Date(t.ends_on).toLocaleDateString()} · {t.league_teams?.[0]?.count ?? 0} teams
              </Text>
              <Text style={[styles.status, { color: ['upcoming', 'active'].includes(t.status) ? colors.success : colors.textMuted }]}>{t.status}</Text>
              <View style={styles.actions}>
                <Button label="View" variant="soft" size="sm" onPress={() => go.navigate('TournamentDetails', { id: t.id })} />
                {t.status !== 'cancelled' && (t.league_teams?.[0]?.count ?? 0) >= 2 ? (
                  <Button
                    label="Generate Fixtures"
                    variant="primary"
                    size="sm"
                    loading={busyId === t.id}
                    onPress={() => handleGenerateFixtures(t)}
                  />
                ) : null}
                <Button
                  label={busyId === t.id ? 'Cancelling…' : 'Cancel'}
                  variant="danger"
                  size="sm"
                  loading={busyId === t.id}
                  onPress={() => void handleCancel(t.id)}
                />
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="🏆" title="No tournaments" subtitle="Create tournaments to get started." />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  card: { padding: 12, marginBottom: 10 },
  meta: { fontSize: 11, marginTop: 4 },
  status: { fontSize: 10, fontWeight: 'bold', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 6, marginTop: 8 },
});
