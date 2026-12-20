import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { radii } from '@/theme/colors';
import { Button, Card, EmptyState, Pill, Screen, Select, useToast } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { friendlyError } from '@/lib/errors';
import { fetchBookedSlots } from '@/lib/ground-availability';
import { addNepalCalendarDays, formatNepalDateLabel } from '@/lib/nepal-date';
import { useNepalTodayDate } from '@/hooks/use-nepal-today-date';
import { useLanguage } from '@/lib/i18n';
import {
  isValidCoordinates,
  openGroundDirections,
  shareGroundLocation,
} from '@/lib/ground-location';
import {
  formatGroundPriceShort,
  normalizeGroundPricing,
  selectGroundsWithPricing,
} from '@/lib/ground-pricing';

type Slot = { time: string; available: boolean };
type GroundMeta = {
  id: string;
  name: string;
  area_label: string | null;
  lat: number | null;
  lng: number | null;
  verified: boolean;
  is_paid?: boolean | null;
  ownership_type?: string | null;
  hourly_rate_npr?: number | null;
};

const AVAILABILITY_TIME_SLOTS = [
  '06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00',
  '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00',
];

export default function GroundAvailabilityScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string; date?: string; time?: string }>();
  const defaultDate = useNepalTodayDate();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => language === 'ne' ? nepali : english, [language]);

  const availableDates = useMemo(() => {
    const list = [];
    for (let i = 0; i < 7; i++) {
      const iso = addNepalCalendarDays(defaultDate, i);
      list.push({
        iso,
        label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatNepalDateLabel(iso),
      });
    }
    return list;
  }, [defaultDate]);

  const [pickedDate, setPickedDate] = useState<{ param: string | undefined; value: string } | null>(null);
  const date = (pickedDate && pickedDate.param === params.date ? pickedDate.value : params.date) || defaultDate;
  const venueId = typeof params.id === 'string' ? params.id.trim() : '';

  const [ground, setGround] = useState<GroundMeta | null>(null);
  const [pickerGrounds, setPickerGrounds] = useState<GroundMeta[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(
    typeof params.time === 'string' && AVAILABILITY_TIME_SLOTS.includes(params.time)
      ? params.time
      : null,
  );
  const currentAvailabilityKey = `${venueId}:${date}`;
  const [resolvedAvailabilityKey, setResolvedAvailabilityKey] = useState<string | null>(null);

  const isAvailabilityStale = resolvedAvailabilityKey !== currentAvailabilityKey;
  const effectiveLoading = loading || isAvailabilityStale;
  const effectiveError = isAvailabilityStale ? null : error;
  const effectiveSlots = isAvailabilityStale ? [] : slots;
  const effectiveSelected = isAvailabilityStale ? null : selected;

  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!venueId) return;
    let active = true;
    void (async () => {
      try {
        const rows = await selectGroundsWithPricing<GroundMeta>({ id: venueId, limit: 1 });
        if (active && isMountedRef.current && rows[0]) {
          setGround(rows[0]);
        }
      } catch (err) {
        // Non-blocking: the availability grid still loads without the header meta.
        if (active && isMountedRef.current) toast.error(friendlyError(err), tx('Could not load ground details', 'मैदान विवरण लोड गर्न सकिएन'));
      }
    })();
    return () => {
      active = false;
    };
  }, [venueId, toast, tx]);

  const displayedGround = venueId && ground?.id === venueId ? ground : null;

  const loadAvailability = useCallback(async (isRefresh = false) => {
    const requestId = ++requestIdRef.current;
    const requestKey = `${venueId}:${date}`;

    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    setSlots([]);
    setSelected(null);

    if (!venueId) {
      try {
        const rows = await selectGroundsWithPricing<GroundMeta>({ limit: 40, orderByVerifiedAsc: false });
        if (isMountedRef.current && requestId === requestIdRef.current) {
          setPickerGrounds(rows);
        }
      } catch (err) {
        if (isMountedRef.current && requestId === requestIdRef.current) {
          setError(friendlyError(err));
        }
      } finally {
        if (isMountedRef.current && requestId === requestIdRef.current) {
          setResolvedAvailabilityKey(requestKey);
          setLoading(false);
          setRefreshing(false);
        }
      }
      return;
    }

    const result = await fetchBookedSlots(venueId, date);
    if (!isMountedRef.current || requestId !== requestIdRef.current) {
      return;
    }

    if (!result.ok) {
      setSlots([]);
      setSelected(null);
      setError(result.errorMessage);
      setResolvedAvailabilityKey(requestKey);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const allSlots: Slot[] = AVAILABILITY_TIME_SLOTS.map((time) => ({
      time,
      available: !result.bookedSlots.includes(time),
    }));
    setSlots(allSlots);
    setError(null);
    setResolvedAvailabilityKey(requestKey);
    setLoading(false);
    setRefreshing(false);
  }, [venueId, date]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void loadAvailability(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadAvailability]);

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
        headerTitleWrap: { flex: 1 },
        title: { fontSize: 18, fontWeight: 'bold' },
        date: { fontSize: 12, marginTop: 2 },
        container: { flex: 1, paddingHorizontal: 16 },
        groundCard: {
          padding: 12,
          marginBottom: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        },
        groundInfo: { flex: 1 },
        groundName: { fontSize: 15, fontWeight: 'bold', color: colors.text },
        groundArea: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
        groundActions: { flexDirection: 'row', gap: 6 },
        iconBtn: {
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        },
        dateBar: { flexDirection: 'row', marginBottom: 12, flexGrow: 0 },
        dateChip: {
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          marginRight: 8,
        },
        dateChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
        dateChipText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
        dateChipTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
        dropdownRow: { flexDirection: 'row', gap: 12, paddingVertical: 2, paddingRight: 4 },
        dropdownItem: { width: 160, marginBottom: 0 },
        summaryRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 10,
        },
        summaryText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
        slotRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 12,
          borderRadius: radii.md,
          marginBottom: 8,
          borderWidth: 1,
          borderColor: colors.border,
        },
        timeInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
        time: { fontSize: 14, fontWeight: 'bold' },
        statusLabel: { fontSize: 12 },
        footer: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.border },
        errorCard: {
          padding: 16,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.danger,
          gap: 12,
          marginTop: 8,
        },
        errorTitle: { fontSize: 15, fontWeight: 'bold', color: colors.text },
        errorText: { fontSize: 13, color: colors.danger, lineHeight: 18 },
      }),
    [colors],
  );

  const openCount = effectiveSlots.filter((s) => s.available).length;
  // Availability is guaranteed only for paid (private) grounds. On public/free
  // grounds a slot reserved by others stays selectable (informational only).
  const isPaidGround = normalizeGroundPricing(displayedGround).isPaid;
  const hasCoords = Boolean(displayedGround && isValidCoordinates(displayedGround.lat, displayedGround.lng));

  return (
    <Screen
      header={
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <Text style={[styles.title, { color: colors.text }]}>{tx('Ground Availability', 'मैदान उपलब्धता')}</Text>
            <Text style={[styles.date, { color: colors.textSecondary }]}>
              {displayedGround ? `${displayedGround.name} · ${date}` : date}
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Refresh availability"
            onPress={() => void loadAvailability()}
          >
            <Ionicons name="refresh" size={20} color={colors.accent} />
          </TouchableOpacity>
        </View>
      }
    >
      <View style={styles.container}>
        {displayedGround ? (
          <Card style={styles.groundCard}>
            <View style={styles.groundInfo}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={styles.groundName} numberOfLines={1}>{displayedGround.name}</Text>
                {displayedGround.verified ? <Pill label={tx('Verified', 'प्रमाणित')} variant="success" /> : null}
                <Pill
                  label={formatGroundPriceShort(displayedGround)}
                  variant={normalizeGroundPricing(displayedGround).isPaid ? 'warn' : 'success'}
                />
              </View>
              <Text style={styles.groundArea} numberOfLines={1}>{displayedGround.area_label || tx('Nepal', 'नेपाल')}</Text>
            </View>
            {hasCoords ? (
              <View style={styles.groundActions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Track ground on map"
                  style={styles.iconBtn}
                  onPress={() =>
                    router.push({
                      pathname: '/mapviewscreen',
                      params: { groundId: displayedGround.id, mode: 'grounds', track: '1' },
                    })
                  }
                >
                  <Ionicons name="navigate-outline" size={16} color={colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Directions to ground"
                  style={styles.iconBtn}
                  onPress={() =>
                    void openGroundDirections({
                      name: displayedGround.name,
                      area_label: displayedGround.area_label,
                      lat: displayedGround.lat as number,
                      lng: displayedGround.lng as number,
                    })
                  }
                >
                  <Ionicons name="map-outline" size={16} color={colors.text} />
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Share ground location"
                  style={styles.iconBtn}
                  onPress={() =>
                    void shareGroundLocation({
                      id: displayedGround.id,
                      name: displayedGround.name,
                      area_label: displayedGround.area_label,
                      lat: displayedGround.lat as number,
                      lng: displayedGround.lng as number,
                    }).then((res) => {
                      if (res.copied) toast.success(tx('Location link copied!', 'स्थान लिंक प्रतिलिपि भयो!'));
                      else if (res.shared) toast.success(tx('Location shared!', 'स्थान साझा भयो!'));
                    })
                  }
                >
                  <Ionicons name="share-social-outline" size={16} color={colors.text} />
                </TouchableOpacity>
              </View>
            ) : null}
          </Card>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dateBar}>
          {availableDates.map((d) => (
            <TouchableOpacity
              key={d.iso}
              accessibilityRole="button"
              accessibilityState={{ selected: date === d.iso }}
              style={[styles.dateChip, date === d.iso && styles.dateChipActive]}
              onPress={() => setPickedDate({ param: params.date, value: d.iso })}
            >
              <Text style={[styles.dateChipText, date === d.iso && styles.dateChipTextActive]}>
                {d.label === 'Today' ? tx('Today', 'आज') : d.label === 'Tomorrow' ? tx('Tomorrow', 'भोलि') : d.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {effectiveLoading ? (
          <ListSkeleton rows={4} />
        ) : !venueId ? (
          pickerGrounds.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
              <Select
                label={tx('Ground', 'मैदान')}
                style={styles.dropdownItem}
                value={null}
                options={pickerGrounds.map((g) => ({
                  value: g.id,
                  label: g.name,
                  sublabel: `${g.area_label || tx('Nepal', 'नेपाल')} · ${formatGroundPriceShort(g)}${g.verified ? ` · ${tx('Verified', 'प्रमाणित')}` : ''}`,
                  icon: 'location-outline',
                }))}
                onChange={(v) => router.setParams({ id: v })}
                placeholder={tx('Select a ground', 'मैदान छान्नुहोस्')}
                searchable
              />
            </ScrollView>
          ) : (
            <EmptyState
              emoji="🏟️"
              title={tx('No grounds available', 'कुनै मैदान उपलब्ध छैन')}
              subtitle={tx('Browse Venues to view available sports grounds.', 'उपलब्ध खेल मैदान हेर्न भेन्युहरू ब्राउज गर्नुहोस्।')}
            />
          )
        ) : effectiveError ? (
          <View style={styles.errorCard} accessibilityRole="alert">
            <Text style={styles.errorTitle}>{tx('Unable to load availability', 'उपलब्धता लोड गर्न सकिएन')}</Text>
            <Text style={styles.errorText}>{effectiveError}</Text>
            <Button
              label={tx('Retry', 'पुनः प्रयास गर्नुहोस्')}
              variant="outline"
              size="sm"
              accessibilityLabel="Retry loading availability"
              onPress={() => void loadAvailability(false)}
            />
          </View>
        ) : (
          <>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryText}>
                {tx(`${openCount} of ${effectiveSlots.length} slots available`, `${effectiveSlots.length} मध्ये ${openCount} स्लट उपलब्ध`)}
              </Text>
              <Text style={styles.summaryText}>{date}</Text>
            </View>
            <FlatList
              data={effectiveSlots}
              keyExtractor={(item) => item.time}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={() => void loadAvailability(true)} tintColor={colors.accent} />
              }
              renderItem={({ item: slot }) => {
                const blocked = isPaidGround && !slot.available;
                return (
                <TouchableOpacity
                  key={slot.time}
                  accessibilityRole="button"
                  accessibilityLabel={`Time slot ${slot.time}, ${slot.available ? 'available' : blocked ? 'booked' : 'reserved by others, public ground'}`}
                  accessibilityState={{ selected: effectiveSelected === slot.time, disabled: blocked }}
                  disabled={blocked}
                  style={[
                    styles.slotRow,
                    { backgroundColor: slot.available ? colors.surface : colors.surface3 },
                    effectiveSelected === slot.time && { borderColor: colors.primary, borderWidth: 2 },
                  ]}
                  onPress={() => !blocked && setSelected(slot.time)}
                >
                  <View style={styles.timeInfo}>
                    <Text style={[styles.time, { color: blocked ? colors.textMuted : colors.text }]}>
                      {slot.time}
                    </Text>
                    <Text
                      style={[
                        styles.statusLabel,
                        { color: slot.available ? colors.success : isPaidGround ? colors.textMuted : colors.warning },
                      ]}
                    >
                      {slot.available
                        ? tx('Available', 'उपलब्ध')
                        : isPaidGround
                          ? tx('Booked', 'बुक भएको')
                          : tx('Reserved · public', 'बुक भएको · सार्वजनिक')}
                    </Text>
                  </View>
                  <Ionicons
                    name={
                      slot.available
                        ? effectiveSelected === slot.time
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                        : isPaidGround
                          ? 'close-circle'
                          : 'information-circle'
                    }
                    size={20}
                    color={blocked ? colors.textMuted : slot.available ? colors.success : colors.textSecondary}
                  />
                </TouchableOpacity>
                );
              }}
              ListFooterComponent={
                effectiveSelected && venueId ? (
                  <View style={styles.footer}>
                    <Button
                      label={tx(`Book ${effectiveSelected} on ${date}`, `${date} मा ${effectiveSelected} बुक गर्नुहोस्`)}
                      variant="primary"
                      size="md"
                      onPress={() =>
                        router.push({
                          pathname: '/bookgroundscreen',
                          params: { id: venueId, date, time: effectiveSelected },
                        })
                      }
                    />
                  </View>
                ) : null
              }
            />
          </>
        )}
      </View>
    </Screen>
  );
}
