import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { MapChallenge } from './live-map-types';
import { useMemo } from 'react';
import { useThemeColors } from '@/theme/theme-context';

interface LiveMapProps {
  challenges: MapChallenge[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function LiveMap({ challenges, selectedId, onSelect }: LiveMapProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  empty: { ...StyleSheet.absoluteFill, backgroundColor: colors.mapBackground, alignItems: 'center', justifyContent: 'center', padding: 28 },
  emptyText: { color: colors.mapText, textAlign: 'center', lineHeight: 20 },
  map: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.mapBackground, overflow: 'hidden' },
  mapLabel: { position: 'absolute', top: 12, left: 14, color: colors.mapText, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  marker: { position: 'absolute', minWidth: 42, height: 42, paddingHorizontal: 8, borderRadius: 21, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: -21 }, { translateY: -21 }] },
  markerSelected: { backgroundColor: colors.accent, borderColor: colors.text },
  markerText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  markerTextSelected: { color: colors.background },
}), [colors]);

  if (!challenges.length) {
    return <View style={styles.empty}><Text style={styles.emptyText}>Challenge locations will appear here when teams post matches with a ground.</Text></View>;
  }
  const latitudes = challenges.map((challenge) => challenge.latitude);
  const longitudes = challenges.map((challenge) => challenge.longitude);
  const latSpan = Math.max(Math.max(...latitudes) - Math.min(...latitudes), 0.01);
  const lngSpan = Math.max(Math.max(...longitudes) - Math.min(...longitudes), 0.01);
  const north = Math.max(...latitudes) + latSpan * 0.15;
  const south = Math.min(...latitudes) - latSpan * 0.15;
  const west = Math.min(...longitudes) - lngSpan * 0.15;
  const east = Math.max(...longitudes) + lngSpan * 0.15;
  return (
    <View style={styles.map}>
      <Text style={styles.mapLabel}>Challenge locations</Text>
      {challenges.map((challenge) => {
        const left = `${12 + ((challenge.longitude - west) / (east - west)) * 76}%` as const;
        const top = `${18 + ((north - challenge.latitude) / (north - south)) * 70}%` as const;
        return (
          <TouchableOpacity
            key={challenge.id}
            accessibilityRole="button"
            accessibilityLabel={`${challenge.name}, ${challenge.sport}`}
            style={[styles.marker, { left, top }, selectedId === challenge.id && styles.markerSelected]}
            onPress={() => onSelect(challenge.id)}
          >
            <Text style={[styles.markerText, selectedId === challenge.id && styles.markerTextSelected]}>
              {challenge.initials}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

