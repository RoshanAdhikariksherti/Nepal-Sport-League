import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLiveMapChallenges } from '@/hooks/use-live-map-challenges';
import { isSupabaseConfigured } from '@/lib/supabase';
import { screenColumn } from '@/lib/responsive';
import LiveMap from '../components/live-map';
import type { MapGround, MapPinType } from '@/components/live-map-types';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { Skeleton, SkeletonBlock } from '@/components/shimmer';
import { Pill, useToast } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { useLanguage } from '@/lib/i18n';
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
type GroundPriceFilter = 'all' | 'free' | 'paid';

export default function MapViewScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const router = useRouter();
  const toast = useToast();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const params = useLocalSearchParams<{
    groundId?: string;
    mode?: string;
    track?: string;
    lat?: string;
    lng?: string;
    groundName?: string;
    areaLabel?: string;
  }>();

  const paramGroundId =
    typeof params.groundId === 'string' && params.groundId.trim()
      ? params.groundId.trim()
      : null;

  const paramLat = typeof params.lat === 'string' ? Number(params.lat) : NaN;
  const paramLng = typeof params.lng === 'string' ? Number(params.lng) : NaN;
  const hasParamCoords =
    Number.isFinite(paramLat) &&
    Number.isFinite(paramLng) &&
    paramLat >= -90 &&
    paramLat <= 90 &&
    paramLng >= -180 &&
    paramLng <= 180;
  const paramGroundName =
    typeof params.groundName === 'string' && params.groundName.trim()
      ? params.groundName.trim()
      : null;
  const paramAreaLabel =
    typeof params.areaLabel === 'string' && params.areaLabel.trim()
      ? params.areaLabel.trim()
      : null;

  const initialMode: MapFilterMode =
    params.mode === 'grounds' || params.mode === 'challenges' ? params.mode : 'all';

  const [modeState, setModeState] = useState<{
    forParam: string | null;
    value: MapFilterMode;
  } | null>(null);
  const mode: MapFilterMode =
    modeState && modeState.forParam === paramGroundId
      ? modeState.value
      : paramGroundId && initialMode === 'challenges'
        ? 'all'
        : initialMode;

  const setMode = useCallback(
    (next: MapFilterMode) => {
      setModeState({ forParam: paramGroundId, value: next });
    },
    [paramGroundId],
  );

  const [priceFilter, setPriceFilter] = useState<GroundPriceFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [grounds, setGrounds] = useState<MapGroundWithPrice[]>([]);
  const [groundsLoading, setGroundsLoading] = useState(true);
  const [groundsError, setGroundsError] = useState<string | null>(null);
  const [selectionState, setSelectionState] = useState<{
    forParam: string | null;
    id: string;
    type: MapPinType;
  } | null>(null);
  const [focusState, setFocusState] = useState<{
    forParam: string | null;
    target: { latitude: number; longitude: number };
  } | null>(null);

  const selectedId =
    selectionState && selectionState.forParam === paramGroundId
      ? selectionState.id
      : paramGroundId;
  const selectedType: MapPinType =
    selectionState && selectionState.forParam === paramGroundId
      ? selectionState.type
      : 'ground';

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

  const loadGrounds = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setGroundsLoading(false);
      return;
    }
    setGroundsError(null);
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
    } catch (err) {
      setGroundsError(friendlyError(err));
    } finally {
      setGroundsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadGrounds();
    }, [loadGrounds]),
  );

  const baseFilteredGrounds = useMemo(() => {
    if (mode === 'challenges') return [];
    const q = searchQuery.trim().toLowerCase();
    return grounds.filter((g) => {
      if (priceFilter === 'free' && g.isPaid) return false;
      if (priceFilter === 'paid' && !g.isPaid) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        Boolean(g.areaLabel && g.areaLabel.toLowerCase().includes(q))
      );
    });
  }, [grounds, mode, priceFilter, searchQuery]);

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

  const customGroundPin = useMemo<MapGroundWithPrice | null>(() => {
    if (!hasParamCoords || paramGroundId) return null;
    return {
      id: 'custom-target',
      name: paramGroundName ?? tx('Target Ground', 'लक्ष्य मैदान'),
      areaLabel: paramAreaLabel,
      verified: false,
      latitude: paramLat,
      longitude: paramLng,
      isPaid: false,
      priceLabel: tx('Pinned', 'पिन गरिएको'),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasParamCoords, paramAreaLabel, paramGroundId, paramGroundName, paramLat, paramLng, language]);

  const filteredGrounds = useMemo(() => {
    if (!customGroundPin) return baseFilteredGrounds;
    const alreadyPresent = baseFilteredGrounds.some(
      (g) => Math.abs(g.latitude - customGroundPin.latitude) < 0.002 && Math.abs(g.longitude - customGroundPin.longitude) < 0.002,
    );
    return alreadyPresent ? baseFilteredGrounds : [customGroundPin, ...baseFilteredGrounds];
  }, [baseFilteredGrounds, customGroundPin]);

  const selectedGround = useMemo(() => {
    if (selectedType !== 'ground') return null;
    if (!selectedId && customGroundPin) return customGroundPin;
    return filteredGrounds.find((g) => g.id === selectedId) ?? null;
  }, [customGroundPin, filteredGrounds, selectedId, selectedType]);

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

  const focusTarget = useMemo(() => {
    if (focusState && focusState.forParam === paramGroundId) {
      return focusState.target;
    }
    if (paramGroundId) {
      const target = grounds.find((g) => g.id === paramGroundId);
      if (target) return { latitude: target.latitude, longitude: target.longitude };
    }
    if (hasParamCoords) {
      return { latitude: paramLat, longitude: paramLng };
    }
    return null;
  }, [focusState, grounds, hasParamCoords, paramGroundId, paramLat, paramLng]);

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
      setSelectionState({ forParam: paramGroundId, id, type });
      if (type === 'ground') {
        const found = grounds.find((g) => g.id === id);
        if (found) {
          setFocusState({
            forParam: paramGroundId,
            target: { latitude: found.latitude, longitude: found.longitude },
          });
        }
      } else {
        const found = liveChallenges.find((c) => c.id === id);
        if (found) {
          setFocusState({
            forParam: paramGroundId,
            target: { latitude: found.latitude, longitude: found.longitude },
          });
        }
      }
    },
    [grounds, liveChallenges, paramGroundId],
  );

  const handleToggleTracking = () => {
    if (isWatching) {
      stopTracking();
      toast.info(tx('Live GPS tracking paused.', 'प्रत्यक्ष GPS ट्र्याकिङ रोकियो।'));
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
      toast.success(tx('Ground location & map link copied to clipboard!', 'मैदानको स्थान र नक्सा लिंक क्लिपबोर्डमा प्रतिलिपि भयो!'));
    } else if (res.shared) {
      toast.success(tx('Ground location shared!', 'मैदानको स्थान सेयर भयो!'));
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
      toast.error(tx('Could not open maps application on this device.', 'यो यन्त्रमा नक्सा एप खोल्न सकिएन।'));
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
        listText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 12 },
        filterBar: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 12,
          paddingBottom: 6,
          gap: 8,
        },
        priceFilterBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 12,
          paddingBottom: 8,
        },
        modeRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', flex: 1 },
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
        modeTextActive: { color: colors.onPrimary, fontWeight: '700' },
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
          backgroundColor: 'rgba(4, 16, 31, 0.92)',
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
          backgroundColor: 'rgba(4, 16, 31, 0.92)',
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
          backgroundColor: colors.dangerSoft,
          borderColor: colors.dangerBorder,
          borderWidth: 1,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 10,
        },
        trackingBannerText: { color: colors.dangerText, fontSize: 11, fontWeight: '600' },
        emptyPill: {
          position: 'absolute',
          alignSelf: 'center',
          top: '45%',
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 12,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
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
        primaryBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 13 },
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
          accessibilityLabel={tx('Go back', 'पछाडि')}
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
            placeholder={tx('Search grounds or challenges...', 'मैदान वा चुनौती खोज्नुहोस्...')}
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
          accessibilityLabel={tx('Browse grounds list', 'मैदानको सूची हेर्नुहोस्')}
          onPress={() => navigation.navigate('FindVenue')}
        >
          <Ionicons name="list" size={16} color={colors.onPrimary} />
          <Text style={styles.listText}>{tx('Venues', 'स्थलहरू')}</Text>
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
                  ? tx(`All (${filteredGrounds.length + filteredChallenges.length})`, `सबै (${filteredGrounds.length + filteredChallenges.length})`)
                  : item === 'grounds'
                    ? tx(`Grounds (${filteredGrounds.length})`, `मैदान (${filteredGrounds.length})`)
                    : tx(`Challenges (${filteredChallenges.length})`, `चुनौती (${filteredChallenges.length})`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isWatching ? tx('Stop live location tracking', 'प्रत्यक्ष स्थान ट्र्याकिङ रोक्नुहोस्') : tx('Track my live location', 'मेरो प्रत्यक्ष स्थान ट्र्याक गर्नुहोस्')}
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
              ? tx('Locating...', 'खोजी हुँदैछ...')
              : isWatching
                ? tx('Tracking ON', 'ट्र्याकिङ चालू')
                : tx('Track Live', 'प्रत्यक्ष ट्र्याक')}
          </Text>
        </TouchableOpacity>
      </View>

      {mode !== 'challenges' ? (
        <View style={[styles.priceFilterBar, screenColumn]}>
          {(
            [
              { key: 'all', label: tx('All Grounds', 'सबै मैदान') },
              { key: 'free', label: tx('Free (Public)', 'निःशुल्क (सार्वजनिक)') },
              { key: 'paid', label: tx('Paid (Private)', 'सुल्क (निजी)') },
            ] as const
          ).map((pf) => (
            <TouchableOpacity
              key={pf.key}
              accessibilityRole="button"
              accessibilityState={{ selected: priceFilter === pf.key }}
              style={[styles.modeChip, priceFilter === pf.key && styles.modeChipActive]}
              onPress={() => setPriceFilter(pf.key)}
            >
              <Text style={[styles.modeText, priceFilter === pf.key && styles.modeTextActive]}>
                {pf.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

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
              ? tx('Updating map', 'नक्सा अद्यावधिक हुँदैछ')
              : isWatching && userLocation
                ? tx('Live GPS active', 'प्रत्यक्ष GPS सक्रिय')
                : tx(`${filteredGrounds.length} grounds · ${filteredChallenges.length} challenges`, `${filteredGrounds.length} मैदान · ${filteredChallenges.length} चुनौती`)}
          </Text>
        </View>

        {userLocation ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Center map on my live location', 'नक्सा मेरो प्रत्यक्ष स्थानमा केन्द्रित गर्नुहोस्')}
            style={styles.centerMeBtn}
            onPress={() =>
              setFocusState({
                forParam: paramGroundId,
                target: {
                  latitude: userLocation.latitude,
                  longitude: userLocation.longitude,
                },
              })
            }
          >
            <Ionicons name="locate" size={18} color={colors.primary} />
          </TouchableOpacity>
        ) : null}

        {trackingError || (groundsError && grounds.length === 0) ? (
          <View style={styles.trackingBanner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[styles.trackingBannerText, { flex: 1 }]}>
                {trackingError || groundsError}
              </Text>
              {groundsError && grounds.length === 0 ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    setGroundsLoading(true);
                    void loadGrounds();
                  }}
                >
                  <Text style={[styles.trackingBannerText, { textDecorationLine: 'underline' }]}>{tx('Retry', 'फेरि प्रयास')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : null}

        {!isLoading && filteredGrounds.length === 0 && filteredChallenges.length === 0 ? (
          <View style={styles.emptyPill}>
            <Text style={styles.emptyText}>{tx('No matching grounds or open challenges found.', 'कुनै मिल्ने मैदान वा खुला चुनौती भेटिएन।')}</Text>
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
                  {activeGround.verified ? <Pill label={tx('Verified', 'प्रमाणित')} variant="success" /> : null}
                  <Pill
                    label={activeGround.priceLabel}
                    variant={activeGround.isPaid ? 'warn' : 'success'}
                  />
                </View>
                <Text style={styles.teamSub} numberOfLines={1}>
                  {activeGround.areaLabel || tx('Nepal', 'नेपाल')} · {formatCoordinates(activeGround.latitude, activeGround.longitude, 4)}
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
                <Ionicons name="calendar-outline" size={15} color={colors.onPrimary} />
                <Text style={styles.primaryBtnText}>{tx('Book Ground', 'मैदान बुक गर्नुहोस्')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Get directions to ground', 'मैदानसम्म मार्गनिर्देशन')}
                style={styles.iconActionBtn}
                onPress={() => void handleDirectionsSelected()}
              >
                <Ionicons name="navigate-outline" size={15} color={colors.text} />
                <Text style={styles.iconActionText}>{tx('Route', 'मार्ग')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Share ground location', 'मैदानको स्थान सेयर गर्नुहोस्')}
                style={styles.iconActionBtn}
                onPress={() => void handleShareSelected()}
              >
                <Ionicons name="share-social-outline" size={15} color={colors.text} />
                <Text style={styles.iconActionText}>{tx('Share', 'सेयर')}</Text>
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
                <Text style={styles.primaryBtnText}>{tx('View Challenge', 'चुनौती हेर्नुहोस्')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Get directions to challenge ground', 'चुनौती मैदानसम्म मार्गनिर्देशन')}
                style={styles.iconActionBtn}
                onPress={() => void handleDirectionsSelected()}
              >
                <Ionicons name="navigate-outline" size={15} color={colors.text} />
                <Text style={styles.iconActionText}>{tx('Route', 'मार्ग')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Share challenge location', 'चुनौतीको स्थान सेयर गर्नुहोस्')}
                style={styles.iconActionBtn}
                onPress={() => void handleShareSelected()}
              >
                <Ionicons name="share-social-outline" size={15} color={colors.text} />
                <Text style={styles.iconActionText}>{tx('Share', 'सेयर')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : !isLoading ? (
          <View style={styles.bottomCard}>
            <Text style={styles.emptyText}>{tx('No open challenges or grounds with map locations yet.', 'अहिलेसम्म नक्सा स्थान भएको कुनै खुला चुनौती वा मैदान छैन।')}</Text>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
