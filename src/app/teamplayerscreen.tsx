import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { teamRoleLabel } from '@/lib/team-roles';
import { radii } from '@/theme/colors';
import { Screen, Avatar, EmptyState, Button } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';

/** Row shape of `public.get_team_squad(p_team_id)`. */
type SquadMember = {
  user_id: string | null;
  display_name: string;
  avatar_path: string | null;
  role: string;
  position: string | null;
  matches_played: number | null;
  rating_avg: number | null;
};

export default function TeamPlayersScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12 },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    playerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10 },
    info: { flex: 1 },
    name: { fontSize: 14, fontWeight: 'bold' },
    role: { fontSize: 11, marginTop: 2 },
    rating: { fontSize: 11, fontWeight: 'bold' },
    errorText: { color: colors.danger, textAlign: 'center', paddingVertical: 16 },
    retry: { alignSelf: 'center', marginTop: 12 },
  }), [colors]);

  const params = useLocalSearchParams<{ teamId?: string; id?: string }>();
  const teamId = params.teamId ?? params.id ?? '';
  const [players, setPlayers] = useState<SquadMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reloadKey; // nonce: incrementing forces this effect to re-run on retry
    setErrorMsg(null);
    if (!teamId || !isSupabaseConfigured) {
      setPlayers([]);
      if (!teamId) setErrorMsg('Open the squad from one of your teams.');
      setLoading(false);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('get_team_squad', { p_team_id: teamId });
        if (error) throw error;
        if (active) setPlayers((data ?? []) as SquadMember[]);
      } catch (error) {
        if (active) { setPlayers([]); setErrorMsg(friendlyError(error)); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [teamId, reloadKey]));

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Team Players</Text>
    </View>}>
      <FlatList
        showsVerticalScrollIndicator={false}
        style={styles.container}
        data={players}
        keyExtractor={(player, index) => player.user_id ? `${player.user_id}-${index}` : `private-${index}`}
        {...listPerfProps}
        ListEmptyComponent={
          loading ? (
            <ListSkeleton rows={4} />
          ) : errorMsg ? (
            <View>
              <Text style={styles.errorText}>{errorMsg}</Text>
              {teamId ? <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} /> : null}
            </View>
          ) : (
            <EmptyState emoji="👥" title="No players" subtitle="Invite players to your team." />
          )
        }
        renderItem={({ item: player }) => {
          const row = (
            <>
              <Avatar name={player.display_name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{player.display_name}</Text>
                <Text style={[styles.role, { color: colors.textSecondary }]}>
                  {[teamRoleLabel(player.role), player.position].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Text style={[styles.rating, { color: colors.accent }]}>
                {player.rating_avg == null ? `${player.matches_played ?? 0} played` : `★ ${Number(player.rating_avg).toFixed(1)}`}
              </Text>
            </>
          );
          return player.user_id ? (
            <TouchableOpacity
              style={styles.playerRow}
              accessibilityRole="button"
              accessibilityLabel={`Open ${player.display_name}'s profile`}
              onPress={() => navigation.navigate('SinglePlayerProfile', { id: player.user_id as string })}
            >
              {row}
            </TouchableOpacity>
          ) : (
            <View style={styles.playerRow}>{row}</View>
          );
        }}
      />
    </Screen>
  );
}
