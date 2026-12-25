import { supabase } from '@/lib/supabase';
import { registerSessionCacheReset } from '@/lib/session-caches';
import { queryWithCache } from '@/lib/query-cache';

/**
 * Calculate distance between two coordinates using Haversine formula.
 * Returns distance in kilometers.
 */
export function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/** Format distance for display */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)}m away`;
  return `${km.toFixed(1)}km away`;
}

/** Format time until a date */
export function formatTimeUntil(dateStr: string): string {
  const target = new Date(dateStr).getTime();
  const now = Date.now();
  const diff = target - now;
  if (diff < 0) return 'Started';
  const hours = Math.floor(diff / (1000 * 60 * 60));
  if (hours < 24) return `in ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `in ${days}d`;
  return new Date(dateStr).toLocaleDateString('en-NP', { day: 'numeric', month: 'short' });
}

export interface NearbyResult<T> {
  data: T;
  distance: number;
  distanceLabel: string;
}

/** Row shape returned by the `search_grounds` RPC. */
export interface NearbyGroundRow {
  id: string;
  name: string;
  area_label: string | null;
  lat: number | null;
  lng: number | null;
  verified: boolean;
  distance_km: number | null;
}

/** Row shape returned by the `search_challenges` RPC. */
export interface NearbyChallengeRow {
  id: string;
  team_id: string | null;
  team_name: string | null;
  team_logo_path: string | null;
  team_rating_avg: number | null;
  team_reliability_pct: number | null;
  team_played: number | null;
  sport_id: number | null;
  ground_name: string | null;
  lat: number | null;
  lng: number | null;
  starts_at: string | null;
  players_per_side: number | null;
  skill: string | null;
  format: string | null;
  notes: string | null;
  league_id: string | null;
  distance_km: number | null;
  is_mine: boolean;
  my_request_status: string | null;
  total_count: number;
}

/** `search_challenges` row enriched with the display fields `findNearestMatches` derives. */
export interface NearbyMatchData extends NearbyChallengeRow {
  home_team_name: string;
  away_team_name: string;
  venue: string | null;
}

/** Row shape returned by the `search_players` RPC. */
export interface NearbyPlayerRow {
  id: string;
  display_name: string;
  avatar_path: string | null;
  position: string | null;
  skill: string | null;
  matches_played: number | null;
  rating_avg: number | null;
  r_count: number | null;
  reliability_pct: number | null;
  distance_km: number | null;
  area_label: string | null;
  is_me: boolean;
  total_count: number;
}

/**
 * Find nearest grounds to a given location.
 */
export async function findNearestGrounds(
  lat: number,
  lon: number,
  limit = 5
): Promise<NearbyResult<NearbyGroundRow>[]> {
  const cacheKey = `nearby:grounds:${lat.toFixed(2)}:${lon.toFixed(2)}:${limit}`;
  return queryWithCache<NearbyResult<NearbyGroundRow>[]>(
    cacheKey,
    async () => {
      const { data, error } = await supabase.rpc('search_grounds', {
        p_lat: lat,
        p_lng: lon,
        p_radius_km: 50,
        p_limit: Math.max(limit, 10),
        p_offset: 0,
      });

      if (error || !data) return [];

      return (data as NearbyGroundRow[])
        .map((ground) => {
          const distance = ground.distance_km == null ? 999 : Number(ground.distance_km);
          return {
            data: ground,
            distance,
            distanceLabel: distance >= 999 ? (ground.area_label ?? 'Nearby') : formatDistance(distance),
          };
        })
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit);
    },
    { ttlMs: 45_000, offlineFallback: true, staleWhileRevalidate: true }
  );
}

/**
 * Find nearest upcoming matches to a given location.
 */
export async function findNearestMatches(
  lat: number,
  lon: number,
  limit = 5
): Promise<NearbyResult<NearbyMatchData>[]> {
  const cacheKey = `nearby:matches:${lat.toFixed(2)}:${lon.toFixed(2)}:${limit}`;
  return queryWithCache<NearbyResult<NearbyMatchData>[]>(
    cacheKey,
    async () => {
      const { data, error } = await supabase.rpc('search_challenges', {
        p_lat: lat,
        p_lng: lon,
        p_radius_km: 50,
        p_from: new Date().toISOString(),
        p_limit: 20,
        p_offset: 0,
      });

      if (error || !data) return [];

      return (data as NearbyChallengeRow[])
        .map((challenge) => {
          const distance = challenge.distance_km == null ? 999 : Number(challenge.distance_km);
          return {
            data: {
              ...challenge,
              home_team_name: challenge.team_name ?? 'Open fixture',
              away_team_name: 'Open',
              venue: challenge.ground_name,
            },
            distance,
            distanceLabel: distance >= 999 ? 'Upcoming' : formatDistance(distance),
          };
        })
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit);
    },
    { ttlMs: 30_000, offlineFallback: true, staleWhileRevalidate: true }
  );
}

/**
 * Find nearest upcoming tournaments. If coordinates (lat, lon) are provided,
 * matches are queried to calculate geographical proximity. Falls back to start date.
 */
