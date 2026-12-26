import MapView, { Marker } from 'react-native-maps';
import Constants from 'expo-constants';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { LiveMapProps } from './live-map-types';
import { useEffect, useMemo, useRef } from 'react';
import { useThemeColors } from '@/theme/theme-context';

export default function LiveMap({
  challenges,
  grounds = [],
  selectedId,
  selectedType = 'challenge',
  onSelect,
  userLocation = null,
  focusTarget = null,
}: LiveMapProps) {
  const colors = useThemeColors();
  const mapRef = useRef<MapView | null>(null);
  const extra = Constants.expoConfig?.extra as
    | { hasAndroidMapsKey?: boolean; hasIosMapsKey?: boolean }
    | undefined;
  const isMissingAndroidMapsKey = Platform.OS === 'android' && extra?.hasAndroidMapsKey !== true;

  const styles = useMemo(() => StyleSheet.create({
    empty: { ...StyleSheet.absoluteFill, backgroundColor: colors.mapBackground, alignItems: 'center', justifyContent: 'center', padding: 28 },
    emptyText: { color: colors.mapText, textAlign: 'center', lineHeight: 20 },
    marker: {
      minWidth: 40,
      height: 40,
      paddingHorizontal: 8,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 4,
    },
    markerSelected: { backgroundColor: colors.accent, borderColor: colors.text, transform: [{ scale: 1.12 }] },
    markerText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
    markerTextSelected: { color: colors.onPrimary },
    groundMarker: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 4,
    },
    groundMarkerSelected: { backgroundColor: colors.primary, borderColor: colors.text, transform: [{ scale: 1.15 }] },
    userMarker: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: 'rgba(59, 130, 246, 0.25)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    userDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: '#3B82F6',
      borderWidth: 2,
      borderColor: '#FFFFFF',
    },
  }), [colors]);

  useEffect(() => {
    if (!focusTarget || !mapRef.current) return;
    mapRef.current.animateToRegion(
      {
        latitude: focusTarget.latitude,
        longitude: focusTarget.longitude,
        latitudeDelta: 0.025,
        longitudeDelta: 0.025,
      },
      350,
    );
  }, [focusTarget]);

  if (isMissingAndroidMapsKey) {
    return (
      <View style={styles.empty}>
        <Ionicons name="map-outline" size={32} color={colors.mapText} style={{ marginBottom: 8 }} />
        <Text style={styles.emptyText}>
          Map preview is unavailable in this build because a Google Maps API key is not configured.
        </Text>
      </View>
    );
  }

  if (!challenges.length && !grounds.length && !userLocation) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>
          Grounds and challenge locations will appear here once loaded.
        </Text>
      </View>
    );
  }

  const initialPoint = focusTarget ?? grounds[0] ?? challenges[0] ?? userLocation!;
  return (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      initialRegion={{
        latitude: initialPoint.latitude,
        longitude: initialPoint.longitude,
        latitudeDelta: 0.075,
        longitudeDelta: 0.075,
      }}
      mapType="standard"
      showsUserLocation={Boolean(userLocation)}
      showsMyLocationButton={false}
      showsCompass
      showsBuildings
      showsTraffic={false}
      toolbarEnabled
      loadingEnabled
    >
      {grounds.map((ground) => {
        const isSelected = selectedType === 'ground' && selectedId === ground.id;
        return (
          <Marker
            key={`ground-${ground.id}`}
            coordinate={{ latitude: ground.latitude, longitude: ground.longitude }}
            title={ground.name}
            description={ground.areaLabel || (ground.verified ? 'Verified Ground' : 'Sports Ground')}
            onPress={() => onSelect(ground.id, 'ground')}
          >
            <View style={[styles.groundMarker, isSelected && styles.groundMarkerSelected]}>
              <Ionicons
                name={ground.verified ? 'shield-checkmark' : 'location'}
                size={18}
                color={isSelected ? colors.onPrimary : colors.primary}
              />
            </View>
          </Marker>
        );
      })}

      {challenges.map((challenge) => {
        const isSelected = selectedType === 'challenge' && selectedId === challenge.id;
        return (
          <Marker
            key={`challenge-${challenge.id}`}
            coordinate={{ latitude: challenge.latitude, longitude: challenge.longitude }}
            title={challenge.name}
            description={`${challenge.sport} · ${challenge.ground}`}
            onPress={() => onSelect(challenge.id, 'challenge')}
          >
            <View style={[styles.marker, isSelected && styles.markerSelected]}>
              <Text style={[styles.markerText, isSelected && styles.markerTextSelected]}>
                {challenge.initials}
              </Text>
            </View>
          </Marker>
        );
      })}

      {userLocation ? (
        <Marker
          coordinate={{ latitude: userLocation.latitude, longitude: userLocation.longitude }}
          title="Your Live Location"
          anchor={{ x: 0.5, y: 0.5 }}
        >
          <View style={styles.userMarker}>
            <View style={styles.userDot} />
          </View>
        </Marker>
      ) : null}
    </MapView>
  );
}
