import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { radii } from '@/theme/colors';
import { Button, EmptyState, ErrorState, Pill, Screen, useToast } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { queryWithCache } from '@/lib/query-cache';
import { calculateDistance, formatDistance } from '@/lib/nearby';
import {
  formatGroundPriceShort,
  normalizeGroundPricing,
  selectGroundsWithPricing,
} from '@/lib/ground-pricing';
import {
  isValidCoordinates,
  openGroundDirections,
  shareGroundLocation,
  useLiveUserLocation,
} from '@/lib/ground-location';

type Venue = {
  id: string;
  name: string;
  area_label?: string | null;
  lat?: number | null;
  lng?: number | null;
  verified?: boolean;
  is_paid?: boolean | null;
  ownership_type?: string | null;
  hourly_rate_npr?: number | null;
};

type VenueFilter = 'all' | 'free' | 'paid' | 'verified' | 'nearby';

export default function FindVenueScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const go = useAppNavigation();
  const router = useRouter();
  const toast = useToast();
  const adminState = usePlatformAdmin();
  const { location: userLocation, refreshOnce, status: locStatus } = useLiveUserLocation(true);

  const [venues, setVenues] = useState<Venue[]>([]);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filter, setFilter] = useState<VenueFilter>('all');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const loading = loadedQuery !== debouncedQuery && venues.length === 0;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const fetchVenues = useCallback(async (search: string, bypassCache = false) => {
    const cacheKey = `venues:search:v3:${search.toLowerCase()}`;
    return queryWithCache(
      cacheKey,
      async () =>
        selectGroundsWithPricing<Venue>({
          search: search || undefined,
          limit: 50,
          orderByVerifiedAsc: false,
        }),
      { ttlMs: bypassCache ? 0 : 45_000, offlineFallback: true },
    );
  }, []);

  useEffect(() => {
    let active = true;
    void fetchVenues(debouncedQuery, reloadNonce > 0)
      .then((data) => {
        if (active) {
          setLoadError(null);
          setVenues(data);
        }
      })
      .catch((error) => {
        if (active) setLoadError(friendlyError(error));
      })
      .finally(() => {
        if (active) {
          setLoadedQuery(debouncedQuery);
          setRefreshing(false);
        }
      });
    return () => {
      active = false;
    };
  }, [debouncedQuery, reloadNonce, fetchVenues]);

  const handleSelectFilter = async (next: VenueFilter) => {
    setFilter(next);
    if (next === 'nearby' && !userLocation) {
      const loc = await refreshOnce();
      if (!loc) {
        toast.info(tx('Enable GPS location to sort grounds by distance.', 'ग्राउन्डहरू दूरी अनुसार क्रमबद्ध गर्न GPS स्थान सक्षम गर्नुहोस्।'));
      }
    }
  };

  const displayedVenues = useMemo(() => {
    const withDistance = venues.map((v) => {
      const hasCoords = isValidCoordinates(v.lat, v.lng);
      const distanceKm =
        userLocation && hasCoords
          ? calculateDistance(
              userLocation.latitude,
              userLocation.longitude,
              v.lat as number,
              v.lng as number,
            )
          : null;
      return { ...v, hasCoords, distanceKm };
    });

    if (filter === 'verified') {
      return withDistance.filter((v) => Boolean(v.verified));
    }
    if (filter === 'free') {
      return withDistance.filter((v) => !normalizeGroundPricing(v).isPaid);
    }
    if (filter === 'paid') {
      return withDistance.filter((v) => normalizeGroundPricing(v).isPaid);
    }
    if (filter === 'nearby') {
      return [...withDistance].sort((a, b) => {
        if (a.distanceKm == null && b.distanceKm == null) return 0;
        if (a.distanceKm == null) return 1;
        if (b.distanceKm == null) return -1;
        return a.distanceKm - b.distanceKm;
      });
    }
    return withDistance;
  }, [venues, filter, userLocation]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
        headerTop: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
        titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        title: { fontSize: 18, fontWeight: 'bold' },
        headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        searchBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface2,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.sm,
          paddingHorizontal: 10,
          paddingVertical: 7,
        },
        input: { flex: 1, fontSize: 13 },
        filterRow: { flexDirection: 'row', gap: 8 },
        filterChip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: radii.pill,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        filterChipActive: {
          backgroundColor: colors.primary,
          borderColor: colors.primary,
        },
        filterText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
        filterTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
        container: { flex: 1, paddingHorizontal: 16 },
        venueCard: {
          padding: 12,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          marginBottom: 10,
          gap: 10,
        },
        venueTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        venueTopInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
        info: { flex: 1, gap: 2 },
        nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
        name: { fontSize: 14, fontWeight: 'bold' },
        district: { fontSize: 12 },
        distanceText: { fontSize: 11, fontWeight: '700', color: colors.primary },
        quickActions: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        },
        quickBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 9,
          paddingVertical: 5,
          borderRadius: radii.sm,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
        },
        quickBtnText: { fontSize: 11, fontWeight: '600', color: colors.text },
      }),
    [colors],
  );

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.titleRow}>
              {router.canGoBack() ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि')} onPress={() => router.back()}>
                  <Ionicons name="chevron-back" size={24} color={colors.accent} />
                </TouchableOpacity>
              ) : null}
              <Text style={[styles.title, { color: colors.text }]}>{tx('Find Venues', 'भেন्यु खोज्नुहोस्')}</Text>
            </View>
            <View style={styles.headerIcons}>
              {adminState === 'yes' ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={tx('Manage grounds', 'ग्राउन्ड व्यवस्थापन')}
                  onPress={() => go.navigate('ManageGrounds')}
                >
                  <Ionicons name="checkmark-circle-outline" size={22} color={colors.accent} />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Browse grounds by region', 'क्षेत्र अनुसार ग्राउन्ड हेर्नुहोस्')}
                onPress={() => go.navigate('GroundLocations')}
              >
                <Ionicons name="location-outline" size={20} color={colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Open live map', 'लाइभ नक्सा खोल्नुहोस्')}
                onPress={() => router.push({ pathname: '/mapviewscreen', params: { mode: 'grounds' } })}
              >
                <Ionicons name="map-outline" size={20} color={colors.accent} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              placeholder={tx('Search venues by name or area...', 'नाम वा क्षेत्र अनुसार भेन्यु खोज्नुहोस्...')}
              value={query}
              onChangeText={setQuery}
              style={[styles.input, { color: colors.text }]}
              placeholderTextColor={colors.textMuted}
            />
            {query ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Clear search', 'खोजी खाली गर्नुहोस्')} onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.filterRow}>
              {(
                [
                  { key: 'all', label: tx('All', 'सबै') },
                  { key: 'free', label: tx('Free (Public)', 'निःशुल्क (सार्वजनिक)') },
                  { key: 'paid', label: tx('Paid', 'पैसा लाग्ने') },
                  { key: 'verified', label: tx('Verified', 'प्रमाणित') },
                  { key: 'nearby', label: locStatus === 'requesting' ? tx('Locating...', 'खोजी हुँदै...') : tx('Near Me', 'नजिकै') },
                ] as const
              ).map((item) => (
                <TouchableOpacity
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: filter === item.key }}
                  style={[styles.filterChip, filter === item.key && styles.filterChipActive]}
                  onPress={() => void handleSelectFilter(item.key)}
                >
                  {item.key === 'nearby' ? (
                    <Ionicons
                      name="navigate"
                      size={12}
                      color={filter === item.key ? colors.onPrimary : colors.primary}
                    />
                  ) : null}
                  <Text style={[styles.filterText, filter === item.key && styles.filterTextActive]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </View>
      }
    >
      {loading ? (
        <View style={styles.container}>
          <ListSkeleton rows={4} />
        </View>
      ) : loadError ? (
        <View style={[styles.container, { justifyContent: 'center' }]}>
          <ErrorState
            title={tx('Could not load venues', 'भेन्यु लोड गर्न सकिएन')}
            message={loadError}
            onRetry={() => {
              setLoadError(null);
              setReloadNonce((n) => n + 1);
            }}
          />
        </View>
      ) : (
        <FlatList
          data={displayedVenues}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                setReloadNonce((n) => n + 1);
              }}
              tintColor={colors.accent}
            />
          }
          {...listPerfProps}
          ListEmptyComponent={
            <EmptyState
              emoji="🏟️"
              title={tx('No venues found', 'कुनै भेन्यु भेटिएन')}
              subtitle={tx('Try a different search or filter.', 'अर्को खोजी वा फिल्टर प्रयास गर्नुहोस्।')}
            />
          }
          renderItem={({ item: venue }) => (
            <View style={styles.venueCard}>
              <View style={styles.venueTop}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`${tx('Venue', 'भेन्यु')} ${venue.name}, ${venue.area_label || 'Nepal'}`}
                  style={styles.venueTopInfo}
                  onPress={() => go.navigate('BookGround', { id: venue.id })}
                >
                  <Ionicons name="location" size={24} color={colors.primary} />
                  <View style={styles.info}>
                    <View style={styles.nameRow}>
                      <Text style={[styles.name, { color: colors.text }]}>{venue.name}</Text>
                      {venue.verified ? <Pill label={tx('Verified', 'प्रमाणित')} variant="success" /> : null}
                      <Pill
                        label={formatGroundPriceShort(venue)}
                        variant={normalizeGroundPricing(venue).isPaid ? 'warn' : 'success'}
                      />
                    </View>
                    <Text style={[styles.district, { color: colors.textSecondary }]}>
                      {venue.area_label || 'Nepal'}
                    </Text>
                    {venue.distanceKm != null ? (
                      <Text style={styles.distanceText}>{formatDistance(venue.distanceKm)}</Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
                <Button
                  label={tx('Book', 'बुक')}
                  variant="primary"
                  size="sm"
                  onPress={() => go.navigate('BookGround', { id: venue.id })}
                />
              </View>

              {venue.hasCoords ? (
                <View style={styles.quickActions}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`${tx('Track', 'नक्सा हेर्नुहोस्')} ${venue.name} ${tx('on map', 'नक्सामा')}`}
                    style={styles.quickBtn}
                    onPress={() =>
                      router.push({
                        pathname: '/mapviewscreen',
                        params: { groundId: venue.id, mode: 'grounds', track: '1' },
                      })
                    }
                  >
                    <Ionicons name="navigate-outline" size={13} color={colors.primary} />
                    <Text style={[styles.quickBtnText, { color: colors.primary }]}>{tx('Track', 'ट्र्याक')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`${tx('Directions to', 'बाटो हेर्नुहोस्')} ${venue.name}`}
                    style={styles.quickBtn}
                    onPress={() =>
                      void openGroundDirections(
                        {
                          name: venue.name,
                          area_label: venue.area_label,
                          lat: venue.lat as number,
                          lng: venue.lng as number,
                        },
                        userLocation,
                      )
                    }
                  >
                    <Ionicons name="map-outline" size={13} color={colors.text} />
                    <Text style={styles.quickBtnText}>{tx('Directions', 'बाटो')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`${tx('Share', 'साझा गर्नुहोस्')} ${venue.name} ${tx('location', 'स्थान')}`}
                    style={styles.quickBtn}
                    onPress={() =>
                      void shareGroundLocation(
                        {
                          id: venue.id,
                          name: venue.name,
                          area_label: venue.area_label,
                          lat: venue.lat as number,
                          lng: venue.lng as number,
                        },
                        userLocation,
                      ).then((res) => {
                        if (res.copied) toast.success(tx('Location link copied!', 'स्थान लिङ्क प्रतिलिपि गरियो!'));
                        else if (res.shared) toast.success(tx('Location shared!', 'स्थान साझा गरियो!'));
                      })
                    }
                  >
                    <Ionicons name="share-social-outline" size={13} color={colors.text} />
                    <Text style={styles.quickBtnText}>{tx('Share', 'साझा')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`${tx('Check availability at', 'उपलब्धता हेर्नुहोस्')} ${venue.name}`}
                    style={styles.quickBtn}
                    onPress={() =>
                      router.push({
                        pathname: '/groundavailabilitiescreen',
                        params: { id: venue.id },
                      })
                    }
                  >
                    <Ionicons name="time-outline" size={13} color={colors.text} />
                    <Text style={styles.quickBtnText}>{tx('Slots', 'समय')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          )}
        />
      )}
    </Screen>
  );
}
