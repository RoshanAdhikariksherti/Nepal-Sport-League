import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { teamRoleLabel } from '@/lib/team-roles';
import { radii } from '@/theme/colors';
import { Screen, Avatar, EmptyState, Button } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

/**
 * "My teams" list.
 *
 * The previous version returned early for signed-out users without clearing the
 * loading flag (infinite skeleton) and read a non-existent `district` column. It now
 * uses `list_my_teams`, which returns the viewer's role, member count and the
 * pending join request per team.
 */
type MyTeam = {
  team_id: string;
  name: string;
  sport_id: number;
  skill: string;
  home_area: string | null;
  team_size: number;
  members: number;
  role: string;
  my_request_status: string | null;
};

export default function MyTeamsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const { sports } = useSports();
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    teamCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10 },
    info: { flex: 1 },
    name: { fontSize: 14, fontWeight: 'bold' },
    meta: { fontSize: 11, marginTop: 2 },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 28 },
    retry: { alignSelf: 'center', marginTop: 12 },
  }), [colors]);

  const [teams, setTeams] = useState<MyTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    void reloadKey; // nonce: incrementing forces this effect to re-run on retry
    if (!isSupabaseConfigured) {
      setTeams([]);
      setErrorMsg('Team list is temporarily unavailable.');
      setLoading(false);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('list_my_teams');
        if (error) throw error;
        if (active) setTeams((data ?? []) as MyTeam[]);
      } catch (error) {
        if (active) { setTeams([]); setErrorMsg(friendlyError(error)); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [reloadKey]));

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>My Teams</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Create team"
        onPress={() => navigation.navigate('CreateTeam')}
      >
        <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
      </TouchableOpacity>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={3} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>{errorMsg}</Text>
            <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} />
          </View>
        ) : teams.length > 0 ? (
          teams.map((team) => (
            <TouchableOpacity
              key={team.team_id}
              style={styles.teamCard}
              accessibilityRole="button"
              onPress={() => navigation.navigate('TeamProfileDetail', { id: team.team_id })}
            >
              <Avatar name={team.name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{team.name}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>
                  {sportName(sports, team.sport_id)} · {teamRoleLabel(team.role)} · {team.members}/{team.team_size}
                </Text>
                {team.home_area ? <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>{team.home_area}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState
            emoji="🛡️"
            title="No teams yet"
            subtitle="Join or create a team to get started."
            actions={
              <Button
                label="Create a Team"
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('CreateTeam')}
              />
            }
          />
        )}
      </ScrollView>
    </Screen>
  );
}
