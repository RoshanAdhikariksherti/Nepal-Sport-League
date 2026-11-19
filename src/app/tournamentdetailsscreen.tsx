import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';
import { Screen, Card, Button, SectionTitle, useToast } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { ListSkeleton } from '@/components/shimmer';

type League = {
  id: string;
  name: string;
  sport_id: number;
  description: string | null;
  starts_on: string;
  ends_on: string;
  registration_closes_at: string | null;
  status: string;
  teams_count?: number;
  my_team_joined?: boolean;
};
type Team = { id: string; name: string };

export default function TournamentDetailsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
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
  actions: { gap: 8, marginTop: 4 },
}), [colors]);

  const router = useRouter();
  const params = useLocalSearchParams();
  const toast = useToast();
  const adminState = usePlatformAdmin();
  const [tournament, setTournament] = useState<League | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [candidates, setCandidates] = useState<Team[]>([]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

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

  useEffect(() => {
    let active = true;
    void (async () => {
      const leagueId = String(params.id ?? '');
      const [listRes, directRes, ltRes] = await Promise.all([
        supabase.rpc('list_leagues', { p_sport: null, p_status: null }),
        supabase.from('leagues').select('*').eq('id', leagueId).maybeSingle(),
        supabase.from('league_teams').select('team_id').eq('league_id', leagueId).limit(20),
      ]);
      if (!active) return;
      const found = (listRes.data ?? []).find((row: any) => row.id === leagueId);
      setTournament((found as League) ?? (directRes.data as League) ?? null);
      const ids = (ltRes.data ?? []).map((row) => row.team_id);
      if (ids.length) {
        const { data: teamsData } = await supabase.from('teams').select('id, name').in('id', ids);
        if (active && teamsData) setTeams(teamsData as Team[]);
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [params.id]);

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
        if (['admin', 'captain', 'vice_captain'].includes(row.role) && team.sport_id === tournament.sport_id) {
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
      // Reflect the registration immediately instead of waiting for a remount.
      setTeams((current) => current.some((row) => row.id === teamId) ? current : [...current, { id: teamId, name: teamName }]);
      setCandidates([]);
      setMsg({ kind: 'ok', text: `${teamName} is registered for ${tournament.name}.` });
    } catch (cause) {
      setMsg({ kind: 'err', text: friendlyError(cause) });
    } finally {
      setRegistering(false);
    }
  }, [tournament, teams.length]);

  if (loading) return <Screen><ListSkeleton rows={4} /></Screen>;
  if (!tournament) return <Screen><Text style={{ color: colors.textMuted }}>Tournament not found</Text></Screen>;

  const statusColor =
    tournament.status === 'active' ? colors.success :
    tournament.status === 'cancelled' ? colors.dangerSoft ?? colors.textMuted :
    colors.primary;

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Tournament</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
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
        </Card>

        <SectionTitle
          title="Teams"
          subtitle={`${tournament.teams_count ?? teams.length} registered`}
        />
        {teams.map((t) => (
          <TouchableOpacity key={t.id} style={styles.teamRow} onPress={() => router.navigate({ pathname: '/teamprofiledetailscreen', params: { id: t.id } })}>
            <Ionicons name="shield" size={16} color={colors.primary} />
            <Text style={[styles.teamName, { color: colors.text }]}>{t.name}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ))}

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
            onPress={() => router.push({ pathname: '/bracketscreen', params: { id: String(params.id ?? '') } } as any)}
          />
          <Button
            label="Dashboard"
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/tournamentdashboardscreen', params: { id: String(params.id ?? '') } } as any)}
          />
          <Button
            label="League table"
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/leaguestandingsscreen', params: { leagueId: String(params.id ?? '') } } as any)}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}
