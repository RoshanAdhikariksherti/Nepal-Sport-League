import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { View, Text, ScrollView, TouchableOpacity, Share, StyleSheet, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, EmptyState, Button, Pill, useToast } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ListSkeleton } from '@/components/shimmer';

const BYE = 'Bye';

const bracketStorageKey = (id: string) => `nsl:bracket:${id}`;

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
  const toast = useToast();
  const params = useLocalSearchParams();

  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold', flex: 1 },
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
    actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
    emptyWrap: { paddingTop: 40 },
  }), [colors]);

  const [teams, setTeams] = useState<string[]>([]);
  const [leagueName, setLeagueName] = useState<string>('Bracket');
  const [winners, setWinners] = useState<(string | null)[][]>([]);
  const [loading, setLoading] = useState(true);

  const totalRounds = useMemo(() => (teams.length ? Math.ceil(Math.log2(teams.length)) : 0), [teams]);

  const buildWinners = useCallback((roundCount: number) =>
    Array.from({ length: roundCount }, () => [] as (string | null)[]), []);

  useEffect(() => {
    let active = true;
    void (async () => {
      let names: string[] = [];
      const leagueId = params.id ? String(params.id) : '';
      if (leagueId) {
        const [{ data: leagueRow }, { data: ltRows }] = await Promise.all([
          supabase.from('leagues').select('name').eq('id', leagueId).maybeSingle(),
          supabase.from('league_teams').select('team_id').eq('league_id', leagueId).limit(16),
        ]);
        if (active && leagueRow?.name) setLeagueName(String(leagueRow.name));
        const ids = (ltRows ?? []).map((row) => row.team_id);
        if (ids.length) {
          const { data: teamRows } = await supabase.from('teams').select('name').in('id', ids);
          names = (teamRows ?? []).map((row) => row.name);
        }
      }
      if (!active) return;
      const seeded = names.length >= 2
        ? padToPowerOfTwo(names)
        : ['Seed 1', 'Seed 2', 'Seed 3', 'Seed 4', 'Seed 5', 'Seed 6', 'Seed 7', 'Seed 8'];
      const rounds = Math.ceil(Math.log2(seeded.length));
      const initialWinners = buildWinners(rounds);

      // Auto-advance teams that received a bye in Round 1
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

      // Restore persisted picks for this league (server-first with local fallback)
      const storageLeagueId = leagueId || 'default';
      let restoredWinners: (string | null)[][] | null = null;
      try {
        const { data: serverPicks } = await supabase.rpc('get_bracket_picks', {
          p_league_id: storageLeagueId,
        });
        if (Array.isArray(serverPicks) && serverPicks.length === rounds) {
          restoredWinners = serverPicks as (string | null)[][];
          void AsyncStorage.setItem(bracketStorageKey(storageLeagueId), JSON.stringify(serverPicks)).catch(() => {});
        }
      } catch {
        // Fall back to local storage
      }

      if (!restoredWinners) {
        try {
          const stored = await AsyncStorage.getItem(bracketStorageKey(storageLeagueId));
          if (stored) {
            const parsed = JSON.parse(stored) as (string | null)[][];
            // Only use stored picks if they match the number of rounds
            if (Array.isArray(parsed) && parsed.length === rounds) {
              restoredWinners = parsed;
              void Promise.resolve(
                supabase.rpc('save_bracket_picks', {
                  p_league_id: storageLeagueId,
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
      setLoading(false);
    })();
    return () => { active = false; };
  }, [params.id, buildWinners]);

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
    if (team === BYE) return;
    setWinners((prev) => {
      const next = prev.map((roundPicks) => [...roundPicks]);
      while (next[round].length <= matchIndex) next[round].push(null);
      next[round][matchIndex] = next[round][matchIndex] === team ? null : team;
      // Persist locally and to server; ignore errors — picks are best-effort
      const leagueId = params.id ? String(params.id) : 'default';
      void AsyncStorage.setItem(bracketStorageKey(leagueId), JSON.stringify(next)).catch(() => {});
      void Promise.resolve(
        supabase.rpc('save_bracket_picks', {
          p_league_id: leagueId,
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
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={styles.headerTitle} numberOfLines={1}>{leagueName}</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share bracket" onPress={() => void shareBracket()}>
        <Ionicons name="share-social-outline" size={20} color={colors.accent} />
      </TouchableOpacity>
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

  if (teams.length < 2) {
    return (
      <Screen header={header}>
        <View style={styles.emptyWrap}>
          <EmptyState emoji="🏆" title="Not enough teams" subtitle="A bracket needs at least two teams." />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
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
            const leagueId = params.id ? String(params.id) : 'default';
            const emptyPicks = buildWinners(totalRounds);
            void AsyncStorage.removeItem(bracketStorageKey(leagueId)).catch(() => {});
            void Promise.resolve(
              supabase.rpc('save_bracket_picks', {
                p_league_id: leagueId,
                p_picks: emptyPicks,
              })
            ).catch(() => {});
            setWinners(emptyPicks);
          }}
        />
      </View>
    </Screen>
  );
}
