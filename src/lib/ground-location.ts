import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { calculateDistance, formatDistance } from '@/lib/nearby';

export interface GeoPoint {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  timestamp?: number;
}

export interface GroundLocationTarget {
  id?: string;
  name: string;
  area_label?: string | null;
  lat: number;
  lng: number;
}

export type LocationTrackingStatus =
  | 'idle'
  | 'requesting'
  | 'tracking'
  | 'denied'
  | 'unavailable'
  | 'error';

const COORD_REGEX = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

/**
 * Validates that latitude and longitude are finite numbers within WGS84 bounds.
 */
export function isValidCoordinates(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/**
 * Parses a "lat, lng" coordinate string into a GeoPoint, or returns null if invalid.
 */
export function parseCoordinateString(value: string): GeoPoint | null {
  const match = COORD_REGEX.exec(value);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (!isValidCoordinates(latitude, longitude)) return null;
  return { latitude, longitude };
}

/**
 * Formats coordinates for display and copying.
 */
export function formatCoordinates(lat: number, lng: number, decimals = 5): string {
  return `${lat.toFixed(decimals)}, ${lng.toFixed(decimals)}`;
}

/**
 * Builds a Google Maps search URL for a ground's exact coordinates.
 */
export function getGroundMapUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

/**
 * Builds a Google Maps directions URL to a ground, optionally from the user's current position.
 */
export function getGroundDirectionsUrl(
  lat: number,
  lng: number,
  origin?: GeoPoint | null,
): string {
  const destination = encodeURIComponent(`${lat},${lng}`);
  if (origin && isValidCoordinates(origin.latitude, origin.longitude)) {
    const originParam = encodeURIComponent(`${origin.latitude},${origin.longitude}`);
    return `https://www.google.com/maps/dir/?api=1&origin=${originParam}&destination=${destination}&travelmode=driving`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}

/**
 * Calculates compass bearing in degrees (0-360) and cardinal label from `from` to `to`.
 */
export function calculateBearing(
  from: GeoPoint,
  to: GeoPoint,
): { degrees: number; cardinal: string } {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  const lat1 = toRad(from.latitude);
  const lat2 = toRad(to.latitude);
  const dLon = toRad(to.longitude - from.longitude);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const degrees = (toDeg(Math.atan2(y, x)) + 360) % 360;

  const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
  const cardinal = cardinals[Math.round(degrees / 45) % 8];
  return { degrees: Math.round(degrees), cardinal };
}

/**
 * Formats live distance and optional bearing from user location to a ground.
 */
export function getGroundTrackingSummary(
  ground: GroundLocationTarget,
  userLocation?: GeoPoint | null,
): { distanceKm: number; distanceLabel: string; cardinal: string } | null {
  if (!userLocation || !isValidCoordinates(ground.lat, ground.lng)) return null;
  const distanceKm = calculateDistance(
    userLocation.latitude,
    userLocation.longitude,
    ground.lat,
    ground.lng,
  );
  const { cardinal } = calculateBearing(userLocation, {
    latitude: ground.lat,
    longitude: ground.lng,
  });
  return {
    distanceKm,
    distanceLabel: formatDistance(distanceKm),
    cardinal,
  };
}

/**
 * Builds a shareable text message containing the ground name, area, coordinates, and map links.
 */
export function getGroundShareMessage(
  ground: GroundLocationTarget,
  userLocation?: GeoPoint | null,
): string {
  const mapUrl = getGroundMapUrl(ground.lat, ground.lng);
  const directionsUrl = getGroundDirectionsUrl(ground.lat, ground.lng, userLocation);
  const coords = formatCoordinates(ground.lat, ground.lng);
  const lines = [
    `📍 ${ground.name}`,
    ground.area_label ? `Area: ${ground.area_label}` : null,
    `Coordinates: ${coords}`,
    `View on Map: ${mapUrl}`,
    `Get Directions: ${directionsUrl}`,
  ].filter(Boolean);

  return lines.join('\n');
}

/**
 * Shares a ground's live location & map link using the native Share sheet (or clipboard fallback on web).
 */
export async function shareGroundLocation(
  ground: GroundLocationTarget,
  userLocation?: GeoPoint | null,
): Promise<{ shared: boolean; copied: boolean }> {
  const message = getGroundShareMessage(ground, userLocation);

  if (Platform.OS !== 'web' && typeof Share?.share === 'function') {
    try {
      const result = await Share.share({
        title: `${ground.name} Location`,
        message,
      });
      return { shared: result.action !== Share.dismissedAction, copied: false };
    } catch {
      // Fall through to clipboard fallback
    }
  } else if (
    Platform.OS === 'web' &&
    typeof globalThis.navigator !== 'undefined' &&
    typeof (globalThis.navigator as { share?: (data: { title?: string; text?: string; url?: string }) => Promise<void> }).share === 'function'
  ) {
    try {
      await (globalThis.navigator as { share: (data: { title?: string; text?: string; url?: string }) => Promise<void> }).share({
        title: `${ground.name} Location`,
        text: message,
        url: getGroundMapUrl(ground.lat, ground.lng),
      });
      return { shared: true, copied: false };
    } catch {
      // Fall through to clipboard fallback if user cancelled or browser blocked
    }
  }

  await Clipboard.setStringAsync(message);
  return { shared: false, copied: true };
}

/**
 * Copies ground coordinates or Google Maps link to the clipboard.
 */
export async function copyGroundLocationLink(ground: GroundLocationTarget): Promise<void> {
  await Clipboard.setStringAsync(getGroundMapUrl(ground.lat, ground.lng));
}

/**
 * Opens external map app / browser for turn-by-turn directions to the ground.
 */
export async function openGroundDirections(
  ground: GroundLocationTarget,
  userLocation?: GeoPoint | null,
): Promise<boolean> {
  const url = getGroundDirectionsUrl(ground.lat, ground.lng, userLocation);
  try {
    if (Platform.OS === 'web' && typeof globalThis.window !== 'undefined') {
      globalThis.window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    }
    const supported = await Linking.canOpenURL(url);
    if (!supported) return false;
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

type GeolocationPositionLike = {
  coords: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    heading?: number | null;
    speed?: number | null;
  };
  timestamp?: number;
};

type GeolocationErrorLike = {
  code?: number;
  message?: string;
};

type GeolocationLike = {
  getCurrentPosition: (
    success: (pos: GeolocationPositionLike) => void,
    error?: (err: GeolocationErrorLike) => void,
    options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number },
  ) => void;
  watchPosition?: (
    success: (pos: GeolocationPositionLike) => void,
    error?: (err: GeolocationErrorLike) => void,
    options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number },
  ) => number;
  clearWatch?: (id: number) => void;
};

function getGeolocationApi(): GeolocationLike | null {
  const nav = globalThis.navigator as { geolocation?: GeolocationLike } | undefined;
  return nav?.geolocation ?? null;
}

function toGeoPoint(pos: GeolocationPositionLike): GeoPoint {
  return {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracy: pos.coords.accuracy ?? null,
    heading: pos.coords.heading ?? null,
    speed: pos.coords.speed ?? null,
    timestamp: pos.timestamp ?? Date.now(),
  };
}

/**
 * Requests a single high-accuracy GPS fix. Never throws; returns `{ ok, location, status, message }`.
 */
export function getCurrentPositionOnce(): Promise<
  | { ok: true; location: GeoPoint }
  | { ok: false; status: 'denied' | 'unavailable' | 'error'; message: string }
> {
  const geo = getGeolocationApi();
  if (!geo) {
    return Promise.resolve({
      ok: false,
      status: 'unavailable',
      message: 'Live GPS is not available on this device/browser.',
    });
  }

  return new Promise((resolve) => {
    geo.getCurrentPosition(
      (pos) => resolve({ ok: true, location: toGeoPoint(pos) }),
      (err) => {
        if (err?.code === 1) {
          resolve({
            ok: false,
            status: 'denied',
            message: 'Location permission denied. Enable location access to track grounds live.',
          });
          return;
        }
        resolve({
          ok: false,
          status: 'error',
          message: err?.message || 'Unable to determine your current location.',
        });
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 },
    );
  });
}

/**
 * React hook for live GPS tracking (one-shot or continuous watchPosition).
 */
export function useLiveUserLocation(autoStart = false) {
  const [location, setLocation] = useState<GeoPoint | null>(null);
  const [status, setStatus] = useState<LocationTrackingStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [isWatching, setIsWatching] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const stopTracking = useCallback(() => {
    const geo = getGeolocationApi();
    if (watchIdRef.current !== null && geo?.clearWatch) {
      geo.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (mountedRef.current) {
      setIsWatching(false);
      setStatus((prev) => (prev === 'tracking' ? 'idle' : prev));
    }
  }, []);

  const refreshOnce = useCallback(async () => {
    setStatus('requesting');
    setError(null);
    const res = await getCurrentPositionOnce();
    if (!mountedRef.current) return null;
    if (res.ok) {
      setLocation(res.location);
      setStatus('tracking');
      return res.location;
    }
    setStatus(res.status);
    setError(res.message);
    return null;
  }, []);

  const startTracking = useCallback(() => {
    const geo = getGeolocationApi();
    if (!geo) {
      setStatus('unavailable');
      setError('Live GPS tracking is not available on this device/browser.');
      return;
    }

    if (watchIdRef.current !== null && geo.clearWatch) {
      geo.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    setStatus('requesting');
    setError(null);
    setIsWatching(true);

    if (typeof geo.watchPosition === 'function') {
      watchIdRef.current = geo.watchPosition(
        (pos) => {
          if (!mountedRef.current) return;
          setLocation(toGeoPoint(pos));
          setStatus('tracking');
          setError(null);
        },
        (err) => {
          if (!mountedRef.current) return;
          setIsWatching(false);
          if (err?.code === 1) {
            setStatus('denied');
            setError('Location permission denied. Enable location access to track grounds live.');
          } else {
            setStatus('error');
            setError(err?.message || 'Unable to track your live location.');
          }
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
      );
    } else {
      void refreshOnce();
    }
  }, [refreshOnce]);

  useEffect(() => {
    mountedRef.current = true;
    if (autoStart) {
      void Promise.resolve().then(() => {
        if (mountedRef.current) void refreshOnce();
      });
    }
    return () => {
      mountedRef.current = false;
      const geo = getGeolocationApi();
      if (watchIdRef.current !== null && geo?.clearWatch) {
        geo.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [autoStart, refreshOnce]);

  return {
    location,
    status,
    error,
    isWatching,
    refreshOnce,
    startTracking,
    stopTracking,
  };
}
