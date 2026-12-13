import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLiveMapChallenges } from '@/hooks/use-live-map-challenges';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { screenColumn } from '@/lib/responsive';
import LiveMap from '../components/live-map';
import type { MapGround, MapPinType } from '@/components/live-map-types';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { Skeleton, SkeletonBlock } from '@/components/shimmer';
import { Pill, useToast } from '@/components/ui';
import {
  formatGroundPriceShort,
  normalizeGroundPricing,
  selectGroundsWithPricing,
} from '@/lib/ground-pricing';
import {
  formatCoordinates,
  getGroundTrackingSummary,
  openGroundDirections,
  shareGroundLocation,
  useLiveUserLocation,
} from '@/lib/ground-location';

type MapGroundWithPrice = MapGround & {
  isPaid: boolean;
  priceLabel: string;
};

type MapFilterMode = 'all' | 'grounds' | 'challenges';

export default function MapViewScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{
    groundId?: string;
    mode?: string;
    track?: string;
  }>();

  const initialMode: MapFilterMode =
    params.mode === 'grounds' || params.mode === 'challenges' ? params.mode : 'all';

  const [mode, setMode] = useState<MapFilterMode>(initialMode);
  const [searchQuery, setSearchQuery] = useState('');
  const [grounds, setGrounds] = useState<MapGroundWithPrice[]>([]);
  const [groundsLoading, setGroundsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(
    typeof params.groundId === 'string' && params.groundId.trim() ? params.groundId.trim() : null,
  );
  const [selectedType, setSelectedType] = useState<MapPinType>(
    params.groundId ? 'ground' : 'ground',
  );
  const [focusTarget, setFocusTarget] = useState<{ latitude: number; longitude: number } | null>(null);

  const { challenges: liveChallenges, isLive, isLoading: challengesLoading } = useLiveMapChallenges();
  const {
    location: userLocation,
    status: trackingStatus,
    error: trackingError,
    isWatching,
    startTracking,
    stopTracking,
  } = useLiveUserLocation(params.track === '1');

  useEffect(() => {
    if (params.track === '1' && !isWatching) {
      startTracking();
    }
  }, [params.track, isWatching, startTracking]);

  useEffect(() => {
    if (typeof params.groundId === 'string' && params.groundId.trim()) {
      setSelectedId(params.groundId.trim());
      setSelectedType('ground');
      if (mode === 'challenges') setMode('all');
    }
  }, [params.groundId, mode]);

  const loadGrounds = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setGroundsLoading(false);
      return;
    }
    try {
      const rows = await selectGroundsWithPricing<{
        id: string;
        name: string;
        area_label: string | null;
        lat: number;
        lng: number;
        verified: boolean;
        is_paid?: boolean | null;
        ownership_type?: string | null;
        hourly_rate_npr?: number | null;
      }>({ limit: 80, orderByVerifiedAsc: false });
      const mapped = rows
        .map((row) => ({
          id: row.id,
          name: row.name,
          areaLabel: row.area_label ?? null,
          verified: Boolean(row.verified),
          latitude: Number(row.lat),
          longitude: Number(row.lng),
          isPaid: normalizeGroundPricing(row).isPaid,
          priceLabel: formatGroundPriceShort(row),
        }))
        .filter((g) => Number.isFinite(g.latitude) && Number.isFinite(g.longitude));
      setGrounds(mapped);
    } catch {
      // Keep previously loaded grounds if transient fetch fails
    } finally {
      setGroundsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadGrounds();
    }, [loadGrounds]),
  );

  const filteredGrounds = useMemo(() => {
    if (mode === 'challenges') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return grounds;
    return grounds.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.areaLabel && g.areaLabel.toLowerCase().includes(q)),
    );
  }, [grounds, mode, searchQuery]);

  const filteredChallenges = useMemo(() => {
    if (mode === 'grounds') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return liveChallenges;
    return liveChallenges.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.ground.toLowerCase().includes(q) ||
        c.sport.toLowerCase().includes(q),
    );
  }, [liveChallenges, mode, searchQuery]);

  const selectedGround = useMemo(() => {
    if (selectedType !== 'ground') return null;
    return filteredGrounds.find((g) => g.id === selectedId) ?? null;
  }, [filteredGrounds, selectedId, selectedType]);

  const selectedChallenge = useMemo(() => {
    if (selectedType !== 'challenge') return null;
    return filteredChallenges.find((c) => c.id === selectedId) ?? null;
  }, [filteredChallenges, selectedId, selectedType]);

  // Ensure a valid selection exists when lists load
  const activeGround =
    selectedGround ??
    (selectedChallenge ? null : filteredGrounds[0] ?? null);
  const activeChallenge =
    selectedChallenge ??
    (activeGround ? null : filteredChallenges[0] ?? null);

  useEffect(() => {
    if (typeof params.groundId === 'string' && params.groundId.trim()) {
      const target = grounds.find((g) => g.id === params.groundId?.trim());
      if (target) {
        setFocusTarget({ latitude: target.latitude, longitude: target.longitude });
      }
    }
  }, [grounds, params.groundId]);

  const activePinType: MapPinType = activeGround ? 'ground' : 'challenge';
  const activePinId = activeGround?.id ?? activeChallenge?.id ?? null;

  const activeTrackingSummary = useMemo(() => {
    if (activeGround) {
      return getGroundTrackingSummary(
        {
          name: activeGround.name,
          area_label: activeGround.areaLabel,
          lat: activeGround.latitude,
          lng: activeGround.longitude,
        },
        userLocation,
      );
    }
    if (activeChallenge) {
      return getGroundTrackingSummary(
        {
          name: activeChallenge.ground,
          lat: activeChallenge.latitude,
          lng: activeChallenge.longitude,
        },
        userLocation,
      );
    }
    return null;
  }, [activeGround, activeChallenge, userLocation]);

  const handleSelectPin = useCallback(
    (id: string, type: MapPinType) => {
      setSelectedId(id);
      setSelectedType(type);
      if (type === 'ground') {
        const found = grounds.find((g) => g.id === id);
        if (found) setFocusTarget({ latitude: found.latitude, longitude: found.longitude });
      } else {
        const found = liveChallenges.find((c) => c.id === id);
        if (found) setFocusTarget({ latitude: found.latitude, longitude: found.longitude });
      }
    },
    [grounds, liveChallenges],
  );

  const handleToggleTracking = () => {
    if (isWatching) {
      stopTracking();
      toast.info('Live GPS tracking paused.');
    } else {
      startTracking();
    }
  };

  const handleShareSelected = async () => {
    const target = activeGround
      ? {
          id: activeGround.id,
          name: activeGround.name,
          area_label: activeGround.areaLabel,
          lat: activeGround.latitude,
          lng: activeGround.longitude,
        }
      : activeChallenge
        ? {
            id: activeChallenge.id,
            name: activeChallenge.ground,
            area_label: `${activeChallenge.name} (${activeChallenge.sport})`,
            lat: activeChallenge.latitude,
            lng: activeChallenge.longitude,
          }
        : null;
    if (!target) return;
    const res = await shareGroundLocation(target, userLocation);
    if (res.copied) {
      toast.success('Ground location & map link copied to clipboard!');
    } else if (res.shared) {
      toast.success('Ground location shared!');
    }
  };

  const handleDirectionsSelected = async () => {
    const target = activeGround
      ? {
          name: activeGround.name,
          area_label: activeGround.areaLabel,
          lat: activeGround.latitude,
          lng: activeGround.longitude,
        }
      : activeChallenge
        ? {
            name: activeChallenge.ground,
            lat: activeChallenge.latitude,
            lng: activeChallenge.longitude,
          }
        : null;
    if (!target) return;
    const opened = await openGroundDirections(target, userLocation);
    if (!opened) {
      toast.error('Could not open maps application on this device.');
    }
  };

  const isLoading = challengesLoading && groundsLoading;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 12,
          paddingVertical: 8,
          zIndex: 2,
        },
        backBtn: { width: 36, height: 40, justifyContent: 'center', alignItems: 'center' },
        searchBox: {
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: colors.surface,
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: colors.border,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 12, paddingVertical: 2 },
        listToggle: {
          backgroundColor: colors.accent,
          paddingHorizontal: 12,
          paddingVertical: 9,
          borderRadius: 18,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
        },
        listText: { color: colors.background, fontWeight: 'bold', fontSize: 12 },
        filterBar: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 12,
          paddingBottom: 8,
          gap: 8,
        },
        modeRow: { flexDirection: 'row', gap: 6 },
        modeChip: {
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 14,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        modeChipActive: {
          backgroundColor: colors.primary,
          borderColor: colors.primary,
        },
        modeText: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
        modeTextActive: { color: colors.background, fontWeight: '700' },
        trackBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 14,
          backgroundColor: isWatching ? colors.primaryLight : colors.surface,
          borderWidth: 1,
          borderColor: isWatching ? colors.primary : colors.border,
        },
        trackText: {
          fontSize: 11,
          fontWeight: '700',
          color: isWatching ? colors.primary : colors.textSecondary,
        },
        mapArea: { flex: 1, minHeight: 200, position: 'relative', overflow: 'hidden' },
        statusPill: {
          position: 'absolute',
          top: 12,
          left: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 7,
          paddingHorizontal: 11,
          paddingVertical: 8,
          borderRadius: 18,
          backgroundColor: 'rgba(2, 24, 14, 0.92)',
        },
        statusLive: { borderWidth: 1, borderColor: colors.accent },
        statusDemo: { borderWidth: 1, borderColor: colors.borderMuted },
        statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.textFaint },
        statusDotLive: { backgroundColor: colors.accent },
        statusText: { color: colors.text, fontSize: 11, fontWeight: '600' },
        centerMeBtn: {
          position: 'absolute',
          top: 12,
          right: 12,
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: 'rgba(2, 24, 14, 0.92)',
          borderWidth: 1,
          borderColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        },
        trackingBanner: {
          position: 'absolute',
          top: 56,
          left: 12,
          right: 12,
          backgroundColor: 'rgba(127, 29, 29, 0.92)',
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 10,
        },
        trackingBannerText: { color: '#FEE2E2', fontSize: 11, fontWeight: '600' },
        emptyPill: {
          position: 'absolute',
          alignSelf: 'center',
          top: '45%',
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 12,
          backgroundColor: 'rgba(2, 24, 14, 0.92)',
        },
        emptyText: { color: colors.text, fontSize: 12 },
        bottomCard: { backgroundColor: colors.surface, padding: 14, borderRadius: 14, gap: 8 },
        footer: {
          width: '100%',
          maxWidth: 584,
          alignSelf: 'center',
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 12,
        },
        cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        badge: {
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: colors.surfaceAlt,
          justifyContent: 'center',
          alignItems: 'center',
        },
        badgeText: commonStyles.avatarText,
        teamCopy: { flex: 1, minWidth: 0 },
        teamTitle: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
        teamSub: { color: colors.textSoft, fontSize: 11, marginTop: 2 },
        distPill: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 10,
          backgroundColor: colors.primaryLight,
        },
        distText: { color: colors.primary, fontSize: 11, fontWeight: '700' },
        coordsText: { color: colors.textMuted, fontSize: 11 },
        actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
        primaryBtn: {
          flex: 1,
          backgroundColor: colors.accent,
          paddingVertical: 11,
          borderRadius: 9,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 6,
        },
        primaryBtnText: { color: colors.background, fontWeight: 'bold', fontSize: 13 },
        iconActionBtn: {
          paddingHorizontal: 12,
          paddingVertical: 11,
          borderRadius: 9,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
        },
        iconActionText: { color: colors.text, fontSize: 12, fontWeight: '600' },
      }),
    [colors, isWatching],
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={14} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search grounds or challenges..."
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={15} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          style={styles.listToggle}
          accessibilityRole="button"
          accessibilityLabel="Browse grounds list"
          onPress={() => navigation.navigate('FindVenue')}
        >
          <Ionicons name="list" size={16} color={colors.background} />
          <Text style={styles.listText}>Venues</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.filterBar, screenColumn]}>
        <View style={styles.modeRow}>
          {(['all', 'grounds', 'challenges'] as const).map((item) => (
            <TouchableOpacity
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === item }}
              style={[styles.modeChip, mode === item && styles.modeChipActive]}
              onPress={() => setMode(item)}
            >
              <Text style={[styles.modeText, mode === item && styles.modeTextActive]}>
                {item === 'all'
                  ? `All (${filteredGrounds.length + filteredChallenges.length})`
                  : item === 'grounds'
                    ? `Grounds (${filteredGrounds.length})`
                    : `Challenges (${filteredChallenges.length})`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isWatching ? 'Stop live location tracking' : 'Track my live location'}
          style={styles.trackBtn}
          onPress={handleToggleTracking}
        >
          <Ionicons
            name={isWatching ? 'radio' : 'navigate-outline'}
            size={14}
            color={isWatching ? colors.primary : colors.textSecondary}
          />
          <Text style={styles.trackText}>
            {trackingStatus === 'requesting'
              ? 'Locating...'
              : isWatching
                ? 'Tracking ON'
                : 'Track Live'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.mapArea}>
        <LiveMap
          challenges={filteredChallenges}
          grounds={filteredGrounds}
          selectedId={activePinId}
          selectedType={activePinType}
          onSelect={handleSelectPin}
          userLocation={userLocation}
          focusTarget={focusTarget}
        />

        <View style={[styles.statusPill, isLive || grounds.length > 0 ? styles.statusLive : styles.statusDemo]}>
          {isLoading ? (
            <Skeleton>
              <SkeletonBlock width={10} height={10} radius={5} />
            </Skeleton>
          ) : (
            <View style={[styles.statusDot, (isLive || grounds.length > 0) && styles.statusDotLive]} />
          )}
          <Text style={styles.statusText}>
            {isLoading
              ? 'Updating map'
              : isWatching && userLocation
                ? 'Live GPS active'
                : `${filteredGrounds.length} grounds · ${filteredChallenges.length} challenges`}
          </Text>
        </View>

        {userLocation ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Center map on my live location"
            style={styles.centerMeBtn}
            onPress={() =>
              setFocusTarget({
                latitude: userLocation.latitude,
                longitude: userLocation.longitude,
              })
            }
          >
            <Ionicons name="locate" size={18} color={colors.primary} />
          </TouchableOpacity>
        ) : null}

        {trackingError ? (
          <View style={styles.trackingBanner}>
            <Text style={styles.trackingBannerText}>{trackingError}</Text>
          </View>
        ) : null}

        {!isLoading && filteredGrounds.length === 0 && filteredChallenges.length === 0 ? (
          <View style={styles.emptyPill}>
            <Text style={styles.emptyText}>No matching grounds or open challenges found.</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        {activeGround ? (
          <View style={styles.bottomCard}>
            <View style={styles.cardHeader}>
              <View style={styles.badge}>
                <Ionicons
                  name={activeGround.verified ? 'shield-checkmark' : 'location'}
                  size={18}
                  color={colors.primary}
                />
              </View>
              <View style={styles.teamCopy}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={styles.teamTitle} numberOfLines={1}>
                    {activeGround.name}
                  </Text>
                  {activeGround.verified ? <Pill label="Verified" variant="success" /> : null}
                  <Pill
                    label={activeGround.priceLabel}
                    variant={activeGround.isPaid ? 'warn' : 'success'}
                  />
                </View>
                <Text style={styles.teamSub} numberOfLines={1}>
                  {activeGround.areaLabel || 'Nepal'} · {formatCoordinates(activeGround.latitude, activeGround.longitude, 4)}
                </Text>
              </View>
              {activeTrackingSummary ? (
                <View style={styles.distPill}>
                  <Ionicons name="navigate" size={11} color={colors.primary} />
                  <Text style={styles.distText}>
                    {activeTrackingSummary.distanceLabel} · {activeTrackingSummary.cardinal}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() =>
                  router.push({ pathname: '/bookgroundscreen', params: { id: activeGround.id } })
                }
              >
                <Ionicons name="calendar-outline" size={15} color={colors.background} />
                <Text style={styles.primaryBtnText}>Book Ground</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Get directions to ground"
                style={styles.iconActionBtn}
                onPress={() => void handleDirectionsSelected()}
              >
                <Ionicons name="navigate-outline" size={15} color={colors.text} />
                <Text style={styles.iconActionText}>Route</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Share ground location"
                style={styles.iconActionBtn}
                onPress={() => void handleShareSelected()}
              >
                <Ionicons name="share-social-outline" size={15} color={colors.text} />
                <Text style={styles.iconActionText}>Share</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : activeChallenge ? (
          <View style={styles.bottomCard}>
            <View style={styles.cardHeader}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{activeChallenge.initials}</Text>
              </View>
              <View style={styles.teamCopy}>
                <Text style={styles.teamTitle} numberOfLines={1}>
                  {activeChallenge.name}
                </Text>
                <Text style={styles.teamSub} numberOfLines={1}>
                  {activeChallenge.sport} · {activeChallenge.format}
                </Text>
              </View>
              {activeTrackingSummary ? (
                <View style={styles.distPill}>
                  <Ionicons name="navigate" size={11} color={colors.primary} />
                  <Text style={styles.distText}>
                    {activeTrackingSummary.distanceLabel} · {activeTrackingSummary.cardinal}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.coordsText} numberOfLines={2}>
              {activeChallenge.date} · {activeChallenge.ground}
            </Text>
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => navigation.navigate('ChallengeDetail', { id: activeChallenge.id })}
              >
                <Text style={styles.primaryBtnText}>View Challenge</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Get directions to challenge ground"
                style={styles.iconActionBtn}
                onPress={() => void handleDirectionsSelected()}
              >
                <Ionicons name="navigate-outline" size={15} color={colors.text} />
                <Text style={styles.iconActionText}>Route</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Share challenge location"
                style={styles.iconActionBtn}
                onPress={() => void handleShareSelected()}
              >
                <Ionicons name="share-social-outline" size={15} color={colors.text} />
                <Text style={styles.iconActionText}>Share</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : !isLoading ? (
          <View style={styles.bottomCard}>
            <Text style={styles.emptyText}>No open challenges or grounds with map locations yet.</Text>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
