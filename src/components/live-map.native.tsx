import MapView, { Marker } from 'react-native-maps';
import { StyleSheet, Text, View } from 'react-native';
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
  marker: {
    minWidth: 42,
    height: 42,
    paddingHorizontal: 8,
    borderRadius: 21,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  markerSelected: { backgroundColor: colors.accent, borderColor: colors.text, transform: [{ scale: 1.12 }] },
  markerText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  markerTextSelected: { color: colors.background },
}), [colors]);

  if (!challenges.length) {
    return <View style={styles.empty}><Text style={styles.emptyText}>Challenge locations will appear here when teams post matches with a ground.</Text></View>;
  }
  const firstChallenge = challenges[0];
  return (
    <MapView
      style={StyleSheet.absoluteFill}
      initialRegion={{
        latitude: firstChallenge.latitude,
        longitude: firstChallenge.longitude,
        latitudeDelta: 0.075,
        longitudeDelta: 0.075,
      }}
      mapType="standard"
      showsCompass
      showsBuildings
      showsTraffic={false}
      toolbarEnabled
      loadingEnabled
    >
      {challenges.map((challenge) => (
        <Marker
          key={challenge.id}
          coordinate={{ latitude: challenge.latitude, longitude: challenge.longitude }}
          title={challenge.name}
          description={`${challenge.sport} · ${challenge.ground}`}
          onPress={() => onSelect(challenge.id)}
        >
          <View style={[styles.marker, selectedId === challenge.id && styles.markerSelected]}>
            <Text style={[styles.markerText, selectedId === challenge.id && styles.markerTextSelected]}>
              {challenge.initials}
            </Text>
          </View>
        </Marker>
      ))}
    </MapView>
  );
}

