import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { isSupabaseConfigured, supabase } from './supabase';
import { cachedRpc, invalidateChallenges } from './queries';
import { loadSports, sportName } from './sports';
import { friendlyError } from './errors';
import { realtimeStatusLogger } from './diagnostics';
import { debounce } from './debounce';
import { isMissingPricingColumnError, type GroundOwnershipType } from '@/lib/ground-pricing';

export interface StoredChallenge {
  id: string;
  team: string;
  sport: string;
  level: string;
  playersPerSide: number;
  startsAt: string;
  date: string;
  time: string;
  ground: string;
  notes?: string;
  status: 'Open' | 'Requested' | 'Confirmed';
}

export interface StoredOpenSpot {
  id: string;
  teamId?: string;
  teamName: string;
  sport: string;
  spots: number;
  positions: string[];
  level: string;
  date: string;
  venue: string;
  lat?: number | null;
  lng?: number | null;
  notes?: string;
  myRequestStatus?: string | null;
  myRequestId?: string | null;
}

export type CreateChallengeInput = {
  teamId: string;
  groundId: string;
  startsAt: string;
  playersPerSide: number;
  skill: 'beginner' | 'intermediate' | 'pro';
  notes?: string;
  targetTeamId?: string | null;
};

export async function addChallenge(input: CreateChallengeInput): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('This service is temporarily unavailable. Please try again later.');
  const { data, error } = await supabase.rpc('create_challenge', {
    p_team_id: input.teamId,
    p_ground_id: input.groundId,
    p_ground_name: null,
    p_lat: null,
    p_lng: null,
    p_starts_at: input.startsAt,
    p_players_per_side: input.playersPerSide,
    p_skill: input.skill,
    p_notes: input.notes ?? null,
    p_target_team_id: input.targetTeamId ?? null,
  });
  if (error) throw error;
  invalidateChallenges();
  return data;
}

export type CreateGroundInput = {
  name: string;
  areaLabel?: string;
  lat: number;
  lng: number;
  isPaid?: boolean;
  ownershipType?: GroundOwnershipType;
  hourlyRateNpr?: number | null;
};

// RLS allows an authenticated, verified user to insert their own unverified ground;
// private.before_ground_insert() stamps created_by and applies the daily limit.
export async function addGround(input: CreateGroundInput): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('This service is temporarily unavailable. Please try again later.');
  const basePayload = {
    name: input.name.trim(),
    area_label: input.areaLabel?.trim() || null,
    lat: input.lat,
    lng: input.lng,
  };
  const isPaid = Boolean(input.isPaid);
  const fullPayload = {
    ...basePayload,
    is_paid: isPaid,
    ownership_type: input.ownershipType ?? (isPaid ? 'private' : 'public'),
    hourly_rate_npr: isPaid && input.hourlyRateNpr && input.hourlyRateNpr > 0 ? Math.round(input.hourlyRateNpr) : null,
  };

  const { data, error } = await supabase
    .from('grounds')
    .insert(fullPayload)
    .select('id')
    .single();
  if (!error) return data.id;

  if (isMissingPricingColumnError(error)) {
    const fallback = await supabase
      .from('grounds')
      .insert(basePayload)
      .select('id')
      .single();
    if (fallback.error) throw fallback.error;
    return fallback.data.id;
  }

  throw error;
}

export async function addOpenSpot(input: { matchId: string; positions: string[]; spots: number; note?: string; minSkill?: string }): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('This service is temporarily unavailable. Please try again later.');
  const { data, error } = await supabase.rpc('create_spot_post', {
    p_match_id: input.matchId,
    p_positions: input.positions,
    p_spots: input.spots,
    p_note: input.note ?? null,
    p_min_skill: input.minSkill ?? 'any',
  });
  if (error) throw error;
  return data;
}

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString();
}

function timeLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '' : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function useRealtimeChallenges() {
  const [challenges, setChallenges] = useState<StoredChallenge[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (force = true) => {
    if (!isSupabaseConfigured) {
      setChallenges([]);
      setError('Challenges are temporarily unavailable. Please try again later.');
      return;
    }
    try {
      const [result, sports] = await Promise.all([
        cachedRpc('search_challenges', { p_limit: 50, p_offset: 0 }, 10000, undefined, force),
        loadSports(),
      ]);
      const { data, error: queryError } = result;
      if (queryError) {
        setError(friendlyError(queryError));
        return;
      }
      const rows = (data ?? []) as {
        id: string; team_name: string; sport_id: number; skill: string; players_per_side: number;
        starts_at: string; ground_name: string; notes: string | null; my_request_status: string | null;
      }[];
      setChallenges(rows.map((row) => ({
        id: row.id,
        team: row.team_name,
        sport: sportName(sports, row.sport_id),
        level: row.skill,
        playersPerSide: row.players_per_side,
        startsAt: row.starts_at,
        date: dateLabel(row.starts_at),
        time: timeLabel(row.starts_at),
        ground: row.ground_name,
        notes: row.notes ?? undefined,
        status: row.my_request_status === 'accepted' ? 'Confirmed' : row.my_request_status ? 'Requested' : 'Open',
      })));
      setError(null);
    } catch (cause) {
      setError(friendlyError(cause));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void refresh(false);
    if (!isSupabaseConfigured) return;
    // Debounced: a busy feed emits many row changes and each one would otherwise
    // refetch the whole list plus the sports catalog.
    const scheduled = debounce(() => { void refresh(); }, 900);
    const channel = supabase.channel(`challenge-feed:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenges' }, () => { scheduled.run(); })
      .subscribe(realtimeStatusLogger('challenge-feed'));
    return () => { scheduled.cancel(); void supabase.removeChannel(channel); };
  }, [refresh]));

  return { challenges, error, refresh };
}

export function useRealtimeOpenSpots() {
  const [spots, setSpots] = useState<StoredOpenSpot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setSpots([]);
      setLoading(false);
      setError('Player openings are temporarily unavailable. Please try again later.');
      return;
    }
    try {
      const [result, sports] = await Promise.all([
        supabase.rpc('search_spots', { p_limit: 50, p_offset: 0 }),
        loadSports(),
      ]);
      const { data, error: queryError } = result;
      if (queryError) {
        setError(friendlyError(queryError));
        return;
      }
      const rows = (data ?? []) as {
        spot_post_id: string; team_id?: string; team_name: string; sport_id: number; spots: number; positions: string[];
        min_skill: string; starts_at: string; ground_name: string; note: string | null;
        my_request_status?: string | null; my_request_id?: string | null;
      }[];
      const spotIds = rows.map((r) => r.spot_post_id).filter(Boolean);
      const coordMap = new Map<string, { lat: number | null; lng: number | null }>();
      if (spotIds.length > 0) {
        const { data: coordRows } = await supabase
          .from('spot_posts')
          .select('id, lat, lng')
          .in('id', spotIds);
        for (const cr of (coordRows ?? []) as { id: string; lat: number | null; lng: number | null }[]) {
          coordMap.set(cr.id, {
            lat: cr.lat != null ? Number(cr.lat) : null,
            lng: cr.lng != null ? Number(cr.lng) : null,
          });
        }
      }
      setSpots(rows.map((row) => {
        const coords = coordMap.get(row.spot_post_id);
        return {
          id: row.spot_post_id,
          teamId: row.team_id,
          teamName: row.team_name,
          sport: sportName(sports, row.sport_id),
          spots: row.spots,
          positions: row.positions ?? [],
          level: row.min_skill,
          date: `${dateLabel(row.starts_at)} ${timeLabel(row.starts_at)}`.trim(),
          venue: row.ground_name,
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
          notes: row.note ?? undefined,
          myRequestStatus: row.my_request_status ?? null,
          myRequestId: row.my_request_id ?? null,
        };
      }));
      setError(null);
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void refresh();
    if (!isSupabaseConfigured) return;
    const scheduled = debounce(() => { void refresh(); }, 900);
    const channelName = `open-spot-feed:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase.channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spot_posts' }, () => { scheduled.run(); })
      .subscribe(realtimeStatusLogger('open-spot-feed'));
    return () => { scheduled.cancel(); void supabase.removeChannel(channel); };
  }, [refresh]));

  return { spots, loading, error, refresh };
}
