import type { GeoPoint } from '@/lib/ground-location';

export interface MapChallenge {
  id: string;
  initials: string;
  name: string;
  sport: string;
  format: string;
  date: string;
  ground: string;
  latitude: number;
  longitude: number;
}

export interface MapGround {
  id: string;
  name: string;
  areaLabel: string | null;
  verified: boolean;
  latitude: number;
  longitude: number;
}

export type MapPinType = 'challenge' | 'ground';

export interface LiveMapProps {
  challenges: MapChallenge[];
  grounds?: MapGround[];
  selectedId: string | null;
  selectedType?: MapPinType;
  onSelect: (id: string, type: MapPinType) => void;
  userLocation?: GeoPoint | null;
  focusTarget?: { latitude: number; longitude: number } | null;
}
