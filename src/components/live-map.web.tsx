import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { LiveMapProps } from './live-map-types';
import { useMemo } from 'react';
import { useThemeColors } from '@/theme/theme-context';

export default function LiveMap({
  challenges,
  grounds = [],
  selectedId,
  selectedType = 'challenge',
  onSelect,
  userLocation = null,
}: LiveMapProps) {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    empty: { ...StyleSheet.absoluteFill, backgroundColor: colors.mapBackground, alignItems: 'center', justifyContent: 'center', padding: 28 },
    emptyText: { color: colors.mapText, textAlign: 'center', lineHeight: 20 },
    map: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.mapBackground, overflow: 'hidden' },
    gridLineH: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.06)' },
    gridLineV: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.06)' },
    legend: {
      position: 'absolute',
      bottom: 12,
      left: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      backgroundColor: 'rgba(2, 24, 14, 0.85)',
    },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    legendText: { color: colors.text, fontSize: 10, fontWeight: '600' },
    dotPrimary: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
    dotAccent: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
    dotUser: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#3B82F6' },
    marker: { position: 'absolute', minWidth: 40, height: 40, paddingHorizontal: 8, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: -20 }, { translateY: -20 }], zIndex: 2 },
    markerSelected: { backgroundColor: colors.accent, borderColor: colors.text, zIndex: 4 },
    markerText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
    markerTextSelected: { color: colors.background },
    groundMarker: { position: 'absolute', width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: -19 }, { translateY: -19 }], zIndex: 2 },
    groundMarkerSelected: { backgroundColor: colors.primary, borderColor: colors.text, zIndex: 5, transform: [{ translateX: -19 }, { translateY: -19 }, { scale: 1.12 }] },
    userMarker: { position: 'absolute', width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(59, 130, 246, 0.28)', alignItems: 'center', justifyContent: 'center', transform: [{ translateX: -12 }, { translateY: -12 }], zIndex: 6 },
    userDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#3B82F6', borderWidth: 2, borderColor: '#FFFFFF' },
  }), [colors]);

  const points = [
    ...grounds.map((g) => ({ latitude: g.latitude, longitude: g.longitude })),
    ...challenges.map((c) => ({ latitude: c.latitude, longitude: c.longitude })),
    ...(userLocation ? [{ latitude: userLocation.latitude, longitude: userLocation.longitude }] : []),
  ];

  if (!points.length) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>
          Grounds and challenge locations will appear here once loaded.
        </Text>
      </View>
    );
  }

  const latitudes = points.map((p) => p.latitude);
  const longitudes = points.map((p) => p.longitude);
  const latSpan = Math.max(Math.max(...latitudes) - Math.min(...latitudes), 0.012);
  const lngSpan = Math.max(Math.max(...longitudes) - Math.min(...longitudes), 0.012);
  const north = Math.max(...latitudes) + latSpan * 0.18;
  const south = Math.min(...latitudes) - latSpan * 0.18;
  const west = Math.min(...longitudes) - lngSpan * 0.18;
  const east = Math.max(...longitudes) + lngSpan * 0.18;

  const project = (lat: number, lng: number) => ({
    left: `${10 + ((lng - west) / (east - west)) * 80}%` as const,
    top: `${16 + ((north - lat) / (north - south)) * 68}%` as const,
  });

  return (
    <View style={styles.map}>
      {[25, 50, 75].map((pct) => (
        <View key={`h-${pct}`} style={[styles.gridLineH, { top: `${pct}%` }]} />
      ))}
      {[25, 50, 75].map((pct) => (
        <View key={`v-${pct}`} style={[styles.gridLineV, { left: `${pct}%` }]} />
      ))}

      {grounds.map((ground) => {
        const pos = project(ground.latitude, ground.longitude);
        const isSelected = selectedType === 'ground' && selectedId === ground.id;
        return (
          <TouchableOpacity
            key={`ground-${ground.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Ground ${ground.name}`}
            style={[styles.groundMarker, pos, isSelected && styles.groundMarkerSelected]}
            onPress={() => onSelect(ground.id, 'ground')}
          >
            <Ionicons
              name={ground.verified ? 'shield-checkmark' : 'location'}
              size={18}
              color={isSelected ? colors.background : colors.primary}
            />
          </TouchableOpacity>
        );
      })}

      {challenges.map((challenge) => {
        const pos = project(challenge.latitude, challenge.longitude);
        const isSelected = selectedType === 'challenge' && selectedId === challenge.id;
        return (
          <TouchableOpacity
            key={`challenge-${challenge.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${challenge.name}, ${challenge.sport}`}
            style={[styles.marker, pos, isSelected && styles.markerSelected]}
            onPress={() => onSelect(challenge.id, 'challenge')}
          >
            <Text style={[styles.markerText, isSelected && styles.markerTextSelected]}>
              {challenge.initials}
            </Text>
          </TouchableOpacity>
        );
      })}

      {userLocation ? (
        <View style={[styles.userMarker, project(userLocation.latitude, userLocation.longitude)]}>
          <View style={styles.userDot} />
        </View>
      ) : null}

      <View style={styles.legend}>
        {grounds.length > 0 ? (
          <View style={styles.legendItem}>
            <View style={styles.dotPrimary} />
            <Text style={styles.legendText}>Grounds ({grounds.length})</Text>
          </View>
        ) : null}
        {challenges.length > 0 ? (
          <View style={styles.legendItem}>
            <View style={styles.dotAccent} />
            <Text style={styles.legendText}>Challenges ({challenges.length})</Text>
          </View>
        ) : null}
        {userLocation ? (
          <View style={styles.legendItem}>
            <View style={styles.dotUser} />
            <Text style={styles.legendText}>You (Live)</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
