import React, { useCallback, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RefreshControl, ScrollView, StyleSheet, Text, Pressable, View, Share, Platform } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { control, spacing } from '@/theme/colors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { Screen, EmptyState, ErrorState, Button, Pill, Select, IconButton, useToast } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ListSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';

const BYE = 'Bye';

const bracketStorageKey = (id: string) => `nsl:bracket:${id}`;

type MatchInfo = {
  id: string;
  team_a: string;
  team_b: string;
  status: string;
  score_a: number | null;
  score_b: number | null;
  winner: 'team_a' | 'team_b' | 'draw' | 'no_result' | null;
  result_confirmed: boolean;
};

type TournamentSummary = {
  id: string;
  name: string;
  status: string;
  starts_on: string;
  ends_on: string;
  teams_count?: number;
};

function padToPowerOfTwo(names: string[]): string[] {
  if (names.length <= 2) return [...names, BYE].slice(0, 2);
  let size = 2;
  while (size < names.length) size *= 2;
  const teams = names.slice(0, size);
  while (teams.length < size) teams.push(BYE);
  return teams;
}

function roundTitle(roundIndex: number, totalRounds: number, tx: (en: string, ne: string) => string): string {
  const fromEnd = totalRounds - roundIndex;
  if (fromEnd === 1) return tx('Final', 'फाइनल');
  if (fromEnd === 2) return tx('Semifinals', 'सेमिफाइनल');
  if (fromEnd === 3) return tx('Quarterfinals', 'क्वार्टरफाइनल');
  return tx(`Round ${roundIndex + 1}`, `चरण ${roundIndex + 1}`);
}

