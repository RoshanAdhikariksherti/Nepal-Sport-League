import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';
import { Screen, Pill, EmptyState, ErrorState } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Ground = {
  id: string;
  name: string;
  area_label: string | null;
  lat: number;
  lng: number;
  verified: boolean;
};

const REGIONS = ['All', 'Kathmandu', 'Pokhara', 'Lalitpur', 'Chitwan', 'Bhaktapur'];

export default function GroundLocationsScreen() {
  const colors = useThemeColors();
  const router = useRouter();

  const [grounds, setGrounds] = useState<Ground[]>([]);
  const [selectedRegion, setSelectedRegion] = useState('All');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          paddingHorizontal: 16,
          paddingVertical: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
        title: { fontSize: 18, fontWeight: 'bold' },
        container: { flex: 1, paddingHorizontal: 16 },
        regionBar: { flexDirection: 'row', gap: 8, marginBottom: 14 },
        regionChip: {
          paddingHorizontal: 14,
          paddingVertical: 7,
          borderRadius: radii.sm,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        regionChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
        regionText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
        regionTextActive: { color: colors.background, fontWeight: 'bold' },
        groundCard: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 14,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          marginBottom: 10,
          borderWidth: 1,
          borderColor: colors.border,
        },
        iconCircle: {
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: colors.surfaceNeutral,
          alignItems: 'center',
          justifyContent: 'center',
        },
        info: { flex: 1 },
        name: { fontSize: 14, fontWeight: 'bold', color: colors.text },
        area: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
        mapBanner: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 16,
          borderRadius: radii.md,
          backgroundColor: colors.primaryLight,
          borderWidth: 1,
          borderColor: colors.primary,
          marginBottom: 16,
        },
        mapTitle: { fontSize: 15, fontWeight: 'bold', color: colors.primary },
        mapSubtitle: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
      }),
    [colors]
  );

  const loadGrounds = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('grounds')
        .select('id, name, area_label, lat, lng, verified')
        .order('name')
        .limit(40);
      if (error) throw error;
      if (data) setGrounds(data as Ground[]);
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadGrounds();
    }, [loadGrounds])
  );

  const filteredGrounds = useMemo(() => {
    if (selectedRegion === 'All') return grounds;
    return grounds.filter(
      (g) =>
        g.name.toLowerCase().includes(selectedRegion.toLowerCase()) ||
        (g.area_label && g.area_label.toLowerCase().includes(selectedRegion.toLowerCase()))
    );
  }, [grounds, selectedRegion]);

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Sports Grounds & Venues</Text>
            <Text style={{ fontSize: 11, color: colors.textSecondary }}>Find certified pitches across Nepal</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open challenge map" onPress={() => router.navigate('/mapviewscreen')}>
            <Ionicons name="map" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>
      }
    >
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {/* Interactive Map Shortcut */}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open challenge map" style={styles.mapBanner} onPress={() => router.navigate('/mapviewscreen')}>
          <View>
            <Text style={styles.mapTitle}>Open Challenge Map</Text>
            <Text style={styles.mapSubtitle}>Find nearby open challenges and match locations</Text>
          </View>
          <Ionicons name="navigate-circle" size={32} color={colors.primary} />
        </TouchableOpacity>

        {/* Region Filter Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.regionBar}>
          {REGIONS.map((region) => (
            <TouchableOpacity
              key={region}
              accessibilityRole="button"
              accessibilityLabel={`Filter venues by ${region}`}
              accessibilityState={{ selected: selectedRegion === region }}
              style={[
                styles.regionChip,
                selectedRegion === region && styles.regionChipActive,
                { marginRight: 8 },
              ]}
              onPress={() => setSelectedRegion(region)}
            >
              <Text
                style={[
                  styles.regionText,
                  selectedRegion === region && styles.regionTextActive,
                ]}
              >
                {region}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Grounds List */}
        {loading ? (
          <ListSkeleton rows={4} />
        ) : loadError ? (
          <ErrorState
            title="Couldn't load venues"
            message={loadError}
            onRetry={() => {
              setLoadError(null);
              setLoading(true);
              void loadGrounds();
            }}
          />
        ) : filteredGrounds.length > 0 ? (
          filteredGrounds.map((g) => (
            <TouchableOpacity
              key={g.id}
              accessibilityRole="button"
              accessibilityLabel={`Book ${g.name}, ${g.area_label || 'Sports Ground'}${g.verified ? ', verified' : ''}`}
              style={styles.groundCard}
              onPress={() => router.navigate({ pathname: '/bookgroundscreen', params: { id: g.id } })}
            >
              <View style={styles.iconCircle}>
                <Ionicons name="location" size={20} color={colors.primary} />
              </View>
              <View style={styles.info}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.name}>{g.name}</Text>
                  {g.verified && <Pill label="Verified" variant="success" />}
                </View>
                <Text style={styles.area}>{g.area_label || 'Sports Ground'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState
            emoji="📍"
            title="No grounds found"
            subtitle={`No venues found in ${selectedRegion}. Try selecting "All" or browse the map.`}
          />
        )}
      </ScrollView>
    </Screen>
  );
}
