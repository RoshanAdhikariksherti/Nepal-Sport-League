import { supabase } from '@/lib/supabase';
import { registerSessionCacheReset } from '@/lib/session-caches';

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

/**
 * Find nearest grounds to a given location.
 */
export async function findNearestGrounds(
  lat: number,
  lon: number,
  limit = 5
): Promise<NearbyResult<any>[]> {
  const { data, error } = await supabase.rpc('search_grounds', {
    p_lat: lat,
    p_lng: lon,
    p_radius_km: 50,
    p_limit: Math.max(limit, 10),
    p_offset: 0,
  });

  if (error || !data) return [];

  return (data as any[])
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
}

/**
 * Find nearest upcoming matches to a given location.
 */
export async function findNearestMatches(
  lat: number,
  lon: number,
  limit = 5
): Promise<NearbyResult<any>[]> {
  const { data, error } = await supabase.rpc('search_challenges', {
    p_lat: lat,
    p_lng: lon,
    p_radius_km: 50,
    p_from: new Date().toISOString(),
    p_limit: 20,
    p_offset: 0,
  });

  if (error || !data) return [];

  return (data as any[])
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
}

/**
 * Find nearest upcoming tournaments by date (closest start date).
 */
export async function findNearestTournaments(
  limit = 5
): Promise<NearbyResult<any>[]> {
  const today = new Date().toISOString().slice(0, 10);
  const [upcoming, active] = await Promise.all([
    supabase.rpc('list_leagues', { p_sport: null, p_status: 'upcoming' }),
    supabase.rpc('list_leagues', { p_sport: null, p_status: 'active' }),
  ]);

  if (upcoming.error || active.error) return [];

  return [...(upcoming.data ?? []), ...(active.data ?? [])]
    .filter((l: any) => l.starts_on != null && l.starts_on >= today)
    .sort((a: any, b: any) => a.starts_on.localeCompare(b.starts_on))
    .slice(0, limit)
    .map((tournament: any) => ({
      data: tournament,
      distance: 0,
      distanceLabel: formatTimeUntil(tournament.starts_on),
    }));
}

/**
 * Find nearest players to a given location.
 */
export async function findNearestPlayers(
  lat: number,
  lon: number,
  limit = 5
): Promise<NearbyResult<any>[]> {
  const { data, error } = await supabase.rpc('search_players', {
    p_lat: lat,
    p_lng: lon,
    p_radius_km: 25,
    p_sort: 'top',
    p_limit: Math.max(limit, 10),
    p_offset: 0,
  });

  if (error || !data) return [];

  return (data as any[])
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