export default function BracketScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const navigation = useAppNavigation();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const params = useLocalSearchParams<{ id?: string }>();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => language === 'ne' ? nepali : english, [language]);

  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold', flex: 1 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    container: { paddingHorizontal: 16, paddingBottom: 32 },
    hint: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 12 },
    roundColumn: { width: 168, marginRight: 14 },
    roundTitle: { color: colors.accent, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 },
    matchCard: { backgroundColor: colors.surface, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 6, marginBottom: 10 },
    slot: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 8, borderRadius: 7, minHeight: control.touchTargetMin },
    winnerSlot: { backgroundColor: colors.primaryLight },
    slotName: { color: colors.text, fontSize: 12.5, flex: 1 },
    winnerName: { color: colors.primary, fontWeight: '800' },
    byeName: { color: colors.textMuted, fontStyle: 'italic' },
    champCard: { backgroundColor: colors.primaryLight, borderRadius: 12, borderWidth: 1, borderColor: colors.primary, padding: 16, marginTop: 6, alignItems: 'center' },
    champLabel: { color: colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' },
    champName: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 6, textAlign: 'center' },
    actions: { flexDirection: 'row', gap: 10, marginTop: 18, paddingHorizontal: 16, paddingBottom: 24 },
    emptyWrap: { padding: 16, paddingTop: 24 },
    dropdownRow: { gap: 12, paddingVertical: 2, paddingRight: 4 },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    offlineBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.base, paddingVertical: spacing.sm, backgroundColor: colors.warningSoft },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
  }), [colors]);

  const [selectedLeagueId, setSelectedLeagueId] = useState('');
  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [teams, setTeams] = useState<string[]>([]);
  const [leagueName, setLeagueName] = useState<string>(tx('Bracket', 'ब्र्याकेट'));
  const [winners, setWinners] = useState<(string | null)[][]>([]);
  const [leagueMatches, setLeagueMatches] = useState<MatchInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const activeLeagueId = params.id ? String(params.id) : selectedLeagueId;
  const totalRounds = useMemo(() => (teams.length ? Math.ceil(Math.log2(teams.length)) : 0), [teams]);

  const buildWinners = useCallback((roundCount: number) =>
    Array.from({ length: roundCount }, () => [] as (string | null)[]), []);

  // Persist picks to the server and surface failures (previously a silent .catch), so the
  // user knows their prediction board is only saved locally if the write did not land.
  const persistBracketPicks = useCallback((leagueId: string, picks: (string | null)[][]) => {
    void (async () => {
      try {
        const { error } = await supabase.rpc('save_bracket_picks', { p_league_id: leagueId, p_picks: picks });
        if (error) toast.error(friendlyError(error), tx('Could not save your bracket picks', 'तपाईंको ब्र्याकेट छानाइ सुरक्षित गर्न सकिएन'));
        else invalidateRpc('get_bracket_picks');
      } catch (err) {
        toast.error(friendlyError(err), tx('Could not save your bracket picks', 'तपाईंको ब्र्याकेट छानाइ सुरक्षित गर्न सकिएन'));
      }
    })();
  }, [toast, tx]);

  const loadBracket = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);

    if (!isSupabaseConfigured) {
      setTeams([]);
      setWinners([]);
      setLoadError(tx('Brackets are temporarily unavailable.', 'ब्र्याकेट अस्थायी रूपमा अनुपलब्ध छ।'));
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      if (!activeLeagueId) {
        const { data, error } = await cachedRpc('list_leagues', { p_sport: null, p_status: null }, 20000);
        if (error) throw error;
        setTournaments((data ?? []) as TournamentSummary[]);
        setLeagueName(tx('Tournament Brackets', 'प्रतियोगिता ब्र्याकेट'));
        setTeams([]);
        setWinners([]);
        return;
      }

      const [{ data: leagueRow, error: leagueErr }, { data: ltRows, error: ltErr }, { data: matchRows, error: matchErr }] = await Promise.all([
        supabase.from('leagues').select('name, format').eq('id', activeLeagueId).maybeSingle(),
        supabase.from('league_teams').select('team_id').eq('league_id', activeLeagueId).order('joined_at').limit(32),
        supabase.from('matches').select('id, team_a, team_b, status, starts_at').eq('league_id', activeLeagueId).order('starts_at'),
      ]);
      if (leagueErr) throw leagueErr;
      if (ltErr) throw ltErr;
      if (matchErr) throw matchErr;

      setLeagueName(leagueRow?.name ? String(leagueRow.name) : tx('Bracket', 'ब्र्याकेट'));
      const ids = (ltRows ?? []).map((row) => row.team_id);
      let names: string[] = [];
      const teamIdToName = new Map<string, string>();
      if (ids.length) {
        const { data: teamRows, error: teamsErr } = await supabase.from('teams').select('id, name').in('id', ids);
        if (teamsErr) throw teamsErr;
        for (const t of (teamRows ?? [])) { teamIdToName.set(t.id, t.name); }
        names = ids.map((id) => teamIdToName.get(id)).filter(Boolean) as string[];
      }

      if (names.length < 2) {
        setTeams([]);
        setWinners([]);
        setLeagueMatches([]);
        return;
      }

      const seeded = padToPowerOfTwo(names);
      const rounds = Math.ceil(Math.log2(seeded.length));
      const initialWinners = buildWinners(rounds);

      for (let i = 0; i < seeded.length; i += 2) {
        const t1 = seeded[i];
        const t2 = seeded[i + 1];
        if (t1 && t2 === BYE) {
          initialWinners[0][i / 2] = t1;
        } else if (t2 && t1 === BYE) {
          initialWinners[0][i / 2] = t2;
        }
      }

      setTeams(seeded);

      // Fetch confirmed results for this league's matches
      const matchIds = (matchRows ?? []).map((m) => m.id);
      const matchResults: Record<string, { winner: string; score_a: number; score_b: number }> = {};
      if (matchIds.length) {
        const { data: results } = await supabase
          .from('match_results')
          .select('match_id, winner, a_primary, b_primary')
          .in('match_id', matchIds)
          .eq('status', 'confirmed');
        for (const r of (results ?? [])) {
          matchResults[r.match_id] = { winner: r.winner, score_a: r.a_primary, score_b: r.b_primary };
        }
      }

      // Build enriched match info for display
      const enrichedMatches: MatchInfo[] = (matchRows ?? []).map((m) => {
        const res = matchResults[m.id];
        const w = res?.winner as MatchInfo['winner'] ?? null;
        return {
          id: m.id as string,
          team_a: (teamIdToName.get(m.team_a) ?? m.team_a) as string,
          team_b: (teamIdToName.get(m.team_b) ?? m.team_b) as string,
          status: m.status as string,
          score_a: res?.score_a ?? null,
          score_b: res?.score_b ?? null,
          winner: w,
          result_confirmed: Boolean(res),
        };
      });
      setLeagueMatches(enrichedMatches);

      // Auto-fill winners from real confirmed results (override user predictions for played matches)
      const realWinners = [...initialWinners.map((r) => [...r])];
      for (const em of enrichedMatches) {
        if (em.result_confirmed && em.winner && em.winner !== 'draw' && em.winner !== 'no_result') {
          const wName = em.winner === 'team_a' ? em.team_a : em.team_b;
          // Find which round+slot this match belongs to
          for (let r = 0; r < rounds; r++) {
            for (let mi = 0; mi < realWinners[r].length + 1; mi++) {
              // Match participants to bracket position
              const prevRound = r === 0 ? seeded : (realWinners[r - 1] ?? []);
              const slotA = r === 0 ? seeded[mi * 2] : prevRound[mi];
              const slotB = r === 0 ? seeded[mi * 2 + 1] : prevRound[mi + 1];
              if ((slotA === em.team_a || slotA === em.team_b) && (slotB === em.team_a || slotB === em.team_b)) {
                if (!realWinners[r]) realWinners[r] = [];
                realWinners[r][mi] = wName;
                break;
              }
            }
          }
        }
      }

      // Load user predictions as fallback for unplayed matches
      let restoredWinners: (string | null)[][] | null = null;
      try {
        const { data: serverPicks } = await cachedRpc('get_bracket_picks', {
          p_league_id: activeLeagueId,
        }, 20000);
        if (Array.isArray(serverPicks) && serverPicks.length === rounds) {
          restoredWinners = serverPicks as (string | null)[][];
          void AsyncStorage.setItem(bracketStorageKey(activeLeagueId), JSON.stringify(serverPicks)).catch(() => {});
        }
      } catch {
        // Fall back to local storage
      }

      if (!restoredWinners) {
        try {
          const stored = await AsyncStorage.getItem(bracketStorageKey(activeLeagueId));
          if (stored) {
            const parsed = JSON.parse(stored) as (string | null)[][];
            if (Array.isArray(parsed) && parsed.length === rounds) {
              restoredWinners = parsed;
              void Promise.resolve(
                supabase.rpc('save_bracket_picks', {
                  p_league_id: activeLeagueId,
                  p_picks: parsed,
                })
              ).catch(() => {});
            }
          }
        } catch {
          // Ignore parse/storage errors — start fresh
        }
      }

      // Merge: real results take priority, user picks fill gaps
      const userPicks = restoredWinners ?? buildWinners(rounds);
      const mergedWinners = realWinners.map((roundSlots, r) => {
        const userRound = userPicks[r] ?? [];
        return roundSlots.map((real, i) => real ?? userRound[i] ?? null);
      });

      setWinners(mergedWinners);
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLeagueId, buildWinners]);

  useFocusEffect(
    useCallback(() => {
      void loadBracket();
    }, [loadBracket]),
  );

  // Live bracket updates. Fixture generation, live status, and result submission /
  // confirmation all mutate this league's `matches` rows (submit_result / respond_result
  // flip matches.status to awaiting_result / completed / disputed), so a single
  // league-scoped subscription refreshes the LIVE / FINAL badges and auto-advanced
  // winners without the user having to leave and re-enter the screen. Self-healing hook:
  // pauses on background, releases on blur, dedups the shared channel.
  useRealtimeChannel({
    name: 'bracket-screen',
    table: 'matches',
    event: '*',
    filter: activeLeagueId ? `league_id=eq.${activeLeagueId}` : undefined,
    enabled: isSupabaseConfigured && Boolean(activeLeagueId),
    debounceMs: 800,
    onEvent: () => void loadBracket(true),
  });

  const roundsData = useMemo(() => {
    const all: (string | null)[][] = [teams];
    const total = Math.ceil(Math.log2(teams.length || 1));
    for (let round = 1; round <= total; round += 1) {
      const prev = all[round - 1];
      const picks = winners[round - 1] ?? [];
      const current: (string | null)[] = [];
      for (let i = 0; i < prev.length; i += 2) {
        const a = prev[i];
        const b = prev[i + 1];
        const pick = picks[i / 2];
        current.push(a && b && (pick === a || pick === b) ? pick : null);
      }
      all.push(current);
    }
    return all;
  }, [teams, winners]);

  // Build a set of team names that already have confirmed results (lock those picks)
  const lockedTeams = useMemo(() => {
    const locked = new Set<string>();
    for (const m of leagueMatches) {
      if (m.result_confirmed && m.winner && m.winner !== 'draw' && m.winner !== 'no_result') {
        locked.add(m.winner === 'team_a' ? m.team_a : m.team_b);
      }
    }
    return locked;
  }, [leagueMatches]);

  const pickWinner = (round: number, matchIndex: number, team: string) => {
    if (team === BYE || !activeLeagueId || lockedTeams.has(team)) return;
    setWinners((prev) => {
      const next = prev.map((roundPicks) => [...roundPicks]);
      while (next[round].length <= matchIndex) next[round].push(null);
      next[round][matchIndex] = next[round][matchIndex] === team ? null : team;
      void AsyncStorage.setItem(bracketStorageKey(activeLeagueId), JSON.stringify(next)).catch(() => {});
      persistBracketPicks(activeLeagueId, next);
      return next;
    });
  };

  const champion = useMemo(() => {
    if (!totalRounds) return null;
    const finalParticipants = roundsData[totalRounds - 1] ?? [];
    const finalPick = (winners[totalRounds - 1] ?? [])[0];
    return finalParticipants[0] && finalParticipants[1] && finalPick ? finalPick : null;
  }, [totalRounds, roundsData, winners]);

  const shareBracket = async () => {
    if (teams.length < 2) return;
    const lines: string[] = [leagueName !== 'Bracket' ? `🏆 ${leagueName} ${tx('Bracket', 'ब्र्याकेट')}` : `🏆 ${tx('Tournament Bracket', 'प्रतियोगिता ब्र्याकेट')}`];
    for (let r = 0; r < totalRounds; r += 1) {
      const participants = roundsData[r] ?? [];
      lines.push(`${roundTitle(r, totalRounds, tx)}:`);
      for (let m = 0; m < participants.length; m += 2) {
        const picks = winners[r] ?? [];
        lines.push(`  ${participants[m] ?? tx('TBD', 'अनिश्चित')} ${tx('vs', 'बनाम')} ${participants[m + 1] ?? tx('TBD', 'अनिश्चित')} → ${picks[m / 2] ?? '—'}`);
      }
    }
    if (champion) lines.push(`${tx('Champion', 'विजेता')}: ${champion}`);
    const message = lines.join('\n');
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(message);
      toast.success(tx('Bracket copied to clipboard!', 'ब्र्याकेट क्लिपबोर्डमा प्रतिलिपि भयो!'));
      return;
    }
    try {
      await Share.share({ message });
    } catch {
      // Cancelled
    }
  };

  const header = (
    <View style={styles.header}>
      <IconButton icon="chevron-back" size="lg" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack} />
      <Text style={styles.headerTitle} numberOfLines={2}>{leagueName}</Text>
      <View style={styles.headerActions}>
        <IconButton icon="refresh" accessibilityLabel={tx('Refresh bracket', 'ब्र्याकेट रिफ्रेस गर्नुहोस्')} onPress={() => void loadBracket(true)} />
        {teams.length >= 2 ? (
          <IconButton icon="share-social-outline" accessibilityLabel={tx('Share bracket', 'ब्र्याकेट सेयर गर्नुहोस्')} onPress={() => void shareBracket()} />
        ) : null}
      </View>
    </View>
  );

  if (loading) {
    return (
      <Screen header={header}>
        <View style={styles.emptyWrap}>
          <ListSkeleton rows={5} />
        </View>
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen header={header}>
        <View style={styles.emptyWrap}>
          <ErrorState title={tx('Could not load bracket', 'ब्र्याकेट लोड गर्न सकिएन')} message={loadError} onRetry={() => void loadBracket()} />
        </View>
      </Screen>
    );
  }

  if (!activeLeagueId) {
    return (
      <Screen
        header={header}
        scrollViewProps={{
          refreshControl: (
            <RefreshControl refreshing={refreshing} onRefresh={() => void loadBracket(true)} tintColor={colors.accent} />
          ),
        }}
      >
        <Text style={styles.hint}>{tx('Select a tournament to open its live knockout bracket.', 'प्रत्यक्ष नकआउट ब्र्याकेट खोल्न प्रतियोगिता छान्नुहोस्।')}</Text>
        {tournaments.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
            <Select
              label={tx('Tournament', 'प्रतियोगिता')}
              style={styles.dropdownItem}
              value={selectedLeagueId || null}
              options={tournaments.map((t) => ({
                value: t.id,
                label: t.name,
                sublabel: `${new Date(t.starts_on).toLocaleDateString()} · ${t.status}${typeof t.teams_count === 'number' ? ` · ${t.teams_count} ${tx('teams', 'टोली')}` : ''}`,
                icon: 'trophy-outline',
              }))}
              onChange={(value) => setSelectedLeagueId(value)}
              placeholder={tx('Select a tournament', 'प्रतियोगिता छान्नुहोस्')}
              searchable
            />
          </ScrollView>
        ) : (
          <View style={styles.emptyWrap}>
            <EmptyState
              emoji="🏆"
              title={tx('No tournaments yet', 'अहिलेसम्म कुनै प्रतियोगिता छैन')}
              subtitle={tx('Create or browse tournaments to view knockout brackets.', 'नकआउट ब्र्याकेट हेर्न प्रतियोगिता सिर्जना गर्नुहोस् वा हेर्नुहोस्।')}
              actions={
                <>
                  <Button label={tx('Browse Tournaments', 'प्रतियोगिताहरू हेर्नुहोस्')} variant="primary" size="sm" onPress={() => router.push('/findtournscreen')} />
                  <Button label={tx('Create Tournament', 'प्रतियोगिता सिर्जना गर्नुहोस्')} variant="outline" size="sm" onPress={() => router.push('/createtournamentscreen')} />
                </>
              }
            />
          </View>
        )}
      </Screen>
    );
  }

  if (teams.length < 2) {
    return (
      <Screen header={header} scroll={false}>
        <ScrollView
          contentContainerStyle={styles.emptyWrap}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadBracket(true)} tintColor={colors.accent} />}
        >
          <EmptyState
            emoji="🏆"
            title={tx('Waiting for teams to register', 'टोलीहरू दर्ता हुनपर्खिरहेको')}
            subtitle={tx('At least 2 registered teams are needed to build this knockout bracket.', 'यो नकआउट ब्र्याकेट बनाउन कम्तीमा २ दर्ताभएका टोलीहरू चाहिन्छ।')}
            actions={
              <>
                <Button
                  label={tx('View Tournament', 'प्रतियोगिता हेर्नुहोस्')}
                  variant="primary"
                  size="sm"
                  onPress={() => router.push({ pathname: '/tournamentdetailsscreen', params: { id: activeLeagueId } })}
                />
                <Button
                  label={tx('Browse Tournaments', 'प्रतियोगिताहरू हेर्नुहोस्')}
                  variant="outline"
                  size="sm"
                  onPress={() => router.push('/findtournscreen')}
                />
              </>
            }
          />
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      {!isOnline ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>{tx('Offline — showing cached bracket.', 'अफलाइन — भण्डारित ब्र्याकेट देखाइँदैछ।')}</Text>
        </View>
      ) : null}
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadBracket(true)} tintColor={colors.accent} />}
      >
        <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>
          <Text style={styles.hint}>
            {tx('Tap the team advancing from each tie. Tapping again clears that pick.', 'हरेक खेलबाट अघि बढ्ने टोली ट्याप गर्नुहोस्। फेरि ट्याप गर्दा त्यो छानाइ हट्छ।')}
          </Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.container}>
          {Array.from({ length: totalRounds }, (_, round) => {
            const participants = roundsData[round] ?? [];
            const picks = winners[round] ?? [];
            return (
              <View key={round} style={styles.roundColumn}>
                <Text style={styles.roundTitle}>{roundTitle(round, totalRounds, tx)}</Text>
                {Array.from({ length: participants.length / 2 }, (_, matchIndex) => {
                  const a = participants[matchIndex * 2];
                  const b = participants[matchIndex * 2 + 1];
                  const pick = a && b && (picks[matchIndex] === a || picks[matchIndex] === b) ? picks[matchIndex] : null;
                  const ready = Boolean(a && b);
                  // Find real match data for this slot (round 0 only maps directly)
                  const realMatch = round === 0 ? leagueMatches.find((m) =>
                    (m.team_a === a && m.team_b === b) || (m.team_a === b && m.team_b === a)
                  ) : null;
                  const isPlayed = realMatch?.result_confirmed ?? false;
                  const isLive = realMatch?.status === 'live';
                  return (
                    <View key={matchIndex} style={styles.matchCard}>
                      {realMatch && (isPlayed || isLive) ? (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, paddingHorizontal: 4 }}>
                          <Text style={{ fontSize: 9, fontWeight: '700', color: isLive ? colors.danger : colors.textMuted, letterSpacing: 0.5 }}>
                            {isLive ? `● ${tx('LIVE', 'प्रत्यक्ष')}` : tx('FINAL', 'समाप्त')}
                          </Text>
                          {isPlayed && realMatch.score_a !== null ? (
                            <Text style={{ fontSize: 9, color: colors.textMuted }}>{realMatch.score_a} – {realMatch.score_b}</Text>
                          ) : null}
                        </View>
                      ) : null}
                      {[a, b].map((team, side) => {
                        const isPick = team != null && pick === team;
                        const isBye = team === BYE;
                        const isLocked = isPlayed || lockedTeams.has(team ?? '');
                        const isRealWinner = isPlayed && realMatch?.winner && (
                          (realMatch.winner === 'team_a' && team === realMatch.team_a) ||
                          (realMatch.winner === 'team_b' && team === realMatch.team_b)
                        );
                        return (
                          <Pressable
                            key={side}
                            accessibilityRole="button"
                            accessibilityLabel={`${tx('Pick winner', 'विजेता छान्नुहोस्')} ${team ?? tx('TBD', 'अनिश्चित')}, ${tx('round', 'चरण')} ${round + 1}`}
                            accessibilityState={{ disabled: !ready || isBye || isLocked, selected: Boolean(isPick || isRealWinner) }}
                            disabled={!ready || isBye || isLocked}
                            onPress={() => team && pickWinner(round, matchIndex, team)}
                            hitSlop={4}
                            style={({ pressed }) => [
                              styles.slot,
                              (isPick || isRealWinner) && styles.winnerSlot,
                              pressed && !(!ready || isBye || isLocked) && { opacity: 0.8 },
                            ]}
                          >
                            <Text
                              style={[
                                styles.slotName,
                                (isPick || isRealWinner) && styles.winnerName,
                                isBye && styles.byeName,
                              ]}
                              numberOfLines={2}
                            >
                              {isBye ? tx('Bye', 'बाई') : (team ?? tx('TBD', 'अनिश्चित'))}
                            </Text>
                            {(isPick || isRealWinner) ? <Ionicons name={isRealWinner ? 'trophy' : 'checkmark-circle'} size={14} color={isRealWinner ? colors.warning : colors.primary} /> : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  );
                })}
                {round === totalRounds - 1 ? (
                  <View style={styles.champCard}>
                    <Text style={styles.champLabel}>{tx('Champion', 'विजेता')}</Text>
                    <Text style={styles.champName}>{champion ?? tx('Tap the winner', 'विजेता छान्नुहोस्')}</Text>
                    {champion ? <Pill label={tx('Confirmed', 'पुष्टि भयो')} variant="success" style={{ marginTop: 8 }} /> : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.actions}>
          <Button
            label={tx('Share bracket', 'ब्र्याकेट सेयर')}
            variant="primary"
            size="sm"
            onPress={() => void shareBracket()}
          />
          <Button
            label={tx('Clear picks', 'छानाइ हटाउनुहोस्')}
            variant="outline"
            size="sm"
            onPress={() => {
              const emptyPicks = buildWinners(totalRounds);
              void AsyncStorage.removeItem(bracketStorageKey(activeLeagueId)).catch(() => {});
              persistBracketPicks(activeLeagueId, emptyPicks);
              setWinners(emptyPicks);
            }}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}
