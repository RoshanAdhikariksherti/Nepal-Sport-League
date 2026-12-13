import React, { useCallback, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View, Share, Platform } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Screen, EmptyState, ErrorState, Button, Pill, Card, useToast } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ListSkeleton } from '@/components/shimmer';

const BYE = 'Bye';

const bracketStorageKey = (id: string) => `nsl:bracket:${id}`;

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

function roundTitle(roundIndex: number, totalRounds: number): string {
  const fromEnd = totalRounds - roundIndex;
  if (fromEnd === 1) return 'Final';
  if (fromEnd === 2) return 'Semifinals';
  if (fromEnd === 3) return 'Quarterfinals';
  return `Round ${roundIndex + 1}`;
}

export default function BracketScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const navigation = useAppNavigation();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string }>();

  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold', flex: 1 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    container: { paddingHorizontal: 16, paddingBottom: 32 },
    hint: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 12 },
    roundColumn: { width: 168, marginRight: 14 },
    roundTitle: { color: colors.accent, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 },
    matchCard: { backgroundColor: colors.surface, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 6, marginBottom: 10 },
    slot: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 8, borderRadius: 7 },
    winnerSlot: { backgroundColor: colors.primaryLight },
    slotName: { color: colors.text, fontSize: 12.5, flex: 1 },
    winnerName: { color: colors.primary, fontWeight: '800' },
    byeName: { color: colors.textMuted, fontStyle: 'italic' },
    champCard: { backgroundColor: colors.primaryLight, borderRadius: 12, borderWidth: 1, borderColor: colors.primary, padding: 16, marginTop: 6, alignItems: 'center' },
    champLabel: { color: colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' },
    champName: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 6, textAlign: 'center' },
    actions: { flexDirection: 'row', gap: 10, marginTop: 18, paddingHorizontal: 16, paddingBottom: 24 },
    emptyWrap: { padding: 16, paddingTop: 24 },
    pickerCard: { padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
    pickerTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
    pickerMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  }), [colors]);

  const [selectedLeagueId, setSelectedLeagueId] = useState('');
  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [teams, setTeams] = useState<string[]>([]);
  const [leagueName, setLeagueName] = useState<string>('Bracket');
  const [winners, setWinners] = useState<(string | null)[][]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const activeLeagueId = params.id ? String(params.id) : selectedLeagueId;
  const totalRounds = useMemo(() => (teams.length ? Math.ceil(Math.log2(teams.length)) : 0), [teams]);

  const buildWinners = useCallback((roundCount: number) =>
    Array.from({ length: roundCount }, () => [] as (string | null)[]), []);

  const loadBracket = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);

    if (!isSupabaseConfigured) {
      setTeams([]);
      setWinners([]);
      setLoadError('Brackets are temporarily unavailable.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      if (!activeLeagueId) {
        const { data, error } = await supabase.rpc('list_leagues', { p_sport: null, p_status: null });
        if (error) throw error;
        setTournaments((data ?? []) as TournamentSummary[]);
        setLeagueName('Tournament Brackets');
        setTeams([]);
        setWinners([]);
        return;
      }

      const [{ data: leagueRow, error: leagueErr }, { data: ltRows, error: ltErr }] = await Promise.all([
        supabase.from('leagues').select('name').eq('id', activeLeagueId).maybeSingle(),
        supabase.from('league_teams').select('team_id').eq('league_id', activeLeagueId).limit(32),
      ]);
      if (leagueErr) throw leagueErr;
      if (ltErr) throw ltErr;

      setLeagueName(leagueRow?.name ? String(leagueRow.name) : 'Bracket');
      const ids = (ltRows ?? []).map((row) => row.team_id);
      let names: string[] = [];
      if (ids.length) {
        const { data: teamRows, error: teamsErr } = await supabase.from('teams').select('name').in('id', ids);
        if (teamsErr) throw teamsErr;
        names = (teamRows ?? []).map((row) => row.name);
      }

      if (names.length < 2) {
        setTeams([]);
        setWinners([]);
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

      let restoredWinners: (string | null)[][] | null = null;
      try {
        const { data: serverPicks } = await supabase.rpc('get_bracket_picks', {
          p_league_id: activeLeagueId,
        });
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

      setWinners(restoredWinners ?? initialWinners);
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeLeagueId, buildWinners]);

  useFocusEffect(
    useCallback(() => {
      void loadBracket();
    }, [loadBracket]),
  );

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

  const pickWinner = (round: number, matchIndex: number, team: string) => {
    if (team === BYE || !activeLeagueId) return;
    setWinners((prev) => {
      const next = prev.map((roundPicks) => [...roundPicks]);
      while (next[round].length <= matchIndex) next[round].push(null);
      next[round][matchIndex] = next[round][matchIndex] === team ? null : team;
      void AsyncStorage.setItem(bracketStorageKey(activeLeagueId), JSON.stringify(next)).catch(() => {});
      void Promise.resolve(
        supabase.rpc('save_bracket_picks', {
          p_league_id: activeLeagueId,
          p_picks: next,
        })
      ).catch(() => {});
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
    const lines: string[] = [leagueName !== 'Bracket' ? `🏆 ${leagueName} Bracket` : '🏆 Tournament Bracket'];
    for (let r = 0; r < totalRounds; r += 1) {
      const participants = roundsData[r] ?? [];
      lines.push(`${roundTitle(r, totalRounds)}:`);
      for (let m = 0; m < participants.length; m += 2) {
        const picks = winners[r] ?? [];
        lines.push(`  ${participants[m] ?? 'TBD'} vs ${participants[m + 1] ?? 'TBD'} → ${picks[m / 2] ?? '—'}`);
      }
    }
    if (champion) lines.push(`Champion: ${champion}`);
    const message = lines.join('\n');
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(message);
      toast.success('Bracket copied to clipboard!');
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
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={styles.headerTitle} numberOfLines={1}>{leagueName}</Text>
      <View style={styles.headerActions}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh bracket" onPress={() => void loadBracket(true)}>
          <Ionicons name="refresh" size={20} color={colors.accent} />
        </TouchableOpacity>
        {teams.length >= 2 ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share bracket" onPress={() => void shareBracket()}>
            <Ionicons name="share-social-outline" size={20} color={colors.accent} />
          </TouchableOpacity>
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
          <ErrorState title="Could not load bracket" message={loadError} onRetry={() => void loadBracket()} />
        </View>
      </Screen>
    );
  }

  if (!activeLeagueId) {
    return (
      <Screen header={header}>
        <ScrollView
          contentContainerStyle={styles.emptyWrap}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadBracket(true)} tintColor={colors.accent} />}
        >
          {tournaments.length === 0 ? (
            <EmptyState
              emoji="🏆"
              title="No tournaments yet"
              subtitle="Create or browse tournaments to view knockout brackets."
              actions={
                <>
                  <Button label="Browse Tournaments" variant="primary" size="sm" onPress={() => router.push('/findtournscreen')} />
                  <Button label="Create Tournament" variant="outline" size="sm" onPress={() => router.push('/createtournamentscreen')} />
                </>
              }
            />
          ) : (
            <>
              <Text style={styles.hint}>Select a tournament to open its live knockout bracket.</Text>
              {tournaments.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  accessibilityRole="button"
                  onPress={() => setSelectedLeagueId(t.id)}
                >
                  <Card style={styles.pickerCard}>
                    <Ionicons name="trophy-outline" size={22} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickerTitle} numberOfLines={1}>{t.name}</Text>
                      <Text style={styles.pickerMeta}>
                        {new Date(t.starts_on).toLocaleDateString()} · {t.status}
                        {typeof t.teams_count === 'number' ? ` · ${t.teams_count} teams` : ''}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </Card>
                </TouchableOpacity>
              ))}
            </>
          )}
        </ScrollView>
      </Screen>
    );
  }

  if (teams.length < 2) {
    return (
      <Screen header={header}>
        <ScrollView
          contentContainerStyle={styles.emptyWrap}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadBracket(true)} tintColor={colors.accent} />}
        >
          <EmptyState
            emoji="🏆"
            title="Waiting for teams to register"
            subtitle="At least 2 registered teams are needed to build this knockout bracket."
            actions={
              <>
                <Button
                  label="View Tournament"
                  variant="primary"
                  size="sm"
                  onPress={() => router.push({ pathname: '/tournamentdetailsscreen', params: { id: activeLeagueId } })}
                />
                <Button
                  label="Browse Tournaments"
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
    <Screen header={header}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadBracket(true)} tintColor={colors.accent} />}
      >
        <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>
          <Text style={styles.hint}>
            Tap the team advancing from each tie. Tapping again clears that pick.
          </Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.container}>
          {Array.from({ length: totalRounds }, (_, round) => {
            const participants = roundsData[round] ?? [];
            const picks = winners[round] ?? [];
            return (
              <View key={round} style={styles.roundColumn}>
                <Text style={styles.roundTitle}>{roundTitle(round, totalRounds)}</Text>
                {Array.from({ length: participants.length / 2 }, (_, matchIndex) => {
                  const a = participants[matchIndex * 2];
                  const b = participants[matchIndex * 2 + 1];
                  const pick = a && b && (picks[matchIndex] === a || picks[matchIndex] === b) ? picks[matchIndex] : null;
                  const ready = Boolean(a && b);
                  return (
                    <View key={matchIndex} style={styles.matchCard}>
                      {[a, b].map((team, side) => {
                        const isPick = team != null && pick === team;
                        const isBye = team === BYE;
                        return (
                          <TouchableOpacity
                            key={side}
                            accessibilityRole="button"
                            accessibilityLabel={`Pick winner ${team ?? 'TBD'}, round ${round + 1}`}
                            disabled={!ready || isBye}
                            style={[styles.slot, isPick && styles.winnerSlot]}
                            onPress={() => team && pickWinner(round, matchIndex, team)}
                          >
                            <Text
                              style={[
                                styles.slotName,
                                isPick && styles.winnerName,
                                isBye && styles.byeName,
                              ]}
                              numberOfLines={1}
                            >
                              {team ?? 'TBD'}
                            </Text>
                            {isPick ? <Ionicons name="checkmark-circle" size={14} color={colors.primary} /> : null}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                })}
                {round === totalRounds - 1 ? (
                  <View style={styles.champCard}>
                    <Text style={styles.champLabel}>Champion</Text>
                    <Text style={styles.champName}>{champion ?? 'Tap the winner'}</Text>
                    {champion ? <Pill label="Confirmed" variant="success" style={{ marginTop: 8 }} /> : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.actions}>
          <Button
            label="Share bracket"
            variant="primary"
            size="sm"
            onPress={() => void shareBracket()}
          />
          <Button
            label="Clear picks"
            variant="outline"
            size="sm"
            onPress={() => {
              const emptyPicks = buildWinners(totalRounds);
              void AsyncStorage.removeItem(bracketStorageKey(activeLeagueId)).catch(() => {});
              void Promise.resolve(
                supabase.rpc('save_bracket_picks', {
                  p_league_id: activeLeagueId,
                  p_picks: emptyPicks,
                })
              ).catch(() => {});
              setWinners(emptyPicks);
            }}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

