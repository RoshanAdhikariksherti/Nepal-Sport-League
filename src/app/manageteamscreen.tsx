import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Avatar, Button, EmptyState } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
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
    blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, marginTop: 40 },
    blockedTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
    blockedText: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  }), [colors]);

  const adminState = usePlatformAdmin();
  const [teams, setTeams] = useState<Team[]>([]);
  // delete_team authorises with private.is_team_captain and has no platform-admin
  // bypass, so the console can only delete teams the signed-in admin actually runs.
  const [deletableIds, setDeletableIds] = useState<Set<string>>(new Set());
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
      setDeletableIds(new Set());
      setErrorMsg('Team management is temporarily unavailable.');
      setLoading(false);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const [{ data, error }, { data: owned, error: ownedError }] = await Promise.all([
          supabase
            .from('teams')
            .select('id, name, home_area, sport_id, status')
            .eq('status', 'active')
            .order('name')
            .limit(100),
          supabase.auth.getUser().then(async ({ data: auth }) => {
            if (!auth.user) return { data: [] as { team_id: string }[], error: null };
            return await supabase
              .from('team_members')
              .select('team_id')
              .eq('user_id', auth.user.id)
              .in('role', ['admin', 'captain']);
          }),
        ]);
        if (error) throw error;
        if (ownedError) throw ownedError;
        if (active) {
          setTeams((data ?? []) as Team[]);
          setDeletableIds(new Set(((owned ?? []) as { team_id: string }[]).map((row) => row.team_id)));
          setErrorMsg(null);
        }
      } catch (error) {
        if (active) { setTeams([]); setDeletableIds(new Set()); setErrorMsg(friendlyError(error)); }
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

  const header = (
    <View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Teams</Text>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>Platform admins only</Text>
          <Text style={styles.blockedText}>Managing teams across the platform requires administrator privileges.</Text>
          <Button label="Go Back" variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>{errorMsg}</Text>
            <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} />
          </View>
        ) : teams.length > 0 ? (
          <>
            {teams.some((team) => !deletableIds.has(team.id)) ? (
              <Text style={[styles.district, { color: colors.textMuted, marginBottom: 10 }]}>
                Deleting is limited to teams you run; other teams can still be edited.
              </Text>
            ) : null}
            {teams.map((t) => (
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
                {deletableIds.has(t.id) ? (
                  <Button label={busyId === t.id ? '…' : 'Delete'} variant="danger" size="sm" disabled={busyId === t.id} onPress={() => handleDelete(t)} />
                ) : null}
              </View>
            </Card>
            ))}
          </>
        ) : (
          <EmptyState emoji="🛡️" title="No teams" subtitle="No active teams are visible to you." />
        )}
      </ScrollView>
    </Screen>
  );
}
