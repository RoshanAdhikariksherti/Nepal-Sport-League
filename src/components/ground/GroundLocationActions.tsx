import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pill, useToast } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import {
  formatCoordinates,
  getCurrentPositionOnce,
  getGroundTrackingSummary,
  isValidCoordinates,
  openGroundDirections,
  parseCoordinateString,
  shareGroundLocation,
  type GeoPoint,
} from '@/lib/ground-location';
import {
  formatGroundPriceBadge,
  formatGroundPriceShort,
  normalizeGroundPricing,
  selectGroundsWithPricing,
  type GroundOwnershipType,
  type GroundPricingFields,
} from '@/lib/ground-pricing';

export type ResolvedGroundRow = GroundPricingFields & {
  id: string;
  name: string;
  area_label: string | null;
  lat: number;
  lng: number;
  verified: boolean;
};

let groundsCachePromise: Promise<ResolvedGroundRow[]> | null = null;
let groundsCacheAt = 0;
const CACHE_TTL_MS = 30_000;

export async function loadCachedGrounds(force = false): Promise<ResolvedGroundRow[]> {
  const now = Date.now();
  if (!force && groundsCachePromise && now - groundsCacheAt < CACHE_TTL_MS) {
    return groundsCachePromise;
  }
  groundsCacheAt = now;
  groundsCachePromise = selectGroundsWithPricing<ResolvedGroundRow>({
    limit: 100,
    orderByVerifiedAsc: false,
  }).catch((err) => {
    groundsCachePromise = null;
    throw err;
  });
  return groundsCachePromise;
}

export function invalidateGroundsCache(): void {
  groundsCachePromise = null;
  groundsCacheAt = 0;
}

export function matchGroundFromList(
  list: ResolvedGroundRow[],
  groundId?: string | null,
  groundName?: string | null,
): ResolvedGroundRow | null {
  if (groundId) {
    const byId = list.find((g) => g.id === groundId);
    if (byId) return byId;
  }
  const cleanName = groundName?.trim().toLowerCase();
  if (!cleanName) return null;
  return (
    list.find((g) => g.name.trim().toLowerCase() === cleanName) ??
    list.find((g) => {
      const n = g.name.trim().toLowerCase();
      return n.includes(cleanName) || cleanName.includes(n);
    }) ??
    null
  );
}

interface GroundLocationActionsProps {
  groundId?: string | null;
  groundName: string;
  areaLabel?: string | null;
  lat?: number | null;
  lng?: number | null;
  verified?: boolean;
  pricing?: GroundPricingFields | null;
  userLocation?: GeoPoint | null;
  compact?: boolean;
  hideTitle?: boolean;
}

