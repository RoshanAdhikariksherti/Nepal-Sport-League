import { friendlyError } from '@/lib/errors';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports } from '@/lib/sports';
import { useTheme } from '@/theme/theme-context';
import { Screen, Card, CardHead, Button, Avatar, Segmented, SectionTitle } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

type TeamRow = { id: string; name: string; skill: string; team_size: number; members: number; rating_avg: number | null; sport_id: number; my_membership: string | null };

export default function TeamManagementScreen() {
  const navigation = useAppNavigation();
  const { colors } = useTheme();
  const { sports } = useSports();
  const { columns } = useResponsive();
  const [activeSport, setActiveSport] = useState('All sport');
  const sportFilters = ['All sport', ...sports.map((sport) => sport.name)];
  const [myTeamIds, setMyTeamIds] = useState<string[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useFocusEffect(useCallback(() => {
    void refreshKey; // nonce: incrementing forces this effect to re-run on retry
    let active = true;
    setLoading(true); setError('');
    if (!isSupabaseConfigured) { setMyTeamIds([]); setTeams([]); setError('Team management is temporarily unavailable. Please try again later.'); setLoading(false); return () => { active = false; }; }
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error('Sign in to browse teams.');
      const [{ data: membershipData, error: membershipError }, { data: teamData, error: teamError }] = await Promise.all([
        supabase.from('team_members').select('team_id').eq('user_id', auth.user.id),
        supabase.rpc('search_teams', { p_sport: activeSport === 'All sport' ? null : sports.find((s) => s.name.toLowerCase() === activeSport.toLowerCase())?.id ?? null, p_sort: 'top', p_limit: 50, p_offset: 0 }),
      ]);
      if (membershipError) throw membershipError;
      if (teamError) throw teamError;
      if (!active) return;
      setMyTeamIds((membershipData ?? []).map((row) => row.team_id as string));
      setTeams((teamData ?? []) as TeamRow[]);
    })().catch((cause: unknown) => { if (active) { setMyTeamIds([]); setTeams([]); setError(friendlyError(cause)); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeSport, refreshKey, sports]));

  const shownTeams = teams.filter((team) => !myTeamIds.includes(team.id));

  return (
    <Screen
      header={
        <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.divider }]}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>Teams</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Create team" onPress={() => navigation.navigate('CreateTeam')}>
              <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open messages" onPress={() => navigation.navigate('ChatsList')}>
              <Ionicons name="chatbubbles-outline" size={20} color={colors.accent} />
            </TouchableOpacity>
          </View>
        </View>
      }
    >
      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ListSkeleton rows={4} />
        </View>
      ) : error ? (
        <ScrollView contentContainerStyle={[styles.content, screenColumn]}>
          <Text style={[styles.errorText, { color: colors.dangerText }]}>{error}</Text>
          <Button label="Try Again" variant="outline" size="sm" onPress={() => setRefreshKey((value) => value + 1)} style={{ marginTop: 16 }} />
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={[styles.content, screenColumn]} showsVerticalScrollIndicator={false}>
          {/* Sport filter */}
          <ScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 16 }}
          >
            <Segmented
              options={sportFilters.map((s) => ({ label: s, value: s }))}
              value={activeSport}
              onChange={(v) => setActiveSport(v)}
            />
          </ScrollView>

          <SectionTitle title={`Find ${activeSport === 'All sport' ? '' : activeSport} teams`} style={{ marginBottom: 12 }} />
          
          {shownTeams.length > 0 ? (
            <View style={[styles.teamGrid, columns > 1 && styles.teamGridMulti]}>
              {shownTeams.map((item) => (
                <Card key={item.id} style={[styles.gridItem, { marginBottom: 12, width: columns > 1 ? '47%' : '100%' }]}>
                  <CardHead
                    title={item.name}
                    subtitle={`${item.skill} · ${item.members}/${item.team_size} players`}
                    actions={<Avatar name={item.name} size="sm" sport />}
                  />
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 }}>
                    <Ionicons name="star" size={14} color={colors.warningAccent} />
                    <Text style={[styles.ratingText, { color: colors.accent }]}>
                      {item.rating_avg == null ? 'New' : `★ ${Number(item.rating_avg).toFixed(1)}`}
                    </Text>
                  </View>
                  <Button
                    label="View Team"
                    variant="outline"
                    size="sm"
                    block
                    style={{ marginTop: 12 }}
                    onPress={() => navigation.navigate('TeamProfileDetail', { id: item.id })}
                  />
                </Card>
              ))}
            </View>
          ) : (
            <View style={{ paddingVertical: 40, alignItems: 'center' }}>
              <Ionicons name="people-circle-outline" size={48} color={colors.textMuted} />
              <Text style={[styles.emptyText, { color: colors.textMuted, marginTop: 12, textAlign: 'center' }]}>
                No public {activeSport} teams yet.
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  pageTitle: { fontSize: 20, fontWeight: 'bold' },
  content: { padding: 16, paddingBottom: 110 },
  errorText: { fontSize: 13, textAlign: 'center' },
  teamGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  teamGridMulti: { justifyContent: 'space-between' },
  gridItem: { maxWidth: '100%' },
  ratingText: { fontSize: 11 },
  emptyText: { fontSize: 13 },
  fab: { position: 'absolute', bottom: 24, right: 16, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 6, elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 },
  fabText: { fontWeight: 'bold', fontSize: 13 },
});