export async function findNearestTournaments(
  latOrLimit?: number,
  lon?: number,
  limit = 5
): Promise<NearbyResult<any>[]> {
  let lat: number | undefined;
  let lng: number | undefined;
  let maxLimit = limit;

  if (typeof lon === 'number') {
    lat = latOrLimit;
    lng = lon;
    maxLimit = limit;
  } else if (typeof latOrLimit === 'number') {
    maxLimit = latOrLimit;
  }

  const cacheKey = `nearby:tournaments:${lat != null ? lat.toFixed(2) : 'all'}:${lng != null ? lng.toFixed(2) : 'all'}:${maxLimit}`;
  return queryWithCache(
    cacheKey,
    async () => {
      const today = new Date().toISOString().slice(0, 10);
      const [upcoming, active] = await Promise.all([
        supabase.rpc('list_leagues', { p_sport: null, p_status: 'upcoming' }),
        supabase.rpc('list_leagues', { p_sport: null, p_status: 'active' }),
      ]);

      if (upcoming.error || active.error) return [];

      const combined: any[] = [...(upcoming.data ?? []), ...(active.data ?? [])]
        .filter((l: any) => l.starts_on != null && l.starts_on >= today);

      const seen = new Set<string>();
      const tournaments: any[] = [];
      for (const t of combined) {
        if (t?.id && !seen.has(t.id)) {
          seen.add(t.id);
          tournaments.push(t);
        }
      }

      if (tournaments.length === 0) return [];

      const tournamentDistances = new Map<string, number>();

      if (lat != null && lng != null) {
        const tournamentIds = tournaments.map((t) => t.id);
        const { data: matches, error: matchError } = await supabase
          .from('matches')
          .select('league_id, lat, lng')
          .in('league_id', tournamentIds)
          .not('lat', 'is', null)
          .not('lng', 'is', null);

        if (matchError) return [];
        if (matches && matches.length > 0) {
          for (const m of matches) {
            if (m.league_id && m.lat != null && m.lng != null) {
              const d = calculateDistance(lat, lng, Number(m.lat), Number(m.lng));
              const existing = tournamentDistances.get(m.league_id);
              if (existing === undefined || d < existing) {
                tournamentDistances.set(m.league_id, d);
              }
            }
          }
        }
      }

      const geographicallyLocatedTournaments = lat != null && lng != null
        ? tournaments.filter((tournament: any) => tournamentDistances.has(tournament.id))
        : tournaments;

      return geographicallyLocatedTournaments
        .map((tournament: any) => {
          const distance = tournamentDistances.get(tournament.id);
          const hasDistance = distance !== undefined;
          const dist = hasDistance ? distance : 999;
          const timeLabel = formatTimeUntil(tournament.starts_on);
          const distanceLabel = hasDistance
            ? `${formatDistance(distance)} • ${timeLabel}`
            : lat != null && lng != null
              ? `Location unavailable • ${timeLabel}`
              : timeLabel;

          return {
            data: tournament,
            distance: dist,
            distanceLabel,
          };
        })
        .sort((a: any, b: any) => {
          if (lat != null && lng != null) {
            if (a.distance !== b.distance) {
              return a.distance - b.distance;
            }
          }
          return (a.data.starts_on ?? '').localeCompare(b.data.starts_on ?? '');
        })
        .slice(0, maxLimit);
    },
    { ttlMs: 60_000, offlineFallback: true, staleWhileRevalidate: true }
  );
}

/**
 * Find nearest players to a given location.
 */
export async function findNearestPlayers(
  lat: number,
  lon: number,
  limit = 5
): Promise<NearbyResult<NearbyPlayerRow>[]> {
  const cacheKey = `nearby:players:${lat.toFixed(2)}:${lon.toFixed(2)}:${limit}`;
  return queryWithCache<NearbyResult<NearbyPlayerRow>[]>(
    cacheKey,
    async () => {
      const { data, error } = await supabase.rpc('search_players', {
        p_lat: lat,
        p_lng: lon,
        p_radius_km: 25,
        p_sort: 'top',
        p_limit: Math.max(limit, 10),
        p_offset: 0,
      });

      if (error || !data) return [];

      return (data as NearbyPlayerRow[])
        .map((player) => {
          const distance = player.distance_km == null ? 999 : Number(player.distance_km);
          return {
            data: player,
            distance,
            distanceLabel: distance >= 999 ? (player.area_label ?? 'Nearby') : formatDistance(distance),
          };
        })
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit);
    },
    { ttlMs: 45_000, offlineFallback: true, staleWhileRevalidate: true }
  );
}

/**
 * Get user's approximate location from their profile.
 * Falls back to Kathmandu center if not available.
 */
export type UserLocation = { lat: number; lon: number };

const KATHMANDU_CENTER: UserLocation = { lat: 27.7172, lon: 85.324 };
const LOCATION_TTL_MS = 5 * 60_000;

// Home, Discover and Create Match all ask for the same coordinates. Caching for
// five minutes removes two round-trips per screen mount and keeps the stored
// home location from being re-read on every tab switch.
let cachedLocation: (UserLocation & { at: number }) | null = null;
let locationRequest: Promise<UserLocation> | null = null;
registerSessionCacheReset(() => { cachedLocation = null; locationRequest = null; });

export async function getUserLocation(): Promise<UserLocation> {
  if (cachedLocation && Date.now() - cachedLocation.at < LOCATION_TTL_MS) {
    return { lat: cachedLocation.lat, lon: cachedLocation.lon };
  }
  // Single-flight: two screens mounting together share one request.
  if (!locationRequest) {
    locationRequest = (async (): Promise<UserLocation> => {
      try {
        // getSession reads the cached session; auth.getUser() would add a
        // network round-trip just to learn the same user id.
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session?.user) return KATHMANDU_CENTER;

        const { data: home } = await supabase.rpc('get_my_home');
        const row = Array.isArray(home) ? home[0] : home;
        if (row?.lat != null && row?.lng != null) {
          return { lat: Number(row.lat), lon: Number(row.lng) };
        }
      } catch {
        // Fall through to the default below.
      }
      return KATHMANDU_CENTER;
    })().then((value) => {
      cachedLocation = { ...value, at: Date.now() };
      return value;
    }).finally(() => { locationRequest = null; });
  }
  return locationRequest;
}
