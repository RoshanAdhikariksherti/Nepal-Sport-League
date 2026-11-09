import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Avatar, Button, EmptyState } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { ListSkeleton } from '@/components/shimmer';

/**
 * Admin team list.
 *
 * Previous behaviour: it queried `.neq('status','archived')` (no such status — the
 * check constraint allows active/deleted, so 'deleted' teams leaked into the list),
 * read a non-existent `district` column, and "deactivate" wrote `teams.status`
 * directly, which RLS denies. Deletion now goes through the `delete_team` RPC, which
 * enforces authorship rules and refuses teams with active matches.
 */
type Team = { id: string; name: string; home_area: string | null; sport_id: number; status: string };

export default function ManageTeamsScreen() {
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const { sports } = useSports();
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12 },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    teamCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 10 },
    info: { flex: 1 },
    name: { fontSize: 14, fontWeight: 'bold' },
    district: { fontSize: 11, marginTop: 2 },
    actions: { flexDirection: 'row', gap: 6 },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 24 },
    retry: { alignSelf: 'center', marginTop: 12 },
  }), [colors]);

  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reloadKey; // nonce: incrementing forces this effect to re-run on retry
    if (!isSupabaseConfigured) {
      setTeams([]);
      setErrorMsg('Team management is temporarily unavailable.');
      setLoading(false);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('teams')
          .select('id, name, home_area, sport_id, status')
          .eq('status', 'active')
          .order('name')
          .limit(100);
        if (error) throw error;
        if (active) { setTeams((data ?? []) as Team[]); setErrorMsg(null); }
      } catch (error) {
        if (active) { setTeams([]); setErrorMsg(friendlyError(error)); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [reloadKey]));

  const handleDelete = (team: Team) => {
    Alert.alert(
      'Delete team?',
      `"${team.name}" will be removed permanently. Teams with active matches cannot be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusyId(team.id);
              const { error } = await supabase.rpc('delete_team', { p_team_id: team.id });
              setBusyId('');
              if (error) { Alert.alert('Could not delete team', friendlyError(error)); return; }
              setTeams((prev) => prev.filter((row) => row.id !== team.id));
            })();
          },
        },
      ],
    );
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Teams</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>{errorMsg}</Text>
            <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} />
          </View>
        ) : teams.length > 0 ? (
          teams.map((t) => (
            <Card key={t.id} style={styles.teamCard}>
              <Avatar name={t.name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{t.name}</Text>
                <Text style={[styles.district, { color: colors.textSecondary }]} numberOfLines={1}>
                  {[sportName(sports, t.sport_id), t.home_area].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <View style={styles.actions}>
                <Button label="Edit" variant="soft" size="sm" onPress={() => navigation.navigate('ManageTeamDetails', { id: t.id })} />
                <Button label={busyId === t.id ? '…' : 'Delete'} variant="danger" size="sm" disabled={busyId === t.id} onPress={() => handleDelete(t)} />
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="🛡️" title="No teams" subtitle="No active teams are visible to you." />
        )}
      </ScrollView>
    </Screen>
  );
}
