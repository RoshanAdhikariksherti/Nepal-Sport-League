import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';

export type HomeMatch = { id: string; opponent: string; details: string; venue: string };
export type HomePerson = { id: string; initials: string; name: string; detail: string };

type MatchRow = { match_id: string; opponent_name: string; starts_at: string; status: string; ground_name: string };
type PlayerRow = { user_id: string; display_name: string; matches_played: number; rating_avg: number | null };
type TeamRow = { team_id: string; team_name: string; played: number; rating_avg: number | null };

const initials = (value: string) => value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

export function useHomeHighlights() {
  const [matches, setMatches] = useState<HomeMatch[]>([]);
  const [players, setPlayers] = useState<HomePerson[]>([]);
  const [teams, setTeams] = useState<HomePerson[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setMatches([]); setPlayers([]); setTeams([]);
      setError('This feature is temporarily unavailable. Please try again later.');
      return;
    }

    try {
      const [matchResult, playerResult, teamResult] = await Promise.all([
        supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 5, p_offset: 0 }),
        supabase.rpc('player_leaderboard', { p_limit: 6, p_offset: 0 }),
        supabase.rpc('team_leaderboard', { p_limit: 6, p_offset: 0 }),
      ]);

      const matchRows = (matchResult.data ?? []) as MatchRow[];
      const playerRows = (playerResult.data ?? []) as PlayerRow[];
      const teamRows = (teamResult.data ?? []) as TeamRow[];
      setMatches(matchResult.error ? [] : matchRows.map((row) => ({
        id: row.match_id,
        opponent: row.opponent_name,
        details: `${new Date(row.starts_at).toLocaleDateString()} · ${row.status}`,
        venue: row.ground_name,
      })));
      setPlayers(playerResult.error ? [] : playerRows.map((row) => ({
        id: row.user_id,
        initials: initials(row.display_name),
        name: row.display_name,
        detail: `${row.matches_played} matches · ★ ${row.rating_avg ?? '—'}`,
      })));
      setTeams(teamResult.error ? [] : teamRows.map((row) => ({
        id: row.team_id,
        initials: initials(row.team_name),
        name: row.team_name,
        detail: `${row.played} matches · ★ ${row.rating_avg ?? '—'}`,
      })));
      const firstError = [matchResult.error, playerResult.error, teamResult.error].find(Boolean);
      setError(firstError ? friendlyError(firstError, 'en') : null);
    } catch (cause) {
      setMatches([]); setPlayers([]); setTeams([]);
      setError(friendlyError(cause, 'en'));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void refresh();
    if (!isSupabaseConfigured) return;
    const channel = supabase.channel('home-highlights')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_results' }, () => { void refresh(); })
      .subscribe(realtimeStatusLogger('home-highlights'));
    return () => { void supabase.removeChannel(channel); };
  }, [refresh]));
  return { matches, players, teams, error, refresh };
}
