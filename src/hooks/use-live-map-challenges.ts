import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import type { MapChallenge } from '@/components/live-map-types';

function getInitials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'NS';
}

export function useLiveMapChallenges() {
  const [challenges, setChallenges] = useState<MapChallenge[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    let active = true;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return () => { active = false; };
    }

    const pollTimer = setInterval(() => { void loadChallenges(); }, 45_000);

    async function loadChallenges() {
      const { data, error } = await supabase
        .from('challenges')
        .select('id, ground_name, lat, lng, starts_at, players_per_side, skill, teams!challenges_team_id_fkey(name), sports(name)')
        .eq('status', 'open')
        .gt('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: true })
        .limit(50);

      if (!active) return;
      if (error) {
        setIsLive(false);
        setIsLoading(false);
        return;
      }

      const rows = (data ?? []).map((row) => {
        const teamRelation = Array.isArray(row.teams) ? row.teams[0] : row.teams;
        const sportRelation = Array.isArray(row.sports) ? row.sports[0] : row.sports;
        const name = teamRelation?.name ?? row.ground_name;
        const latitude = Number(row.lat);
        const longitude = Number(row.lng);
        const date = new Date(row.starts_at);
        const dateLabel = date.toLocaleString(undefined, {
          weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
        });

        return {
          id: row.id,
          initials: getInitials(name),
          name,
          sport: sportRelation?.name ?? 'Sport',
          format: `${row.skill} · ${row.players_per_side} a side`,
          date: dateLabel,
          ground: row.ground_name,
          latitude,
          longitude,
        } satisfies MapChallenge;
      }).filter((row) => Number.isFinite(row.latitude) && Number.isFinite(row.longitude));

      setChallenges(rows);
      setIsLive(true);
      setIsLoading(false);
    }

    function scheduleRefresh() {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void loadChallenges(); }, 250);
    }

    void loadChallenges();
    const channel = supabase
      .channel('live-map-challenges')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenges' }, scheduleRefresh)
      .subscribe(realtimeStatusLogger('live-map-challenges'));

    return () => {
      active = false;
      clearInterval(pollTimer);
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, []));

  return { challenges, isLive, isLoading };
}
