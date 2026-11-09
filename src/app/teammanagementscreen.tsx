import { friendlyError } from '@/lib/errors';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { useTheme } from '@/theme/theme-context';
import { Screen, Card, CardHead, Button, Avatar, Segmented, SectionTitle } from '@/components/ui';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ListSkeleton } from '@/components/shimmer';

type TeamRow = { id: string; name: string; skill: string; team_size: number; members: number; rating_avg: number | null; sport_id: number; my_membership: string | null };
type MembershipRow = { team_id: string; role: string; teams: { name: string; sport_id: number; skill: string; team_size: number } | { name: string; sport_id: number; skill: string; team_size: number }[] };

export default function TeamManagementScreen() {
  const navigation = useAppNavigation();
  const { colors } = useTheme();
  const { sports } = useSports();
  const { columns } = useResponsive();
  const [activeSport, setActiveSport] = useState('All sport');
  const sportFilters = ['All sport', ...sports.map((sport) => sport.name)];
  const [myTeams, setMyTeams] = useState<{ id: string; name: string; sport: string; role: string }[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useFocusEffect(useCallback(() => {
    void refreshKey; // nonce: incrementing forces this effect to re-run on retry
    let active = true;
    setLoading(true); setError('');
    if (!isSupabaseConfigured) { setMyTeams([]); setTeams([]); setError('Team management is temporarily unavailable. Please try again later.'); setLoading(false); return () => { active = false; }; }
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error('Sign in to browse teams.');
      const [{ data: membershipData, error: membershipError }, { data: teamData, error: teamError }] = await Promise.all([
        supabase.from('team_members').select('team_id, role, teams!inner(name, sport_id, skill, team_size)').eq('user_id', auth.user.id),
        supabase.rpc('search_teams', { p_sport: activeSport === 'All sport' ? null : sports.find((s) => s.name.toLowerCase() === activeSport.toLowerCase())?.id ?? null, p_sort: 'top', p_limit: 50, p_offset: 0 }),
      ]);
      if (membershipError) throw membershipError;
      if (teamError) throw teamError;
      if (!active) return;
      setMyTeams(((membershipData ?? []) as unknown as MembershipRow[]).map((row) => { const team = Array.isArray(row.teams) ? row.teams[0] : row.teams; return { id: row.team_id, name: team?.name ?? 'Team', sport: team ? sportName(sports, team.sport_id) : 'Unknown sport', role: row.role }; }));
      setTeams((teamData ?? []) as TeamRow[]);
    })().catch((cause: unknown) => { if (active) { setMyTeams([]); setTeams([]); setError(friendlyError(cause)); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeSport, refreshKey, sports]));

  const shownTeams = teams.filter((team) => !myTeams.some((mine) => mine.id === team.id));

  return (
    <ErrorBoundary>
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
          <Segmented
            options={sportFilters.map((s) => ({ label: s, value: s }))}
            value={activeSport}
            onChange={(v) => setActiveSport(v)}
            style={{ marginBottom: 16 }}
          />

          {/* Your Teams */}
          {myTeams.length > 0 ? (
            <>
              <SectionTitle title="Your Teams" style={{ marginBottom: 12 }} />
              {myTeams.map((team) => {
                const isCaptain = team.role === 'captain' || team.role === 'vice_captain' || team.role === 'admin';
                return (
                  <Card key={team.id} style={{ marginBottom: 12 }}>
                    <CardHead
                      title={team.name}
                      subtitle={`${team.sport} · ${(team.role ?? 'player').replace('_', ' ')}`}
                      actions={<Avatar name={team.name} size="sm" sport />}
                    />
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, marginTop: 12 }}>
                      <Button
                        label="Team Chat"
                        variant="primary"
                        size="sm"
                        onPress={() => navigation.navigate('TeamChat', { team_id: team.id })}
                        style={{ flex: 1, minWidth: 80 }}
                      />
                      <Button
                        label="Profile"
                        variant="soft"
                        size="sm"
                        onPress={() => navigation.navigate('TeamProfileDetail', { teamId: team.id })}
                        style={{ flex: 1, minWidth: 70 }}
                      />
                      <Button
                        label="Matches"
                        variant="soft"
                        size="sm"
                        onPress={() => navigation.navigate('TeamMatches')}
                        style={{ flex: 1, minWidth: 70 }}
                      />
                      <Button
                        label="Roster"
                        variant="soft"
                        size="sm"
                        onPress={() => navigation.navigate('TeamPlayers', { teamId: team.id })}
                        style={{ flex: 1, minWidth: 70 }}
                      />

                      {/* Captain / Admin specific tools */}
                      {isCaptain && (
                        <>
                          <Button
                            label="Requests"
                            variant="soft"
                            size="sm"
                            onPress={() => navigation.navigate('JoinRequests', { teamId: team.id })}
                            style={{ flex: 1, minWidth: 75 }}
                          />
                          <Button
                            label="Invite"
                            variant="soft"
                            size="sm"
                            onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}
                            style={{ flex: 1, minWidth: 65 }}
                          />
                          <Button
                            label="Open Spots"
                            variant="soft"
                            size="sm"
                            onPress={() => navigation.navigate('PostOpenSpots')}
                            style={{ flex: 1, minWidth: 85 }}
                          />
                          <Button
                            label="Manage"
                            variant="soft"
                            size="sm"
                            onPress={() => navigation.navigate('ManageTeamDetails', { id: team.id })}
                            style={{ flex: 1, minWidth: 70 }}
                          />
                        </>
                      )}

                      <Button
                        label="Stats"
                        variant="soft"
                        size="sm"
                        onPress={() => navigation.navigate('TeamStatistics', { teamId: team.id })}
                        style={{ flex: 1, minWidth: 65 }}
                      />

                    </View>
                  </Card>
                );
              })}
            </>
          ) : (
            <Card style={{ marginBottom: 16, padding: 16, alignItems: 'center' }}>
              <Ionicons name="shield-outline" size={36} color={colors.accent} style={{ marginBottom: 8 }} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: 'bold', marginBottom: 4 }}>
                You haven&apos;t joined any team yet
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginBottom: 14 }}>
                Start your own club as captain or request to join one of the active teams below.
              </Text>
              <Button
                label="Create a Team"
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('CreateTeam')}
              />
            </Card>
          )}

          {/* Available Teams */}
          <SectionTitle title={`Find ${activeSport === 'All sport' ? '' : activeSport} teams`} style={{ marginTop: 16, marginBottom: 12 }} />
          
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
    </ErrorBoundary>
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
