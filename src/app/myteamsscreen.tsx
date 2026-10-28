import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useAuthSession } from '@/lib/auth-session';
import { radii } from '@/theme/colors';
import { Screen, Avatar, EmptyState } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Team = { id: string; name: string; district?: string; players_count?: number };

export default function MyTeamsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  teamCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  meta: { fontSize: 11, marginTop: 2 },
}), [colors]);

  const router = useRouter();
  const { session } = useAuthSession();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      if (!session?.user) return;
      const { data } = await supabase
        .from('team_members')
        .select('team_id')
        .eq('user_id', session.user.id);
      
      if (!data) return;
      
      const teamIds = data.map(d => d.team_id);
      const { data: teamsData } = await supabase
        .from('teams')
        .select('*')
        .in('id', teamIds);
      
      if (teamsData) setTeams(teamsData as Team[]);
      setLoading(false);
    })();
  }, [session]);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>My Teams</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={3} />
        ) : teams.length > 0 ? (
          teams.map((team) => (
            <TouchableOpacity key={team.id} style={styles.teamCard} onPress={() => router.navigate({ pathname: '/teamprofiledetailscreen', params: { id: team.id } })}>
              <Avatar name={team.name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{team.name}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>{team.district || 'Nepal'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="🛡️" title="No teams yet" subtitle="Join or create a team to get started." />
        )}
      </ScrollView>
    </Screen>
  );
}

