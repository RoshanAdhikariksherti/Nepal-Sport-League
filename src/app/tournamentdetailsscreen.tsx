import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, Share, TextInput, RefreshControl, Platform } from 'react-native';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';
import { Screen, Card, Button, SectionTitle, EmptyState, ErrorState, useToast } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { ListSkeleton } from '@/components/shimmer';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { buildTournamentInviteShareMessage } from '@/lib/share-links';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';

type League = {
  id: string;
  name: string;
  sport_id: number;
  description: string | null;
  starts_on: string;
  ends_on: string;
  registration_closes_at: string | null;
  status: string;
  created_by?: string | null;
  invite_code?: string | null;
  teams_count?: number;
  my_team_joined?: boolean;
};
type Team = { id: string; name: string };

function extractVenueName(description?: string | null): string | null {
  if (!description) return null;
  const match = description.match(/Venue:\s*([^·—\n]+)/i);
  const name = match?.[1]?.trim();
  return name ? name : null;
}

export default function TournamentDetailsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    tourCard: { padding: 16, marginBottom: 16 },
    name: {},
    meta: { fontSize: 12, marginTop: 4 },
    desc: { fontSize: 13, marginTop: 8, lineHeight: 19 },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
    statusPill: { fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 0.4 },
    teamRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 8 },
    teamName: { flex: 1, fontSize: 14 },
    pickerCard: { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, padding: 10, marginBottom: 12 },
    pickerTitle: { fontSize: 12, fontWeight: 'bold', marginBottom: 6 },
    pickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
    pickerName: { flex: 1, fontSize: 13 },
    msg: { fontSize: 12, marginTop: 8, lineHeight: 17 },
    actions: { gap: 8, marginTop: 4, paddingBottom: 28 },
  }), [colors]);

  const router = useRouter();
  const navigation = useAppNavigation();
  const params = useLocalSearchParams<{ id?: string; code?: string }>();
  const toast = useToast();
  const adminState = usePlatformAdmin();
  const { location: userLocation } = useLiveUserLocation(false);
  const [selectedId, setSelectedId] = useState('');
  const [availableTournaments, setAvailableTournaments] = useState<League[]>([]);
  const [tournament, setTournament] = useState<League | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [candidates, setCandidates] = useState<Team[]>([]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [teamQuery, setTeamQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Team[]>([]);
  const [invitingTeamId, setInvitingTeamId] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState(params.code ? String(params.code) : '');

  const activeId = params.id ? String(params.id) : selectedId;

  const handleGenerateFixtures = () => {
    if (!tournament) return;
    if (teams.length < 2) {
      Alert.alert('Cannot generate fixtures', 'At least 2 teams must register before generating round-robin fixtures.');
      return;
    }

    Alert.alert(
      'Generate Round-Robin Fixtures?',
      `This will schedule matches between all ${teams.length} registered teams and activate ${tournament.name}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate Fixtures',
          onPress: () => {
            void (async () => {
              setGenerating(true);
              try {
                const { data, error } = await supabase.rpc('generate_league_fixtures', {
                  p_league_id: tournament.id,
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
                setTournament((prev) => prev ? { ...prev, status: 'active' } : null);
              } catch (err) {
                const errorText = friendlyError(err);
                toast.error(errorText, 'Generation Failed');
                Alert.alert('Could not generate fixtures', errorText);
              } finally {
                setGenerating(false);
              }
            })();
          },
        },
      ]
    );
  };

  const loadTournament = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      if (!activeId) {
        const { data: listData, error: listErr } = await supabase.rpc('list_leagues', { p_sport: null, p_status: null });
        if (listErr) throw listErr;
        setAvailableTournaments((listData ?? []) as League[]);
        setTournament(null);
        setTeams([]);
        return;
      }

      const [listRes, directRes, ltRes, authRes] = await Promise.all([
        supabase.rpc('list_leagues', { p_sport: null, p_status: null }),
        supabase.from('leagues').select('*').eq('id', activeId).maybeSingle(),
        supabase.from('league_teams').select('team_id').eq('league_id', activeId).limit(32),
        supabase.auth.getUser(),
      ]);
      if (directRes.error) throw directRes.error;
      const found = (listRes.data ?? []).find((row: any) => row.id === activeId);
      const merged = directRes.data || found ? ({ ...(directRes.data as any), ...(found as any) } as League) : null;
      setTournament(merged);
      setInviteCode((directRes.data as any)?.invite_code ?? null);
      setViewerId(authRes.data.user?.id ?? null);
      const ids = (ltRes.data ?? []).map((row) => row.team_id);
      if (ids.length) {
        const { data: teamsData } = await supabase.from('teams').select('id, name').in('id', ids);
        setTeams((teamsData as Team[] | null) ?? []);
      } else {
        setTeams([]);
      }
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeId]);

  useFocusEffect(
    useCallback(() => {
      void loadTournament();
    }, [loadTournament]),
  );

  const handleRegister = useCallback(async () => {
    if (!tournament || tournament.my_team_joined || registering) return;
    setRegistering(true);
    setMsg(null);
    setCandidates([]);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Please sign in again.');
      const { data, error } = await supabase
        .from('team_members')
        .select('team_id, role, teams!inner(name, sport_id, status)')
        .eq('user_id', auth.user.id)
        .eq('teams.status', 'active');
      if (error) throw error;
      const rows = (data ?? []) as unknown as {
        team_id: string;
        role: string;
        teams: { name: string; sport_id: number } | { name: string; sport_id: number }[];
      }[];
      const options: Team[] = [];
      for (const row of rows) {
        const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
        if (hasTeamAdminRole(row.role) && team.sport_id === tournament.sport_id) {
          options.push({ id: row.team_id, name: team.name });
        }
      }
      if (!options.length) {
        setMsg({ kind: 'err', text: 'You need to be a team admin, captain, or vice-captain in this sport to register.' });
      } else if (options.length === 1) {
        setCandidates(options);
        setMsg({ kind: 'ok', text: `Register with ${options[0].name}? Tap it to confirm.` });
      } else {
        setCandidates(options);
        setMsg({ kind: 'ok', text: 'Pick the team you want to register:' });
      }
    } catch (cause) {
      setMsg({ kind: 'err', text: friendlyError(cause) });
    } finally {
      setRegistering(false);
    }
  }, [tournament, registering]);

  const doJoin = useCallback(async (teamId: string, teamName: string) => {
    if (!tournament) return;
    setRegistering(true);
    setMsg(null);
    try {
      const { error } = await supabase.rpc('join_league', {
        p_league_id: tournament.id,
        p_team_id: teamId,
      });
      if (error) throw error;
      setTournament({ ...tournament, my_team_joined: true, teams_count: (tournament.teams_count ?? teams.length) + 1 });
      setTeams((current) => current.some((row) => row.id === teamId) ? current : [...current, { id: teamId, name: teamName }]);
      setCandidates([]);
      setMsg({ kind: 'ok', text: `${teamName} is registered for ${tournament.name}.` });
    } catch (cause) {
      setMsg({ kind: 'err', text: friendlyError(cause) });
    } finally {
      setRegistering(false);
    }
  }, [tournament, teams.length]);

  const isOrganizer = adminState === 'yes' || (!!viewerId && tournament?.created_by === viewerId);

  const handleGenerateInviteCode = async () => {
    if (!tournament) return;
    const { data, error } = await supabase.rpc('get_or_create_league_invite_code', { p_league_id: tournament.id });
    if (error) {
      Alert.alert('Could not get invite code', friendlyError(error));
      return;
    }
    setInviteCode(String(data));
    toast.success('Tournament invite code ready!', 'Invite Ready');
  };

  const handleSearchTeamsToInvite = async () => {
    if (!tournament || !teamQuery.trim()) return;
    const { data, error } = await supabase.rpc('search_teams', {
      p_q: teamQuery.trim(),
      p_sport: tournament.sport_id,
      p_sort: 'top',
      p_limit: 8,
      p_offset: 0,
    });
    if (error) {
      Alert.alert('Search failed', friendlyError(error));
      return;
    }
    const existingIds = new Set(teams.map((t) => t.id));
    setSearchResults(((data ?? []) as Team[]).filter((t) => !existingIds.has(t.id)));
  };

  const handleInviteTeam = async (team: Team) => {
    if (!tournament || invitingTeamId) return;
    setInvitingTeamId(team.id);
    const { error } = await supabase.rpc('invite_team_to_league', {
      p_league_id: tournament.id,
      p_team_id: team.id,
    });
    setInvitingTeamId(null);
    if (error) {
      Alert.alert('Could not invite team', friendlyError(error));
      return;
    }
    toast.success(`Invited ${team.name} to ${tournament.name}!`, 'Team Invited');
    setSearchResults((prev) => prev.filter((t) => t.id !== team.id));
  };

  const handleJoinByCode = async () => {
    if (!tournament || !joinCodeInput.trim()) return;
    setRegistering(true);
    try {
      const { data: myTeams } = await supabase.rpc('list_my_teams');
      const eligible = ((myTeams ?? []) as { team_id: string; name: string; sport_id: number; role: string }[])
        .filter((t) => hasTeamAdminRole(t.role) && t.sport_id === tournament.sport_id);
      if (!eligible.length) {
        Alert.alert('No eligible team', 'You need to be an admin, captain, vice-captain, or coach of a team in this sport.');
        return;
      }
      const { error } = await supabase.rpc('join_league_by_code', {
        p_invite_code: joinCodeInput.trim(),
        p_team_id: eligible[0].team_id,
      });
      if (error) throw error;
      toast.success(`${eligible[0].name} joined ${tournament.name}!`, 'Registered');
      setTournament({ ...tournament, my_team_joined: true, teams_count: (tournament.teams_count ?? teams.length) + 1 });
      setTeams((prev) => prev.some((t) => t.id === eligible[0].team_id) ? prev : [...prev, { id: eligible[0].team_id, name: eligible[0].name }]);
    } catch (cause) {
      Alert.alert('Could not join', friendlyError(cause));
    } finally {
      setRegistering(false);
    }
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: colors.text }]}>Tournament</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh tournament" onPress={() => void loadTournament(true)}>
        <Ionicons name="refresh" size={20} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  if (loading) return <Screen header={header}><View style={{ padding: 16 }}><ListSkeleton rows={4} /></View></Screen>;
  if (loadError) {
    return (
      <Screen header={header}>
        <View style={{ padding: 16 }}>
          <ErrorState title="Could not load tournament" message={loadError} onRetry={() => void loadTournament()} />
        </View>
      </Screen>
    );
  }
  if (!activeId) {
    return (
      <Screen header={header}>
        <ScrollView
          style={styles.container}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadTournament(true)} tintColor={colors.accent} />}
        >
          {availableTournaments.length === 0 ? (
            <EmptyState
              emoji="🏆"
              title="No tournaments yet"
              subtitle="Create or browse tournaments to view details and register teams."
              actions={
                <>
                  <Button label="Browse Tournaments" variant="primary" size="sm" onPress={() => router.replace('/findtournscreen')} />
                  <Button label="Create Tournament" variant="outline" size="sm" onPress={() => router.push('/createtournamentscreen')} />
                </>
              }
            />
          ) : (
            <View style={{ paddingBottom: 24 }}>
              <SectionTitle title="Select a tournament" subtitle={`${availableTournaments.length} available`} />
              {availableTournaments.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.teamRow}
                  onPress={() => setSelectedId(item.id)}
                >
                  <Ionicons name="trophy" size={18} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.teamName, { color: colors.text, fontWeight: '700' }]}>{item.name}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {new Date(item.starts_on).toLocaleDateString()} · {item.status}
                      {typeof item.teams_count === 'number' ? ` · ${item.teams_count} teams` : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      </Screen>
    );
  }
  if (!tournament) {
    return (
      <Screen header={header}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 16 }}>
          <EmptyState emoji="🏆" title="Tournament not found" subtitle="This tournament may have been removed." />
          <Button label="Browse Tournaments" variant="primary" size="md" onPress={() => router.replace('/findtournscreen')} style={{ marginTop: 16 }} />
        </View>
      </Screen>
    );
  }

  const venueName = extractVenueName(tournament.description);
  const statusColor =
    tournament.status === 'active' ? colors.success :
    tournament.status === 'cancelled' ? colors.dangerSoft ?? colors.textMuted :
    colors.primary;

  return (
    <Screen header={header}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadTournament(true)} tintColor={colors.accent} />}
      >
        <Card style={styles.tourCard}>
          <Text style={[styles.name, { color: colors.text, fontSize: 20, fontWeight: 'bold' }]}>{tournament.name}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {new Date(tournament.starts_on).toLocaleDateString()} → {new Date(tournament.ends_on).toLocaleDateString()}
            {tournament.registration_closes_at
              ? ` · Register by ${new Date(tournament.registration_closes_at).toLocaleDateString()}`
              : ''}
          </Text>
          <View style={styles.statusRow}>
            <Ionicons name="trophy" size={13} color={statusColor} />
            <Text style={[styles.statusPill, { color: statusColor }]}>{tournament.status}</Text>
          </View>
          {tournament.description ? (
            <Text style={[styles.desc, { color: colors.textSecondary }]}>{tournament.description}</Text>
          ) : null}
          {venueName ? (
            <GroundLocationActions groundName={venueName} userLocation={userLocation} />
          ) : null}
        </Card>

        <SectionTitle
          title="Teams"
          subtitle={`${tournament.teams_count ?? teams.length} registered`}
        />
        {teams.length > 0 ? teams.map((t) => (
          <TouchableOpacity key={t.id} style={styles.teamRow} onPress={() => router.navigate({ pathname: '/teamprofiledetailscreen', params: { id: t.id } })}>
            <Ionicons name="shield" size={16} color={colors.primary} />
            <Text style={[styles.teamName, { color: colors.text }]}>{t.name}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )) : (
          <Text style={[styles.meta, { color: colors.textMuted, marginBottom: 12 }]}>
            No teams registered yet. Register your team or invite participants below.
          </Text>
        )}

        {candidates.length ? (
          <View style={styles.pickerCard}>
            {candidates.map((team) => (
              <TouchableOpacity
                key={team.id}
                accessibilityRole="button"
                style={styles.pickerRow}
                disabled={registering}
                onPress={() => void doJoin(team.id, team.name)}
              >
                <Ionicons name="shield-outline" size={16} color={colors.primary} />
                <Text style={[styles.pickerName, { color: colors.text }]}>{team.name}</Text>
                <Text style={{ color: colors.primary, fontWeight: 'bold', fontSize: 12 }}>{registering ? '…' : 'Register'}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {msg ? (
          <Text style={[styles.msg, { color: msg.kind === 'ok' ? colors.success : colors.dangerSoft }]}>{msg.text}</Text>
        ) : null}

        {isOrganizer ? (
          <Card style={[styles.tourCard, { marginTop: 12 }]}>
            <Text style={[styles.pickerTitle, { color: colors.text, fontSize: 14 }]}>Connect Participating Teams</Text>
            <Text style={[styles.meta, { color: colors.textMuted, marginBottom: 10 }]}>
              Share your tournament code or search teams to invite them directly.
            </Text>
            {inviteCode ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Text selectable style={{ flex: 1, color: colors.primary, fontWeight: 'bold', fontSize: 15 }}>{inviteCode}</Text>
                <Button label="Copy" variant="outline" size="sm" onPress={() => { void Clipboard.setStringAsync(inviteCode); toast.success('Code copied!'); }} />
                <Button
                  label="Share"
                  variant="primary"
                  size="sm"
                  onPress={() => {
                    const shareMsg = buildTournamentInviteShareMessage({
                      tournamentId: tournament.id,
                      tournamentName: tournament.name,
                      inviteCode,
                    });
                    if (Platform.OS === 'web') {
                      void Clipboard.setStringAsync(shareMsg);
                      toast.success('Invite message copied to clipboard!');
                    } else {
                      void Share.share({ message: shareMsg });
                    }
                  }}
                />
              </View>
            ) : (
              <Button label="Get Tournament Invite Code" variant="outline" size="sm" onPress={() => void handleGenerateInviteCode()} style={{ marginBottom: 10 }} />
            )}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                style={{ flex: 1, backgroundColor: colors.surfaceAlt, color: colors.text, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 }}
                placeholder="Search team name to invite…"
                placeholderTextColor={colors.textMuted}
                value={teamQuery}
                onChangeText={setTeamQuery}
              />
              <Button label="Search" variant="soft" size="sm" onPress={() => void handleSearchTeamsToInvite()} />
            </View>
            {searchResults.map((team) => (
              <View key={team.id} style={[styles.pickerRow, { justifyContent: 'space-between', marginTop: 6 }]}>
                <Text style={[styles.pickerName, { color: colors.text }]}>{team.name}</Text>
                <Button
                  label={invitingTeamId === team.id ? '…' : 'Invite'}
                  variant="primary"
                  size="sm"
                  disabled={invitingTeamId === team.id}
                  onPress={() => void handleInviteTeam(team)}
                />
              </View>
            ))}
          </Card>
        ) : null}

        {!tournament.my_team_joined ? (
          <Card style={[styles.tourCard, { marginTop: 8 }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>Have a tournament invite code?</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                style={{ flex: 1, backgroundColor: colors.surfaceAlt, color: colors.text, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 }}
                placeholder="TRN-XXXXXX"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                value={joinCodeInput}
                onChangeText={setJoinCodeInput}
              />
              <Button label="Join" variant="primary" size="sm" loading={registering} onPress={() => void handleJoinByCode()} />
            </View>
          </Card>
        ) : null}

        <View style={styles.actions}>
          {adminState === 'yes' && teams.length >= 2 ? (
            <Button
              label="Generate Fixtures"
              variant="primary"
              size="sm"
              loading={generating}
              onPress={handleGenerateFixtures}
            />
          ) : null}
          <Button
            label={tournament.my_team_joined ? 'Your team is registered ✓' : 'Register for Tournament'}
            variant={tournament.my_team_joined ? 'soft' : 'primary'}
            size="sm"
            loading={registering}
            onPress={tournament.my_team_joined ? undefined : () => void handleRegister()}
          />
          <Button
            label="View Bracket"
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/bracketscreen', params: { id: tournament.id } } as any)}
          />
          <Button
            label="Dashboard"
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/tournamentdashboardscreen', params: { id: tournament.id } } as any)}
          />
          <Button
            label="League table"
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/leaguestandingsscreen', params: { leagueId: tournament.id } } as any)}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