export function GroundLocationActions({
  groundId,
  groundName,
  areaLabel,
  lat,
  lng,
  verified,
  pricing,
  userLocation,
  compact = false,
  hideTitle = false,
}: GroundLocationActionsProps) {
  const colors = useThemeColors();
  const router = useRouter();
  const toast = useToast();
  const [resolved, setResolved] = useState<ResolvedGroundRow | null>(null);

  useEffect(() => {
    let active = true;
    const hasCoords = isValidCoordinates(lat, lng);
    const hasPricing = Boolean(pricing && (typeof pricing.is_paid === 'boolean' || pricing.ownership_type));
    if (hasCoords && hasPricing && groundId) {
      return () => {
        active = false;
      };
    }
    if (!groundId && !groundName?.trim()) {
      return () => {
        active = false;
      };
    }
    void loadCachedGrounds()
      .then((rows) => {
        if (!active) return;
        const match = matchGroundFromList(rows, groundId, groundName);
        if (match) setResolved(match);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [groundId, groundName, lat, lng, pricing]);

  const effectiveLat = isValidCoordinates(lat, lng)
    ? Number(lat)
    : resolved && isValidCoordinates(Number(resolved.lat), Number(resolved.lng))
      ? Number(resolved.lat)
      : null;
  const effectiveLng = isValidCoordinates(lat, lng)
    ? Number(lng)
    : resolved && isValidCoordinates(Number(resolved.lat), Number(resolved.lng))
      ? Number(resolved.lng)
      : null;
  const hasCoords = isValidCoordinates(effectiveLat, effectiveLng);
  const effectiveId = groundId ?? resolved?.id ?? undefined;
  const effectiveArea = areaLabel ?? resolved?.area_label ?? null;
  const effectiveVerified = typeof verified === 'boolean' ? verified : resolved?.verified ?? false;
  const effectivePricing: GroundPricingFields | null = pricing ?? resolved ?? null;

  const trackingSummary = useMemo(() => {
    if (!hasCoords || effectiveLat === null || effectiveLng === null) return null;
    return getGroundTrackingSummary(
      {
        id: effectiveId,
        name: groundName,
        area_label: effectiveArea,
        lat: effectiveLat,
        lng: effectiveLng,
      },
      userLocation,
    );
  }, [effectiveArea, effectiveId, effectiveLat, effectiveLng, groundName, hasCoords, userLocation]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          marginTop: compact ? 8 : 10,
          paddingTop: compact ? 8 : 10,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          gap: 8,
        },
        topRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        },
        titleBlock: {
          flex: 1,
          minWidth: 140,
        },
        titleText: {
          color: colors.text,
          fontSize: 13,
          fontWeight: '700',
        },
        coordText: {
          color: colors.textMuted,
          fontSize: 11,
          marginTop: 2,
        },
        pillRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          flexWrap: 'wrap',
        },
        btnRow: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
        },
        btn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 8,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
        },
        btnPrimary: {
          borderColor: colors.primary,
          backgroundColor: colors.surfaceMuted,
        },
        btnText: {
          fontSize: 11.5,
          fontWeight: '600',
          color: colors.text,
        },
      }),
    [colors, compact],
  );

  if (!groundName?.trim() && !hasCoords) return null;

  const handleTrack = () => {
    if (!hasCoords || effectiveLat === null || effectiveLng === null) {
      router.push({
        pathname: '/mapviewscreen',
        params: { mode: 'grounds', track: '1', ...(groundName ? { groundName } : {}) },
      });
      return;
    }
    router.push({
      pathname: '/mapviewscreen',
      params: effectiveId
        ? { groundId: effectiveId, mode: 'grounds', track: '1' }
        : {
            mode: 'grounds',
            track: '1',
            lat: String(effectiveLat),
            lng: String(effectiveLng),
            groundName,
            ...(effectiveArea ? { areaLabel: effectiveArea } : {}),
          },
    });
  };

  const handleDirections = () => {
    if (!hasCoords || effectiveLat === null || effectiveLng === null) return;
    void openGroundDirections(
      {
        id: effectiveId,
        name: groundName,
        area_label: effectiveArea,
        lat: effectiveLat,
        lng: effectiveLng,
      },
      userLocation,
    );
  };

  const handleShare = () => {
    if (!hasCoords || effectiveLat === null || effectiveLng === null) return;
    void shareGroundLocation(
      {
        id: effectiveId ?? groundName,
        name: groundName,
        area_label: effectiveArea,
        lat: effectiveLat,
        lng: effectiveLng,
      },
      userLocation,
    ).then((res) => {
      if (res.copied) toast.success('Ground location copied to clipboard!');
      else if (res.shared) toast.success('Ground location shared!');
    });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        {!hideTitle ? (
          <View style={styles.titleBlock}>
            <Text style={styles.titleText} numberOfLines={1}>
              {groundName}
            </Text>
            <Text style={styles.coordText} numberOfLines={1}>
              {hasCoords && effectiveLat !== null && effectiveLng !== null
                ? `${effectiveArea ? `${effectiveArea} · ` : ''}${formatCoordinates(effectiveLat, effectiveLng, 4)}`
                : effectiveArea || 'Open live map to locate this ground'}
            </Text>
          </View>
        ) : hasCoords && effectiveLat !== null && effectiveLng !== null ? (
          <Text style={styles.coordText} numberOfLines={1}>
            GPS: {formatCoordinates(effectiveLat, effectiveLng, 4)}
            {effectiveArea ? ` · ${effectiveArea}` : ''}
          </Text>
        ) : null}

        <View style={styles.pillRow}>
          {effectiveVerified ? <Pill label="Verified" variant="success" /> : null}
          {effectivePricing ? (
            <Pill
              label={compact ? formatGroundPriceShort(effectivePricing) : formatGroundPriceBadge(effectivePricing)}
              variant={normalizeGroundPricing(effectivePricing).isPaid ? 'warn' : 'success'}
            />
          ) : null}
          {trackingSummary ? (
            <Pill label={`${trackingSummary.distanceLabel} ${trackingSummary.cardinal}`} variant="info" />
          ) : null}
        </View>
      </View>

      <View style={styles.btnRow}>
        <TouchableOpacity accessibilityRole="button" style={[styles.btn, styles.btnPrimary]} onPress={handleTrack}>
          <Ionicons name="navigate-outline" size={14} color={colors.primary} />
          <Text style={[styles.btnText, { color: colors.primary }]}>Track Live</Text>
        </TouchableOpacity>
        {hasCoords ? (
          <>
            <TouchableOpacity accessibilityRole="button" style={styles.btn} onPress={handleDirections}>
              <Ionicons name="map-outline" size={14} color={colors.text} />
              <Text style={styles.btnText}>Directions</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.btn} onPress={handleShare}>
              <Ionicons name="share-social-outline" size={14} color={colors.text} />
              <Text style={styles.btnText}>Share</Text>
            </TouchableOpacity>
          </>
        ) : null}
      </View>
    </View>
  );
}

