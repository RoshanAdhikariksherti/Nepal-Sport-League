import React, { useCallback, useMemo, useState } from 'react';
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
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';
import { EmptyState, ErrorState, Pill, Screen, useToast } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { useLanguage } from '@/lib/i18n';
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
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);

  const regionLabel = (region: string) => {
    switch (region) {
      case 'All':
        return tx('All', 'सबै');
      case 'Free':
        return tx('Free', 'निःशुल्क');
      case 'Paid':
        return tx('Paid', 'सुल्क');
      case 'Near Me':
        return tx('Near Me', 'नजिकै');
      case 'Kathmandu':
        return tx('Kathmandu', 'काठमाडौं');
      case 'Lalitpur':
        return tx('Lalitpur', 'ललितपुर');
      case 'Bhaktapur':
        return tx('Bhaktapur', 'भक्तपुर');
      case 'Pokhara':
        return tx('Pokhara', 'पोखरा');
      case 'Chitwan':
        return tx('Chitwan', 'चितवन');
      case 'Biratnagar':
        return tx('Biratnagar', 'बिराटनगर');
      case 'Butwal':
        return tx('Butwal', 'बुटवल');
      default:
        return region;
    }
  };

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
        topBlock: { paddingHorizontal: 16, paddingTop: 16, flexShrink: 0 },
        listArea: { flex: 1, paddingHorizontal: 16 },
        listContent: { paddingBottom: 24 },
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
        regionTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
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
        toast.info(tx('Enable GPS location to sort grounds by proximity.', 'नजिकअनुसार मैदान क्रमबद्ध गर्न GPS स्थान सक्षम गर्नुहोस्।'));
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
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि')} onPress={() => router.back()}>
                <Ionicons name="chevron-back" size={24} color={colors.accent} />
              </TouchableOpacity>
            ) : null}
            <View>
              <Text style={[styles.title, { color: colors.text }]}>{tx('Sports Grounds & Venues', 'खेल मैदान र स्थलहरू')}</Text>
              <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                {tx('Track, share, and book pitches across Nepal', 'नेपालभरका मैदान ट्र्याक, सेयर र बुक गर्नुहोस्')}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Open live map', 'प्रत्यक्ष नक्सा खोल्नुहोस्')}
            onPress={() => router.push({ pathname: '/mapviewscreen', params: { mode: 'grounds', track: '1' } })}
          >
            <Ionicons name="map" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>
      }
      scroll={false}
    >
      <View style={styles.topBlock}>
        {/* Interactive Map Shortcut */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tx('Open live ground map', 'प्रत्यक्ष मैदान नक्सा खोल्नुहोस्')}
          style={styles.mapBanner}
          onPress={() => router.push({ pathname: '/mapviewscreen', params: { mode: 'grounds', track: '1' } })}
        >
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.mapTitle}>{tx('Live Ground & Challenge Map', 'प्रत्यक्ष मैदान र चुनौती नक्सा')}</Text>
            <Text style={styles.mapSubtitle}>
              {tx('Track your GPS distance to grounds and share exact locations', 'मैदानसम्मको GPS दूरी ट्र्याक गर्नुहोस् र सटीक स्थान सेयर गर्नुहोस्')}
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
            placeholder={tx('Filter grounds by name or area...', 'नाम वा क्षेत्रअनुसार मैदान फिल्टर गर्नुहोस्...')}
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
              accessibilityLabel={tx(`Filter venues by ${regionLabel(region)}`, `${regionLabel(region)}अनुसार स्थल फिल्टर गर्नुहोस्`)}
              accessibilityState={{ selected: selectedRegion === region }}
              style={[styles.regionChip, selectedRegion === region && styles.regionChipActive]}
              onPress={() => void handleSelectRegion(region)}
            >
              <Text
                style={[styles.regionText, selectedRegion === region && styles.regionTextActive]}
              >
                {regionLabel(region)}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Grounds List */}
      {loading ? (
        <View style={styles.listArea}>
          <ListSkeleton rows={4} />
        </View>
      ) : loadError ? (
        <View style={styles.listArea}>
          <ErrorState
            title={tx("Couldn't load venues", 'स्थलहरू लोड गर्न सकिएन')}
            message={loadError}
            onRetry={() => {
              setLoadError(null);
              setLoading(true);
              void loadGrounds();
            }}
          />
        </View>
      ) : (
        <FlatList
          style={styles.listArea}
          data={filteredGrounds}
          keyExtractor={(item) => item.ground.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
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
          {...listPerfProps}
          ListEmptyComponent={
            <EmptyState
              emoji="📍"
              title={tx('No grounds found', 'कुनै मैदान भेटिएन')}
              subtitle={tx(`No venues found in ${regionLabel(selectedRegion)}. Try selecting "All" or browse the map.`, `${regionLabel(selectedRegion)} मा कुनै स्थल भेटिएन। "सबै" छान्नुहोस् वा नक्सा हेर्नुहोस्।`)}
            />
          }
          renderItem={({ item: { ground: g, tracking } }) => {
            const hasCoords = isValidCoordinates(g.lat, g.lng);
            return (
              <View style={styles.groundCard}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={tx(`Book ${g.name}, ${g.area_label || 'Sports Ground'}${g.verified ? ', verified' : ''}`, `${g.name}, ${g.area_label || tx('Sports Ground', 'खेल मैदान')}${g.verified ? ', ' + tx('verified', 'प्रमाणित') : ''} बुक गर्नुहोस्`)}
                  style={styles.groundTop}
                  onPress={() => router.push({ pathname: '/bookgroundscreen', params: { id: g.id } })}
                >
                  <View style={styles.iconCircle}>
                    <Ionicons name="location" size={20} color={colors.primary} />
                  </View>
                  <View style={styles.info}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={styles.name}>{g.name}</Text>
                      {g.verified ? <Pill label={tx('Verified', 'प्रमाणित')} variant="success" /> : null}
                      <Pill
                        label={formatGroundPriceShort(g)}
                        variant={normalizeGroundPricing(g).isPaid ? 'warn' : 'success'}
                      />
                    </View>
                    <Text style={styles.area}>{g.area_label || tx('Sports Ground', 'खेल मैदान')}</Text>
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
                      accessibilityLabel={tx(`Track ${g.name} live`, `${g.name} प्रत्यक्ष ट्र्याक गर्नुहोस्`)}
                      style={[styles.actionBtn, styles.actionBtnPrimary]}
                      onPress={() =>
                        router.push({
                          pathname: '/mapviewscreen',
                          params: { groundId: g.id, mode: 'grounds', track: '1' },
                        })
                      }
                    >
                      <Ionicons name="navigate-outline" size={13} color={colors.primary} />
                      <Text style={[styles.actionText, styles.actionTextPrimary]}>{tx('Track Live', 'प्रत्यक्ष ट्र्याक')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={tx(`Directions to ${g.name}`, `${g.name} सम्म मार्गनिर्देशन`)}
                      style={styles.actionBtn}
                      onPress={() => void openGroundDirections(g, userLocation)}
                    >
                      <Ionicons name="map-outline" size={13} color={colors.text} />
                      <Text style={styles.actionText}>{tx('Directions', 'मार्गनिर्देशन')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={tx(`Share ${g.name} location`, `${g.name} को स्थान सेयर गर्नुहोस्`)}
                      style={styles.actionBtn}
                      onPress={() =>
                        void shareGroundLocation(g, userLocation).then((res) => {
                          if (res.copied) toast.success(tx('Location link copied!', 'स्थान लिंक प्रतिलिपि भयो!'));
                          else if (res.shared) toast.success(tx('Location shared!', 'स्थान सेयर भयो!'));
                        })
                      }
                    >
                      <Ionicons name="share-social-outline" size={13} color={colors.text} />
                      <Text style={styles.actionText}>{tx('Share', 'सेयर')}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            );
          }}
        />
      )}
    </Screen>
  );
}
