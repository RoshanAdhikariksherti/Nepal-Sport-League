import React, { useCallback, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';
import { EmptyState, ErrorState, Pill, Screen, useToast } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import {
  formatGroundPriceShort,
  normalizeGroundPricing,
  selectGroundsWithPricing,
} from '@/lib/ground-pricing';
import {
  formatCoordinates,
  getGroundTrackingSummary,
  isValidCoordinates,
  openGroundDirections,
  shareGroundLocation,
  useLiveUserLocation,
} from '@/lib/ground-location';

type Ground = {
  id: string;
  name: string;
  area_label: string | null;
  lat: number;
  lng: number;
  verified: boolean;
  is_paid?: boolean | null;
  ownership_type?: string | null;
  hourly_rate_npr?: number | null;
};

const REGIONS = [
  'All',
  'Free',
  'Paid',
  'Near Me',
  'Kathmandu',
  'Lalitpur',
  'Bhaktapur',
  'Pokhara',
  'Chitwan',
  'Biratnagar',
  'Butwal',
];

export default function GroundLocationsScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const toast = useToast();
  const { location: userLocation, refreshOnce } = useLiveUserLocation(true);

  const [grounds, setGrounds] = useState<Ground[]>([]);
  const [selectedRegion, setSelectedRegion] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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
          gap: 10,
        },
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
        title: { fontSize: 18, fontWeight: 'bold' },
        container: { flex: 1, paddingHorizontal: 16 },
        searchBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.md,
          paddingHorizontal: 10,
          paddingVertical: 8,
          marginBottom: 12,
        },
        searchInput: { flex: 1, fontSize: 13, color: colors.text },
        regionBar: { flexDirection: 'row', marginBottom: 14, flexGrow: 0 },
        regionChip: {
          paddingHorizontal: 14,
          paddingVertical: 7,
          borderRadius: radii.sm,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          marginRight: 8,
        },
        regionChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
        regionText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
        regionTextActive: { color: colors.background, fontWeight: 'bold' },
        groundCard: {
          padding: 14,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          marginBottom: 10,
          borderWidth: 1,
          borderColor: colors.border,
          gap: 10,
        },
        groundTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        iconCircle: {
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: colors.surfaceNeutral,
          alignItems: 'center',
          justifyContent: 'center',
        },
        info: { flex: 1, gap: 2 },
        name: { fontSize: 14, fontWeight: 'bold', color: colors.text },
        area: { fontSize: 12, color: colors.textSecondary },
        coords: { fontSize: 11, color: colors.textMuted },
        distLabel: { fontSize: 11, fontWeight: '700', color: colors.primary },
        actionsRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        },
        actionBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: radii.sm,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
        },
        actionBtnPrimary: {
          backgroundColor: colors.primaryLight,
          borderColor: colors.primary,
        },
        actionText: { fontSize: 11, fontWeight: '600', color: colors.text },
        actionTextPrimary: { color: colors.primary },
        mapBanner: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 16,
          borderRadius: radii.md,
          backgroundColor: colors.primaryLight,
          borderWidth: 1,
          borderColor: colors.primary,
          marginBottom: 14,
        },
        mapTitle: { fontSize: 15, fontWeight: 'bold', color: colors.primary },
        mapSubtitle: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
      }),
    [colors],
  );

  const loadGrounds = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await selectGroundsWithPricing<Ground>({
        limit: 80,
        orderByVerifiedAsc: false,
      });
      setGrounds(data);
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadGrounds();
    }, [loadGrounds]),
  );

  const handleSelectRegion = async (region: string) => {
    setSelectedRegion(region);
    if (region === 'Near Me' && !userLocation) {
      const loc = await refreshOnce();
      if (!loc) {
        toast.info('Enable GPS location to sort grounds by proximity.');
      }
    }
  };

  const filteredGrounds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = grounds.map((g) => ({
      ground: g,
      tracking: isValidCoordinates(g.lat, g.lng)
        ? getGroundTrackingSummary(g, userLocation)
        : null,
    }));

    if (q) {
      list = list.filter(
        ({ ground }) =>
          ground.name.toLowerCase().includes(q) ||
          (ground.area_label && ground.area_label.toLowerCase().includes(q)),
      );
    }

    if (selectedRegion === 'Free') {
      return list.filter(({ ground }) => !normalizeGroundPricing(ground).isPaid);
    }
    if (selectedRegion === 'Paid') {
      return list.filter(({ ground }) => normalizeGroundPricing(ground).isPaid);
    }
    if (selectedRegion === 'Near Me') {
      return [...list].sort((a, b) => {
        if (!a.tracking && !b.tracking) return 0;
        if (!a.tracking) return 1;
        if (!b.tracking) return -1;
        return a.tracking.distanceKm - b.tracking.distanceKm;
      });
    }

    if (selectedRegion !== 'All') {
      list = list.filter(
        ({ ground }) =>
          ground.name.toLowerCase().includes(selectedRegion.toLowerCase()) ||
          (ground.area_label &&
            ground.area_label.toLowerCase().includes(selectedRegion.toLowerCase())),
      );
    }

    return list;
  }, [grounds, selectedRegion, searchQuery, userLocation]);

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            {router.canGoBack() ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
                <Ionicons name="chevron-back" size={24} color={colors.accent} />
              </TouchableOpacity>
            ) : null}
            <View>
              <Text style={[styles.title, { color: colors.text }]}>Sports Grounds & Venues</Text>
              <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                Track, share, and book pitches across Nepal
              </Text>
            </View>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open live map"
            onPress={() => router.push({ pathname: '/mapviewscreen', params: { mode: 'grounds', track: '1' } })}
          >
            <Ionicons name="map" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadGrounds();
            }}
            tintColor={colors.accent}
          />
        }
      >
        {/* Interactive Map Shortcut */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Open live ground map"
          style={styles.mapBanner}
          onPress={() => router.push({ pathname: '/mapviewscreen', params: { mode: 'grounds', track: '1' } })}
        >
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.mapTitle}>Live Ground & Challenge Map</Text>
            <Text style={styles.mapSubtitle}>
              Track your GPS distance to grounds and share exact locations
            </Text>
          </View>
          <Ionicons name="navigate-circle" size={32} color={colors.primary} />
        </TouchableOpacity>

        {/* Search */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Filter grounds by name or area..."
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Region Filter Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.regionBar}>
          {REGIONS.map((region) => (
            <TouchableOpacity
              key={region}
              accessibilityRole="button"
              accessibilityLabel={`Filter venues by ${region}`}
              accessibilityState={{ selected: selectedRegion === region }}
              style={[styles.regionChip, selectedRegion === region && styles.regionChipActive]}
              onPress={() => void handleSelectRegion(region)}
            >
              <Text
                style={[styles.regionText, selectedRegion === region && styles.regionTextActive]}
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
          filteredGrounds.map(({ ground: g, tracking }) => {
            const hasCoords = isValidCoordinates(g.lat, g.lng);
            return (
              <View key={g.id} style={styles.groundCard}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Book ${g.name}, ${g.area_label || 'Sports Ground'}${g.verified ? ', verified' : ''}`}
                  style={styles.groundTop}
                  onPress={() => router.push({ pathname: '/bookgroundscreen', params: { id: g.id } })}
                >
                  <View style={styles.iconCircle}>
                    <Ionicons name="location" size={20} color={colors.primary} />
                  </View>
                  <View style={styles.info}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={styles.name}>{g.name}</Text>
                      {g.verified ? <Pill label="Verified" variant="success" /> : null}
                      <Pill
                        label={formatGroundPriceShort(g)}
                        variant={normalizeGroundPricing(g).isPaid ? 'warn' : 'success'}
                      />
                    </View>
                    <Text style={styles.area}>{g.area_label || 'Sports Ground'}</Text>
                    {hasCoords ? (
                      <Text style={styles.coords}>
                        {formatCoordinates(g.lat, g.lng, 4)}
                        {tracking ? ` · ${tracking.distanceLabel} (${tracking.cardinal})` : ''}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </TouchableOpacity>

                {hasCoords ? (
                  <View style={styles.actionsRow}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Track ${g.name} live`}
                      style={[styles.actionBtn, styles.actionBtnPrimary]}
                      onPress={() =>
                        router.push({
                          pathname: '/mapviewscreen',
                          params: { groundId: g.id, mode: 'grounds', track: '1' },
                        })
                      }
                    >
                      <Ionicons name="navigate-outline" size={13} color={colors.primary} />
                      <Text style={[styles.actionText, styles.actionTextPrimary]}>Track Live</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Directions to ${g.name}`}
                      style={styles.actionBtn}
                      onPress={() => void openGroundDirections(g, userLocation)}
                    >
                      <Ionicons name="map-outline" size={13} color={colors.text} />
                      <Text style={styles.actionText}>Directions</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Share ${g.name} location`}
                      style={styles.actionBtn}
                      onPress={() =>
                        void shareGroundLocation(g, userLocation).then((res) => {
                          if (res.copied) toast.success('Location link copied!');
                          else if (res.shared) toast.success('Location shared!');
                        })
                      }
                    >
                      <Ionicons name="share-social-outline" size={13} color={colors.text} />
                      <Text style={styles.actionText}>Share</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            );
          })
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