export interface GroundSelectionValue {
  groundId: string | null;
  groundName: string;
  lat: number | null;
  lng: number | null;
  ownershipType: GroundOwnershipType;
  hourlyRateNpr: string;
  registerGround: boolean;
}

interface TeamGroundSelectorProps {
  value: GroundSelectionValue;
  onChange: (next: GroundSelectionValue) => void;
  disabled?: boolean;
}

export function TeamGroundSelector({ value, onChange, disabled = false }: TeamGroundSelectorProps) {
  const colors = useThemeColors();
  const toast = useToast();
  const [grounds, setGrounds] = useState<ResolvedGroundRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'pick' | 'other'>(() =>
    value.groundId ? 'pick' : value.groundName.trim() ? 'other' : 'pick',
  );
  const [coordInput, setCoordInput] = useState(
    isValidCoordinates(value.lat, value.lng)
      ? formatCoordinates(value.lat as number, value.lng as number, 5)
      : '',
  );
  const [gettingGps, setGettingGps] = useState(false);

  useEffect(() => {
    let active = true;
    void loadCachedGrounds()
      .then((rows) => {
        if (active) setGrounds(rows);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return grounds.slice(0, 12);
    return grounds
      .filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          Boolean(g.area_label && g.area_label.toLowerCase().includes(q)),
      )
      .slice(0, 12);
  }, [grounds, search]);

  const handleUseGps = async () => {
    if (gettingGps || disabled) return;
    setGettingGps(true);
    const res = await getCurrentPositionOnce();
    setGettingGps(false);
    if (!res.ok) {
      toast.warn(res.message, 'GPS unavailable');
      return;
    }
    const formatted = formatCoordinates(res.location.latitude, res.location.longitude, 5);
    setCoordInput(formatted);
    onChange({
      ...value,
      groundId: null,
      lat: Number(res.location.latitude.toFixed(5)),
      lng: Number(res.location.longitude.toFixed(5)),
    });
    toast.success('Current GPS coordinates captured!');
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        card: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 12,
          marginBottom: 14,
          gap: 10,
        },
        headerRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        },
        title: { color: colors.text, fontSize: 13, fontWeight: '700' },
        linkText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
        input: {
          backgroundColor: colors.surfaceAlt,
          color: colors.text,
          borderRadius: 8,
          paddingHorizontal: 11,
          paddingVertical: 9,
          fontSize: 13,
          borderWidth: 1,
          borderColor: colors.border,
        },
        row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        gpsBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          backgroundColor: colors.accent,
          borderRadius: 8,
          paddingHorizontal: 11,
          paddingVertical: 9,
        },
        gpsBtnText: { color: colors.onPrimary, fontSize: 12, fontWeight: '700' },
        chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
        chip: {
          flex: 1,
          minWidth: 120,
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 8,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
        },
        chipActive: {
          backgroundColor: colors.accent,
          borderColor: colors.accent,
        },
        chipText: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '600' },
        chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
        listBox: {
          borderTopWidth: 1,
          borderTopColor: colors.border,
          paddingTop: 8,
          gap: 6,
        },
        groundItem: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: 9,
          borderRadius: 8,
          backgroundColor: colors.surfaceAlt,
        },
        groundName: { color: colors.text, fontSize: 12.5, fontWeight: '600' },
        groundMeta: { color: colors.textMuted, fontSize: 10.5 },
        checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        checkText: { color: colors.textSecondary, fontSize: 12, flex: 1 },
        hint: { color: colors.textMuted, fontSize: 11.5 },
        otherRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          padding: 10,
          borderRadius: 8,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: colors.accent,
          backgroundColor: colors.surfaceMuted,
        },
        otherText: { color: colors.accent, fontSize: 12.5, fontWeight: '700', flex: 1 },
        groundItemSelected: { borderWidth: 1.5, borderColor: colors.accent },
      }),
    [colors],
  );

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Home ground</Text>
        {mode === 'other' ? (
          <TouchableOpacity
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => setMode('pick')}
          >
            <Text style={styles.linkText}>Pick from saved</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.groundMeta}>
            {loading ? 'Loading…' : `${grounds.length} saved`}
          </Text>
        )}
      </View>

      {mode === 'pick' ? (
        <View style={styles.listBox}>
          <TextInput
            style={styles.input}
            placeholder="Search grounds by name or area..."
            placeholderTextColor={colors.textPlaceholder}
            value={search}
            onChangeText={setSearch}
            editable={!disabled}
          />
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.otherRow}
            disabled={disabled}
            onPress={() => setMode('other')}
          >
            <Ionicons name="create-outline" size={16} color={colors.accent} />
            <Text style={styles.otherText}>Other — enter my own ground</Text>
            <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
          </TouchableOpacity>
          {loading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : filtered.length === 0 ? (
            <Text style={styles.groundMeta}>No matching grounds found. Tap “Other” above to enter one.</Text>
          ) : (
            filtered.map((g) => (
              <TouchableOpacity
                key={g.id}
                style={[styles.groundItem, value.groundId === g.id && styles.groundItemSelected]}
                disabled={disabled}
                onPress={() => {
                  const formatted = formatCoordinates(Number(g.lat), Number(g.lng), 5);
                  setCoordInput(formatted);
                  onChange({
                    ...value,
                    groundId: g.id,
                    groundName: g.name,
                    lat: Number(g.lat),
                    lng: Number(g.lng),
                    ownershipType: normalizeGroundPricing(g).ownershipType,
                    hourlyRateNpr: normalizeGroundPricing(g).hourlyRateNpr
                      ? String(normalizeGroundPricing(g).hourlyRateNpr)
                      : '',
                    registerGround: false,
                  });
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.groundName} numberOfLines={1}>{g.name}</Text>
                  <Text style={styles.groundMeta} numberOfLines={1}>
                    {g.area_label || formatCoordinates(Number(g.lat), Number(g.lng), 3)}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                  {value.groundId === g.id ? (
                    <Ionicons name="checkmark-circle" size={18} color={colors.accent} />
                  ) : null}
                  {g.verified ? <Pill label="Verified" variant="success" /> : null}
                  <Pill
                    label={formatGroundPriceShort(g)}
                    variant={normalizeGroundPricing(g).isPaid ? 'warn' : 'success'}
                  />
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>
      ) : (
        <>
          <Text style={styles.hint}>Type your ground name and set its location.</Text>

          <TextInput
            style={styles.input}
            value={value.groundName}
            onChangeText={(text) =>
              onChange({
                ...value,
                groundId: null,
                groundName: text,
              })
            }
            placeholder="Home ground name (e.g. Tundikhel / Sankhamul Futsal)"
            placeholderTextColor={colors.textPlaceholder}
            maxLength={80}
            editable={!disabled}
          />

          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={coordInput}
              onChangeText={(text) => {
                setCoordInput(text);
                const parsed = parseCoordinateString(text);
                onChange({
                  ...value,
                  groundId: null,
                  lat: parsed ? parsed.latitude : null,
                  lng: parsed ? parsed.longitude : null,
                });
              }}
              placeholder="GPS: 27.7172, 85.3240"
              placeholderTextColor={colors.textPlaceholder}
              editable={!disabled}
            />
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.gpsBtn, (gettingGps || disabled) && { opacity: 0.6 }]}
              disabled={gettingGps || disabled}
              onPress={() => void handleUseGps()}
            >
              {gettingGps ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Ionicons name="locate" size={15} color={colors.onPrimary} />
              )}
              <Text style={styles.gpsBtnText}>Use GPS</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.chipRow}>
            {(
              [
                { key: 'public' as const, label: 'Free (Public)' },
                { key: 'private' as const, label: 'Paid (Private)' },
              ]
            ).map((opt) => {
              const active = value.ownershipType === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.chip, active && styles.chipActive]}
                  disabled={disabled}
                  onPress={() =>
                    onChange({
                      ...value,
                      ownershipType: opt.key,
                      hourlyRateNpr: opt.key === 'public' ? '' : value.hourlyRateNpr,
                    })
                  }
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {value.ownershipType === 'private' ? (
            <TextInput
              style={styles.input}
              value={value.hourlyRateNpr}
              onChangeText={(t) => onChange({ ...value, hourlyRateNpr: t.replace(/\D/g, '').slice(0, 6) })}
              placeholder="Hourly rate in NPR (optional, e.g. 1500)"
              placeholderTextColor={colors.textPlaceholder}
              keyboardType="number-pad"
              editable={!disabled}
            />
          ) : null}

          {isValidCoordinates(value.lat, value.lng) && value.groundName.trim().length >= 2 ? (
            <TouchableOpacity
              accessibilityRole="checkbox"
              accessibilityState={{ checked: value.registerGround }}
              style={styles.checkRow}
              disabled={disabled}
              onPress={() => onChange({ ...value, registerGround: !value.registerGround })}
            >
              <Ionicons
                name={value.registerGround ? 'checkbox' : 'square-outline'}
                size={18}
                color={colors.accent}
              />
              <Text style={styles.checkText}>Save this ground &amp; pricing to the live ground map</Text>
            </TouchableOpacity>
          ) : null}
        </>
      )}
    </View>
  );
}
