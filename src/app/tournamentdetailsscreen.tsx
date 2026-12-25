import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Share, TextInput, RefreshControl, Platform } from 'react-native';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '@/lib/supabase';
import { cachedRpc, invalidateLeagues, invalidateMatches } from '@/lib/queries';
import { friendlyError } from '@/lib/errors';
import { radii, control } from '@/theme/colors';
import { Screen, Card, Button, IconButton, SectionTitle, EmptyState, ErrorState, useToast, showToast, showConfirm } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { ListSkeleton } from '@/components/shimmer';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { buildTournamentInviteShareMessage } from '@/lib/share-links';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useLanguage } from '@/lib/i18n';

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
  const { tx } = useLanguage();
  const statusLabel = (s: string) => tx(s, s === 'open' ? 'खुला' : s === 'active' ? 'सक्रिय' : s === 'completed' ? 'सम्पन्न' : s === 'cancelled' ? 'रद्द' : s);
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
    teamRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, minHeight: control.touchTargetMin, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 8 },
    teamName: { flex: 1, fontSize: 14 },
    pressed: { opacity: 0.9 },
    offlineBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.warningSoft },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
    pickerCard: { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, padding: 10, marginBottom: 12 },
    pickerTitle: { fontSize: 12, fontWeight: 'bold', marginBottom: 6 },
    pickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, minHeight: control.touchTargetMin },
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
  const { isOnline } = useNetworkStatus();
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
  const [withdrawCandidates, setWithdrawCandidates] = useState<Team[]>([]);
  const [withdrawing, setWithdrawing] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [teamQuery, setTeamQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Team[]>([]);
  const [invitingTeamId, setInvitingTeamId] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState(params.code ? String(params.code) : '');

  const activeId = params.id ? String(params.id) : selectedId;

  const handleGenerateFixtures = async () => {
    if (!tournament) return;
    if (teams.length < 2) {
      showToast.info(tx('At least 2 teams must register before generating round-robin fixtures.', 'राउण्ड-रोबिन खेल तालिका बनाउनुअघि कम्तीमा २ टोली दर्ता हुनुपर्छ।'), tx('Cannot generate fixtures', 'खेल तालिका बनाउन सकिएन'));
      return;
    }

    const ok = await showConfirm({
      title: tx('Generate Round-Robin Fixtures?', 'राउण्ड-रोबिन खेल तालिका बनाउने?'),
      message: tx(`This will schedule matches between all ${teams.length} registered teams and activate ${tournament.name}.`, `यसले ${teams.length} दर्ता भएका सबै टोलीबीचका खेल तालिका बनाउनेछ र ${tournament.name} सक्रिय गर्नेछ।`),
      confirmText: tx('Generate Fixtures', 'खेल तालिका बनाउनुहोस्'),
      cancelText: tx('Cancel', 'रद्द'),
    });
    if (!ok) return;

    setGenerating(true);
    try {
      const { data, error } = await supabase.rpc('generate_league_fixtures', {
        p_league_id: tournament.id,
      });
      if (error) {
        if (error.message?.includes('fixtures_already_exist')) {
          throw new Error(tx('Fixtures have already been generated for this tournament.', 'यस प्रतियोगिताको खेल तालिका पहिले नै बनिसकेको छ।'));
        }
        throw error;
      }
      const result = data as any;
      toast.success(
        tx(`${result?.matches_created ?? 'Matches'} generated across ${result?.rounds ?? ''} rounds!`, `${result?.matches_created ?? 'खेलहरू'} ${result?.rounds ?? ''} चरणमा तयार भयो!`),
        tx('Fixtures Created', 'खेल तालिका बन्यो')
      );
      setTournament((prev) => prev ? { ...prev, status: 'active' } : null);
      invalidateMatches();
      invalidateLeagues();
    } catch (err) {
      const errorText = friendlyError(err);
      toast.error(errorText, tx('Generation Failed', 'बनाउन असफल'));
    } finally {
      setGenerating(false);
    }
  };

  const loadTournament = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      if (!activeId) {
        const { data: listData, error: listErr } = await cachedRpc('list_leagues', { p_sport: null, p_status: null }, 20000);
        if (listErr) throw listErr;
        setAvailableTournaments((listData ?? []) as League[]);
        setTournament(null);
        setTeams([]);
        return;
      }

      const [listRes, directRes, ltRes, authRes] = await Promise.all([
        cachedRpc('list_leagues', { p_sport: null, p_status: null }, 20000),
        supabase
          .from('leagues')
          .select('id, name, sport_id, description, starts_on, ends_on, registration_closes_at, status, created_by, invite_code, format, max_teams, ground_id')
          .eq('id', activeId)
          .maybeSingle(),
        supabase.from('league_teams').select('team_id').eq('league_id', activeId).limit(32),
        supabase.auth.getSession(),
      ]);
      if (directRes.error) throw directRes.error;
      const found = (listRes.data ?? []).find((row: any) => row.id === activeId);
      const merged = directRes.data || found ? ({ ...(directRes.data as any), ...(found as any) } as League) : null;
      setTournament(merged);
      setInviteCode((directRes.data as any)?.invite_code ?? null);
      setViewerId(authRes.data.session?.user?.id ?? null);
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
      if (!auth.user) throw new Error(tx('Please sign in again.', 'कृपया फेरि साइन इन गर्नुहोस्।'));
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
        setMsg({ kind: 'err', text: tx('You need to be a team admin, captain, or vice-captain in this sport to register.', 'दर्ता गर्न तपाईं यस खेलमा टोलीका व्यवस्थापक, कप्तान वा उप-कप्तान हुनुपर्छ।') });
      } else if (options.length === 1) {
        setCandidates(options);
        setMsg({ kind: 'ok', text: tx(`Register with ${options[0].name}? Tap it to confirm.`, `${options[0].name} बाट दर्ता गर्ने? पुष्टि गर्न ट्याप गर्नुहोस्।`) });
      } else {
        setCandidates(options);
        setMsg({ kind: 'ok', text: tx('Pick the team you want to register:', 'तपाईंले दर्ता गर्न चाहनुभएको टोली छान्नुहोस्:') });
      }
    } catch (cause) {
      setMsg({ kind: 'err', text: friendlyError(cause) });
    } finally {
      setRegistering(false);
    }
  }, [tournament, registering, tx]);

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
      invalidateLeagues();
      invalidateMatches();
      setTournament({ ...tournament, my_team_joined: true, teams_count: (tournament.teams_count ?? teams.length) + 1 });
      setTeams((current) => current.some((row) => row.id === teamId) ? current : [...current, { id: teamId, name: teamName }]);
      setCandidates([]);
      setMsg({ kind: 'ok', text: tx(`${teamName} is registered for ${tournament.name}.`, `${teamName} ${tournament.name} का लागि दर्ता भयो।`) });
    } catch (cause) {
      setMsg({ kind: 'err', text: friendlyError(cause) });
    } finally {
      setRegistering(false);
    }
  }, [tournament, teams.length, tx]);

  const isOrganizer = adminState === 'yes' || (!!viewerId && tournament?.created_by === viewerId);

  // Withdraw the caller's own team (leave_league). Mirrors the register flow:
  // resolves which of the caller's leadership teams in this sport are actually
  // registered here, then confirms + calls the RPC.
  const handleWithdraw = useCallback(async () => {
    if (!tournament || withdrawing) return;
    setWithdrawing(true);
    setMsg(null);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error(tx('Please sign in again.', 'कृपया फेरि साइन इन गर्नुहोस्।'));
      const { data: myTeams, error: myTeamsError } = await supabase.rpc('list_my_teams');
      if (myTeamsError) throw myTeamsError;
      const eligible = ((myTeams ?? []) as { team_id: string; name: string; sport_id: number; role: string }[])
        .filter((t) => hasTeamAdminRole(t.role) && t.sport_id === tournament.sport_id);
      const registered = new Set(teams.map((t) => t.id));
      const joined = eligible.filter((t) => registered.has(t.team_id));
      if (!joined.length) {
        setMsg({ kind: 'err', text: tx('None of your teams in this sport are registered here.', 'यस खेलमा तपाईंका कुनै टोली यहाँ दर्ता छैनन्।') });
      } else if (joined.length === 1) {
        setWithdrawCandidates(joined.map((t) => ({ id: t.team_id, name: t.name })));
        setMsg({ kind: 'ok', text: tx(`Withdraw ${joined[0].name}? Tap it to confirm.`, `${joined[0].name} लाई हटाउने? पुष्टि गर्न ट्याप गर्नुहोस्।`) });
      } else {
        setWithdrawCandidates(joined.map((t) => ({ id: t.team_id, name: t.name })));
        setMsg({ kind: 'ok', text: tx('Pick the team you want to withdraw:', 'हटाउन चाहनुभएको टोली छान्नुहोस्:') });
      }
    } catch (cause) {
      setMsg({ kind: 'err', text: friendlyError(cause) });
    } finally {
      setWithdrawing(false);
    }
  }, [tournament, withdrawing, teams, tx]);

  const doWithdraw = useCallback(async (teamId: string, teamName: string) => {
    if (!tournament || withdrawing) return;
    setWithdrawing(true);
    setMsg(null);
    try {
      const { error } = await supabase.rpc('leave_league', {
        p_league_id: tournament.id,
        p_team_id: teamId,
      });
      if (error) {
        if (error.message?.includes('fixtures_already_exist')) {
          throw new Error(tx('Fixtures are already generated — teams can no longer withdraw from this tournament.', 'खेल तालिका पहिले नै बनिसकेको छ — अब टोलीहरू यस प्रतियोगिताबाट हट्न सक्दैनन्।'));
        }
        if (error.message?.includes('league_closed')) {
          throw new Error(tx('This tournament is closed — teams can no longer withdraw.', 'यो प्रतियोगिता बन्द भइसकेको छ — अब टोली हट्न सक्दैन।'));
        }
        if (error.message?.includes('has_active_matches')) {
          throw new Error(tx('Your team has active matches or challenges in this tournament — withdraw them first.', 'तपाईंको टोलीसँग यस प्रतियोगितामा सक्रिय खेल वा चुनौती छन् — पहिले तिनीहरू हटाउनुहोस्।'));
        }
        throw error;
      }
      invalidateLeagues();
      invalidateMatches();
      setTournament({ ...tournament, my_team_joined: false, teams_count: Math.max(0, (tournament.teams_count ?? teams.length) - 1) });
      setTeams((current) => current.filter((t) => t.id !== teamId));
      setWithdrawCandidates([]);
      toast.success(tx(`${teamName} has withdrawn from ${tournament.name}.`, `${teamName} ${tournament.name} बाट हट्यो।`), tx('Team Withdrawn', 'टोली हट्यो'));
    } catch (cause) {
      showToast.error(friendlyError(cause), tx('Could not withdraw', 'हटाउन सकिएन'));
    } finally {
      setWithdrawing(false);
    }
  }, [tournament, withdrawing, teams.length, tx, toast]);

  const handleGenerateInviteCode = async () => {
    if (!tournament) return;
    try {
      const { data, error } = await supabase.rpc('get_or_create_league_invite_code', { p_league_id: tournament.id });
      if (error) {
        showToast.error(friendlyError(error), tx('Could not get invite code', 'निमन्त्रणा कोड लिन सकिएन'));
        return;
      }
      setInviteCode(String(data));
      toast.success(tx('Tournament invite code ready!', 'प्रतियोगिता निमन्त्रणा कोड तयार छ!'), tx('Invite Ready', 'निमन्त्रणा तयार'));
    } catch (cause) {
      showToast.error(friendlyError(cause), tx('Could not get invite code', 'निमन्त्रणा कोड लिन सकिएन'));
    }
  };

  const handleSearchTeamsToInvite = async () => {
    if (!tournament || !teamQuery.trim()) return;
    try {
      const { data, error } = await supabase.rpc('search_teams', {
        p_q: teamQuery.trim(),
        p_sport: tournament.sport_id,
        p_sort: 'top',
        p_limit: 8,
        p_offset: 0,
      });
      if (error) {
        showToast.error(friendlyError(error), tx('Search failed', 'खोज असफल'));
        return;
      }
      const existingIds = new Set(teams.map((t) => t.id));
      setSearchResults(((data ?? []) as Team[]).filter((t) => !existingIds.has(t.id)));
    } catch (cause) {
      showToast.error(friendlyError(cause), tx('Search failed', 'खोज असफल'));
    }
  };

  const handleInviteTeam = async (team: Team) => {
    if (!tournament || invitingTeamId) return;
    setInvitingTeamId(team.id);
    try {
      const { error } = await supabase.rpc('invite_team_to_league', {
        p_league_id: tournament.id,
        p_team_id: team.id,
      });
      if (error) {
        showToast.error(friendlyError(error), tx('Could not invite team', 'टोली निमन्त्रणा गर्न सकिएन'));
        return;
      }
      toast.success(tx(`Invited ${team.name} to ${tournament.name}!`, `${team.name} लाई ${tournament.name} मा निमन्त्रणा गरियो!`), tx('Team Invited', 'टोली निमन्त्रित'));
      setSearchResults((prev) => prev.filter((t) => t.id !== team.id));
    } catch (cause) {
      showToast.error(friendlyError(cause), tx('Could not invite team', 'टोली निमन्त्रणा गर्न सकिएन'));
    } finally {
      setInvitingTeamId(null);
    }
  };

  const handleJoinByCode = async () => {
    if (!tournament || !joinCodeInput.trim()) return;
    setRegistering(true);
    try {
      const { data: myTeams, error: myTeamsError } = await supabase.rpc('list_my_teams');
      if (myTeamsError) throw myTeamsError;
      const eligible = ((myTeams ?? []) as { team_id: string; name: string; sport_id: number; role: string }[])
        .filter((t) => hasTeamAdminRole(t.role) && t.sport_id === tournament.sport_id);
      if (!eligible.length) {
        showToast.info(tx('You need to be an admin, captain, vice-captain, or coach of a team in this sport.', 'तपाईं यस खेलमा कुनै टोलीका व्यवस्थापक, कप्तान, उप-कप्तान वा प्रशिक्षक हुनुपर्छ।'), tx('No eligible team', 'कुनै योग्य टोली छैन'));
        return;
      }
      const { error } = await supabase.rpc('join_league_by_code', {
        p_invite_code: joinCodeInput.trim(),
        p_team_id: eligible[0].team_id,
      });
      if (error) throw error;
      invalidateLeagues();
      invalidateMatches();
      toast.success(tx(`${eligible[0].name} joined ${tournament.name}!`, `${eligible[0].name} ${tournament.name} मा सामेल भयो!`), tx('Registered', 'दर्ता भयो'));
      setTournament({ ...tournament, my_team_joined: true, teams_count: (tournament.teams_count ?? teams.length) + 1 });
      setTeams((prev) => prev.some((t) => t.id === eligible[0].team_id) ? prev : [...prev, { id: eligible[0].team_id, name: eligible[0].name }]);
    } catch (cause) {
      showToast.error(friendlyError(cause), tx('Could not join', 'सामेल हुन सकिएन'));
    } finally {
      setRegistering(false);
    }
  };

  const header = (
    <View style={styles.header}>
      <IconButton
        variant="ghost"
        icon="chevron-back"
        accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
        onPress={navigation.goBack}
      />
      <Text style={[styles.title, { color: colors.text }]}>{tx('Tournament', 'प्रतियोगिता')}</Text>
      <IconButton
        variant="ghost"
        icon="refresh"
        accessibilityLabel={tx('Refresh tournament', 'प्रतियोगिता ताजा गर्नुहोस्')}
        onPress={() => void loadTournament(true)}
      />
    </View>
  );

  if (loading) return <Screen header={header}><View style={{ padding: 16 }}><ListSkeleton rows={4} /></View></Screen>;
  if (loadError) {
    return (
      <Screen header={header}>
        <View style={{ padding: 16 }}>
          <ErrorState title={tx('Could not load tournament', 'प्रतियोगिता लोड गर्न सकिएन')} message={loadError} onRetry={() => void loadTournament()} />
        </View>
      </Screen>
    );
  }
  if (!activeId) {
    return (
      <Screen header={header} scroll={false}>
        <ScrollView
          style={styles.container}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadTournament(true)} tintColor={colors.accent} />}
        >
          {!isOnline && availableTournaments.length ? (
            <View style={styles.offlineBar} accessibilityRole="alert">
              <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
              <Text style={styles.offlineText}>
                {tx('Offline — showing cached tournaments.', 'अफलाइन — भण्डारित प्रतियोगिताहरू देखाइँदैछ।')}
              </Text>
            </View>
          ) : null}
          {availableTournaments.length === 0 ? (
            <EmptyState
              emoji="🏆"
              title={tx('No tournaments yet', 'अहिलेसम्म कुनै प्रतियोगिता छैन')}
              subtitle={tx('Create or browse tournaments to view details and register teams.', 'विवरण हेर्न र टोली दर्ता गर्न प्रतियोगिता बनाउनुहोस् वा खोज्नुहोस्।')}
              actions={
                <>
                  <Button label={tx('Browse Tournaments', 'प्रतियोगिताहरू हेर्नुहोस्')} variant="primary" size="sm" onPress={() => router.replace('/findtournscreen')} />
                  <Button label={tx('Create Tournament', 'प्रतियोगिता बनाउनुहोस्')} variant="outline" size="sm" onPress={() => router.push('/createtournamentscreen')} />
                </>
              }
            />
          ) : (
            <View style={{ paddingBottom: 24 }}>
              <SectionTitle title={tx('Select a tournament', 'प्रतियोगिता छान्नुहोस्')} subtitle={`${availableTournaments.length} ${tx('available', 'उपलब्ध')}`} />
              {availableTournaments.slice(0, 40).map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${tx('Open', 'खोल्नुहोस्')} ${item.name}`}
                  style={({ pressed }) => [styles.teamRow, pressed && styles.pressed]}
                  onPress={() => setSelectedId(item.id)}
                >
                  <Ionicons name="trophy" size={18} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.teamName, { color: colors.text, fontWeight: '700' }]} numberOfLines={2}>{item.name}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {new Date(item.starts_on).toLocaleDateString()} · {statusLabel(item.status)}
                      {typeof item.teams_count === 'number' ? ` · ${item.teams_count} ${tx('teams', 'टोलीहरू')}` : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </Pressable>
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
          <EmptyState emoji="🏆" title={tx('Tournament not found', 'प्रतियोगिता भेटिएन')} subtitle={tx('This tournament may have been removed.', 'यो प्रतियोगिता हटाइएको हुन सक्छ।')} />
          <Button label={tx('Browse Tournaments', 'प्रतियोगिताहरू हेर्नुहोस्')} variant="primary" size="md" onPress={() => router.replace('/findtournscreen')} style={{ marginTop: 16 }} />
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
    <Screen header={header} scroll={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadTournament(true)} tintColor={colors.accent} />}
      >
        {!isOnline ? (
          <View style={styles.offlineBar} accessibilityRole="alert">
            <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
            <Text style={styles.offlineText}>
              {tx('Offline — showing cached tournament data.', 'अफलाइन — भण्डारित प्रतियोगिता डाटा देखाइँदैछ।')}
            </Text>
          </View>
        ) : null}
        <Card style={styles.tourCard}>
          <Text style={[styles.name, { color: colors.text, fontSize: 20, fontWeight: 'bold' }]}>{tournament.name}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {new Date(tournament.starts_on).toLocaleDateString()} → {new Date(tournament.ends_on).toLocaleDateString()}
            {tournament.registration_closes_at
              ? ` · ${tx('Register by', 'दर्ता अन्तिम मिति')} ${new Date(tournament.registration_closes_at).toLocaleDateString()}`
              : ''}
          </Text>
          <View style={styles.statusRow}>
            <Ionicons name="trophy" size={13} color={statusColor} />
            <Text style={[styles.statusPill, { color: statusColor }]}>{statusLabel(tournament.status)}</Text>
          </View>
          {tournament.description ? (
            <Text style={[styles.desc, { color: colors.textSecondary }]}>{tournament.description}</Text>
          ) : null}
          {venueName ? (
            <GroundLocationActions groundName={venueName} userLocation={userLocation} />
          ) : null}
        </Card>

        <SectionTitle
          title={tx('Teams', 'टोलीहरू')}
          subtitle={`${tournament.teams_count ?? teams.length} ${tx('registered', 'दर्ता भएका')}`}
        />
        {teams.length > 0 ? teams.map((t) => (
          <Pressable
            key={t.id}
            accessibilityRole="button"
            accessibilityLabel={`${tx('View team', 'टोली हेर्नुहोस्')} ${t.name}`}
            style={({ pressed }) => [styles.teamRow, pressed && styles.pressed]}
            onPress={() => router.navigate({ pathname: '/teamprofiledetailscreen', params: { id: t.id } })}
          >
            <Ionicons name="shield" size={16} color={colors.primary} />
            <Text style={[styles.teamName, { color: colors.text }]} numberOfLines={2}>{t.name}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </Pressable>
        )) : (
          <Text style={[styles.meta, { color: colors.textMuted, marginBottom: 12 }]}>
            {tx('No teams registered yet. Register your team or invite participants below.', 'अहिलेसम्म कुनै टोली दर्ता भएको छैन। तल आफ्नो टोली दर्ता गर्नुहोस् वा सहभागीलाई निमन्त्रणा गर्नुहोस्।')}
          </Text>
        )}

        {candidates.length ? (
          <View style={styles.pickerCard}>
            {candidates.map((team) => (
              <Pressable
                key={team.id}
                accessibilityRole="button"
                accessibilityLabel={`${tx('Register', 'दर्ता गर्नुहोस्')} ${team.name}`}
                style={({ pressed }) => [styles.pickerRow, pressed && !registering && styles.pressed]}
                disabled={registering}
                onPress={() => void doJoin(team.id, team.name)}
              >
                <Ionicons name="shield-outline" size={16} color={colors.primary} />
                <Text style={[styles.pickerName, { color: colors.text }]} numberOfLines={2}>{team.name}</Text>
                <Text style={{ color: colors.primary, fontWeight: 'bold', fontSize: 12 }}>{registering ? '…' : tx('Register', 'दर्ता गर्नुहोस्')}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {msg ? (
          <Text style={[styles.msg, { color: msg.kind === 'ok' ? colors.success : colors.dangerSoft }]}>{msg.text}</Text>
        ) : null}

        {isOrganizer ? (
          <Card style={[styles.tourCard, { marginTop: 12 }]}>
            <Text style={[styles.pickerTitle, { color: colors.text, fontSize: 14 }]}>{tx('Connect Participating Teams', 'सहभागी टोलीहरू जोड्नुहोस्')}</Text>
            <Text style={[styles.meta, { color: colors.textMuted, marginBottom: 10 }]}>
              {tx('Share your tournament code or search teams to invite them directly.', 'आफ्नो प्रतियोगिता कोड सेयर गर्नुहोस् वा टोली खोजी सिधै निमन्त्रणा गर्नुहोस्।')}
            </Text>
            {inviteCode ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Text selectable style={{ flex: 1, color: colors.primary, fontWeight: 'bold', fontSize: 15 }}>{inviteCode}</Text>
                <Button label={tx('Copy', 'कपी')} variant="outline" size="sm" onPress={() => { void Clipboard.setStringAsync(inviteCode); toast.success(tx('Code copied!', 'कोड कपी भयो!')); }} />
                <Button
                  label={tx('Share', 'सेयर')}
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
                      toast.success(tx('Invite message copied to clipboard!', 'निमन्त्रणा सन्देश क्लिपबोर्डमा कपी भयो!'));
                    } else {
                      void Share.share({ message: shareMsg });
                    }
                  }}
                />
              </View>
            ) : (
              <Button label={tx('Get Tournament Invite Code', 'प्रतियोगिता निमन्त्रणा कोड पाउनुहोस्')} variant="outline" size="sm" onPress={() => void handleGenerateInviteCode()} style={{ marginBottom: 10 }} />
            )}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                style={{ flex: 1, backgroundColor: colors.surfaceAlt, color: colors.text, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 11, fontSize: 13, minHeight: control.touchTargetMin }}
                accessibilityLabel={tx('Search team name to invite', 'निमन्त्रणा गर्न टोलीको नाम खोज्नुहोस्')}
                placeholder={tx('Search team name to invite…', 'निमन्त्रणा गर्न टोलीको नाम खोज्नुहोस्…')}
                placeholderTextColor={colors.textMuted}
                value={teamQuery}
                onChangeText={setTeamQuery}
              />
              <Button label={tx('Search', 'खोज्नुहोस्')} variant="soft" size="sm" onPress={() => void handleSearchTeamsToInvite()} />
            </View>
            {searchResults.length === 0 ? (
              <EmptyState
                emoji="🔍"
                title={tx('No teams found', 'कुनै टोली भेटिएन')}
                subtitle={tx('Search by team name to invite them to this tournament.', 'यो प्रतियोगितामा निमन्त्रणा गर्न टोलीको नामबाट खोज्नुहोस्।')}
              />
            ) : searchResults.map((team) => (
              <View key={team.id} style={[styles.pickerRow, { justifyContent: 'space-between', marginTop: 6 }]}>
                <Text style={[styles.pickerName, { color: colors.text }]}>{team.name}</Text>
                <Button
                  label={invitingTeamId === team.id ? '…' : tx('Invite', 'निमन्त्रणा')}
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
            <Text style={[styles.pickerTitle, { color: colors.text }]}>{tx('Have a tournament invite code?', 'प्रतियोगिता निमन्त्रणा कोड छ?')}</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                style={{ flex: 1, backgroundColor: colors.surfaceAlt, color: colors.text, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 11, fontSize: 13, minHeight: control.touchTargetMin }}
                accessibilityLabel={tx('Tournament invite code', 'प्रतियोगिता निमन्त्रणा कोड')}
                placeholder="TRN-XXXXXX"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                value={joinCodeInput}
                onChangeText={setJoinCodeInput}
              />
              <Button label={tx('Join', 'सामेल')} variant="primary" size="sm" loading={registering} onPress={() => void handleJoinByCode()} />
            </View>
          </Card>
        ) : null}

        {withdrawCandidates.length ? (
          <View style={styles.pickerCard}>
            {withdrawCandidates.map((team) => (
              <Pressable
                key={team.id}
                accessibilityRole="button"
                accessibilityLabel={`${tx('Withdraw', 'हटाउनुहोस्')} ${team.name}`}
                style={({ pressed }) => [styles.pickerRow, pressed && !withdrawing && styles.pressed]}
                disabled={withdrawing}
                onPress={() => void doWithdraw(team.id, team.name)}
              >
                <Ionicons name="log-out-outline" size={16} color={colors.danger} />
                <Text style={[styles.pickerName, { color: colors.text }]} numberOfLines={2}>{team.name}</Text>
                <Text style={{ color: colors.danger, fontWeight: 'bold', fontSize: 12 }}>{withdrawing ? '…' : tx('Withdraw', 'हटाउनुहोस्')}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={styles.actions}>
          {isOrganizer && teams.length >= 2 ? (
            <Button
              label={tx('Generate Fixtures', 'खेल तालिका बनाउनुहोस्')}
              variant="primary"
              size="sm"
              loading={generating}
              onPress={handleGenerateFixtures}
            />
          ) : null}
          <Button
            label={tournament.my_team_joined ? tx('Your team is registered ✓', 'तपाईंको टोली दर्ता भयो ✓') : tx('Register for Tournament', 'प्रतियोगितामा दर्ता हुनुहोस्')}
            variant={tournament.my_team_joined ? 'soft' : 'primary'}
            size="sm"
            loading={registering}
            disabled={tournament.my_team_joined}
            onPress={tournament.my_team_joined ? undefined : () => void handleRegister()}
          />
          {tournament.my_team_joined ? (
            <Button
              label={tx('Withdraw your team', 'तपाईंको टोली हटाउनुहोस्')}
              variant="outline"
              size="sm"
              loading={withdrawing}
              onPress={() => void handleWithdraw()}
            />
          ) : null}
          <Button
            label={tx('View Bracket', 'ब्र्याकेट हेर्नुहोस्')}
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/bracketscreen', params: { id: tournament.id } } as any)}
          />
          <Button
            label={tx('Fixtures', 'खेल तालिका')}
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/fixturesscreen', params: { id: tournament.id } } as any)}
          />
          <Button
            label={tx('Dashboard', 'ड्यासबोर्ड')}
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/tournamentdashboardscreen', params: { id: tournament.id } } as any)}
          />
          <Button
            label={tx('League table', 'अङ्कतालिका')}
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/leaguestandingsscreen', params: { leagueId: tournament.id } } as any)}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}
