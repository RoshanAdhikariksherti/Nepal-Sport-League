import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  RateLimitFeedback,
  Screen,
  Skeleton,
  useToast,
} from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { fetchBookedSlots } from '@/lib/ground-availability';
import { addNepalCalendarDays, formatNepalDateLabel } from '@/lib/nepal-date';
import { useNepalTodayDate } from '@/hooks/use-nepal-today-date';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { cancelBookingRpc } from '@/lib/rpc';
import {
  formatGroundPriceBadge,
  normalizeGroundPricing,
  selectGroundsWithPricing,
} from '@/lib/ground-pricing';
import {
  copyGroundLocationLink,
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
  lat: number | null;
  lng: number | null;
  verified: boolean;
  is_paid?: boolean | null;
  ownership_type?: string | null;
  hourly_rate_npr?: number | null;
};

type MyBooking = {
  id: string;
  date: string;
  time_slot: string;
  notes: string | null;
};

const TIME_SLOTS = [
  '06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00',
  '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00',
];

export default function BookGroundScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string; date?: string; time?: string }>();

  const [ground, setGround] = useState<Ground | null>(null);
  const [pickerGrounds, setPickerGrounds] = useState<Ground[]>([]);
  const [loading, setLoading] = useState(true);
  const [groundError, setGroundError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [bookingInProgress, setBookingInProgress] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [myBookings, setMyBookings] = useState<MyBooking[]>([]);
  const rateLimit = useRateLimit({ actionKey: 'book_ground', defaultCooldownSeconds: 60 });
  const { location: userLocation } = useLiveUserLocation(true);

  // Available dates: next 14 days in Asia/Kathmandu
  const todayNepal = useNepalTodayDate();
  const availableDates = useMemo(() => {
    const dates = [];
    for (let i = 0; i < 14; i++) {
      const iso = addNepalCalendarDays(todayNepal, i);
      dates.push({
        iso,
        label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatNepalDateLabel(iso),
      });
    }
    return dates;
  }, [todayNepal]);

  const selectedDate =
    params.date && availableDates.some((d) => d.iso === params.date)
      ? params.date
      : availableDates[0].iso;
  const slot =
    typeof params.time === 'string' && TIME_SLOTS.includes(params.time)
      ? params.time
      : '17:00';
  const venueId = typeof params.id === 'string' ? params.id.trim() : '';
  const currentAvailabilityKey = `${venueId}:${selectedDate}`;
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [resolvedAvailabilityKey, setResolvedAvailabilityKey] = useState<string | null>(null);
  const isMountedRef = useRef(true);
  const availabilityRequestIdRef = useRef(0);

  const isAvailabilityStale = resolvedAvailabilityKey !== currentAvailabilityKey;
  const effectiveAvailabilityLoading = availabilityLoading || isAvailabilityStale;
  const effectiveAvailabilityError = isAvailabilityStale ? null : availabilityError;
  const effectiveBookedSlots = isAvailabilityStale ? [] : bookedSlots;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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
        venueCard: { padding: 16, marginBottom: 16, gap: 10 },
        headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
        venueName: { flex: 1, color: colors.text, fontSize: 18, fontWeight: 'bold' },
        metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
        metaText: { color: colors.textSecondary, fontSize: 12 },
        distBadge: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: radii.pill,
          backgroundColor: colors.primaryLight,
        },
        distText: { color: colors.primary, fontSize: 11, fontWeight: '700' },
        locationActions: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          paddingTop: 6,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        },
        locBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: radii.sm,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
        },
        locBtnPrimary: {
          backgroundColor: colors.primaryLight,
          borderColor: colors.primary,
        },
        locBtnText: { fontSize: 12, fontWeight: '600', color: colors.text },
        locBtnTextPrimary: { color: colors.primary },
        sectionHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
        },
        sectionLabel: { fontSize: 14, fontWeight: 'bold' },
        sectionHint: { fontSize: 12, color: colors.textSecondary },
        dateRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
        dateChip: {
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        dateChipActive: {
          backgroundColor: colors.primary,
          borderColor: colors.primary,
        },
        dateText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
        dateTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
        slotsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
        slotBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.sm,
          paddingHorizontal: 12,
          paddingVertical: 8,
        },
        slotActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
        slotDisabled: { opacity: 0.4, backgroundColor: colors.surfaceNeutral },
        slotTime: { fontSize: 13, fontWeight: 'bold' },
        slotActiveText: { color: colors.primary },
        notesInput: {
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.md,
          paddingHorizontal: 12,
          paddingVertical: 10,
          fontSize: 13,
          color: colors.text,
          marginBottom: 16,
          minHeight: 44,
        },
        availabilityErrorCard: {
          padding: 14,
          marginBottom: 16,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.danger,
          gap: 10,
        },
        availabilityErrorText: { fontSize: 13, color: colors.danger, lineHeight: 18 },
        bookingCard: {
          padding: 12,
          marginBottom: 10,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        },
        actions: { gap: 10, paddingBottom: 40 },
      }),
    [colors],
  );

  const loadGround = useCallback(async () => {
    try {
      setGroundError(null);
      if (!venueId) {
        setGround(null);
        const rows = await selectGroundsWithPricing<Ground>({
          limit: 40,
          orderByVerifiedAsc: false,
        });
        if (isMountedRef.current) {
          setPickerGrounds(rows);
        }
        return;
      }
      const rows = await selectGroundsWithPricing<Ground>({ id: venueId, limit: 1 });
      if (isMountedRef.current) {
        setGround(rows[0] ?? null);
      }
    } catch (err) {
      if (isMountedRef.current) {
        setGroundError(friendlyError(err));
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [venueId]);

  const loadMyBookings = useCallback(async () => {
    if (!venueId) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        if (isMountedRef.current) setMyBookings([]);
        return;
      }
      const { data } = await supabase
        .from('ground_bookings')
        .select('id, date, time_slot, notes')
        .eq('venue_id', venueId)
        .eq('user_id', user.id)
        .eq('status', 'confirmed')
        .gte('date', todayNepal)
        .order('date', { ascending: true })
        .order('time_slot', { ascending: true })
        .limit(10);
      if (isMountedRef.current) {
        setMyBookings((data ?? []) as MyBooking[]);
      }
    } catch {
      // Non-blocking
    }
  }, [venueId, todayNepal]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      void loadGround();
      void loadMyBookings();
    });
    return () => {
      cancelled = true;
    };
  }, [loadGround, loadMyBookings]);

  // Load booked slots for selected date (sole source: get_booked_slots RPC)
  const loadBookedSlots = useCallback(async () => {
    const requestId = ++availabilityRequestIdRef.current;
    const requestKey = `${venueId}:${selectedDate}`;

    setAvailabilityLoading(true);
    setAvailabilityError(null);
    setBookedSlots([]);

    const result = await fetchBookedSlots(venueId || undefined, selectedDate);
    if (!isMountedRef.current || requestId !== availabilityRequestIdRef.current) {
      return;
    }

    if (result.ok) {
      setBookedSlots(result.bookedSlots);
      setAvailabilityError(null);
    } else {
      setBookedSlots([]);
      setAvailabilityError(result.errorMessage);
    }
    setResolvedAvailabilityKey(requestKey);
    setAvailabilityLoading(false);
  }, [venueId, selectedDate]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void loadBookedSlots();
    });
    return () => {
      cancelled = true;
    };
  }, [loadBookedSlots]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadGround(), loadBookedSlots(), loadMyBookings()]);
    if (isMountedRef.current) setRefreshing(false);
  };

  // Atomic Booking RPC Action
  const handleConfirmBooking = async () => {
    if (
      !ground ||
      bookingInProgress ||
      effectiveAvailabilityLoading ||
      effectiveAvailabilityError ||
      effectiveBookedSlots.includes(slot)
    ) {
      return;
    }
    if (rateLimit.isRateLimited) {
      Alert.alert(
        'Action Temporarily Limited',
        `Please wait ${rateLimit.formatRemainingTime()} before attempting another booking.`,
      );
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in to complete ground bookings.');
      return;
    }

    setBookingInProgress(true);
    try {
      const trimmedNotes = notes.trim();
      const { error: bookingError } = await supabase.rpc('book_ground', {
        p_ground_id: ground.id,
        p_date: selectedDate,
        p_time_slot: slot,
        p_notes: trimmedNotes || `Direct turf reservation at ${ground.name}`,
      });

      if (bookingError) {
        throw bookingError;
      }

      setNotes('');
      toast.success(
        `Reservation at ${ground.name} for ${selectedDate} at ${slot} confirmed!`,
        'Booking Confirmed',
      );
      Alert.alert(
        'Booking Confirmed!',
        `Your reservation at ${ground.name} for ${selectedDate} at ${slot} is confirmed and recorded in your schedule.`,
        [
          { text: 'View Calendar', onPress: () => router.push('/calendarscreen') },
          { text: 'Done', style: 'cancel' },
        ],
      );
      await Promise.all([loadBookedSlots(), loadMyBookings()]);
    } catch (err) {
      rateLimit.checkAndHandleError(err);
      const errMsg = friendlyError(err);
      toast.error(errMsg, 'Booking Error');
      Alert.alert('Booking Error', errMsg);
      void loadBookedSlots();
    } finally {
      if (isMountedRef.current) setBookingInProgress(false);
    }
  };

  const handleCancelBooking = (booking: MyBooking) => {
    Alert.alert(
      'Cancel reservation?',
      `Cancel your ${booking.date} at ${booking.time_slot} reservation?`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel Booking',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setCancellingId(booking.id);
              try {
                const { error } = await cancelBookingRpc(booking.id);
                if (error) throw error;
                toast.success('Reservation cancelled.');
                await Promise.all([loadBookedSlots(), loadMyBookings()]);
              } catch (err) {
                toast.error(friendlyError(err), 'Cancel Failed');
              } finally {
                if (isMountedRef.current) setCancellingId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const goToMatchForm = () => {
    if (!ground) return;
    router.push({
      pathname: '/creatematchscreen',
      params: {
        groundId: ground.id,
        groundName: ground.name,
        date: selectedDate,
        time: slot,
      },
    } as any);
  };

  const hasCoords = Boolean(ground && isValidCoordinates(ground.lat, ground.lng));
  const trackingSummary = useMemo(() => {
    if (!ground || !hasCoords) return null;
    return getGroundTrackingSummary(
      {
        id: ground.id,
        name: ground.name,
        area_label: ground.area_label,
        lat: ground.lat as number,
        lng: ground.lng as number,
      },
      userLocation,
    );
  }, [ground, hasCoords, userLocation]);

  const header = (
    <View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: colors.text }]}>Book Ground</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Open venues list"
        onPress={() => router.push('/findvenuescreen')}
      >
        <Ionicons name="search" size={20} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <Screen header={header}>
        <View style={{ padding: 16 }}>
          <Skeleton lines={4} />
        </View>
      </Screen>
    );
  }

  if (groundError) {
    return (
      <Screen header={header}>
        <View style={{ padding: 16 }}>
          <ErrorState
            title="Could not load ground"
            message={groundError}
            onRetry={() => {
              setLoading(true);
              void loadGround();
            }}
          />
        </View>
      </Screen>
    );
  }

  if (!venueId && !ground) {
    return (
      <Screen header={header}>
        <ScrollView
          style={styles.container}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.accent} />}
        >
          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.sectionLabel, { color: colors.text }]}>Select a Ground to Book</Text>
            <Text style={styles.sectionHint}>Choose a public free ground or private paid venue below.</Text>
          </View>
          {pickerGrounds.length > 0 ? (
            pickerGrounds.map((g) => {
              const gHasCoords = isValidCoordinates(g.lat, g.lng);
              const gTracking = gHasCoords
                ? getGroundTrackingSummary(
                    { id: g.id, name: g.name, area_label: g.area_label, lat: g.lat as number, lng: g.lng as number },
                    userLocation,
                  )
                : null;
              return (
                <Card key={g.id} style={styles.venueCard}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${g.name} to book`}
                    onPress={() => router.setParams({ id: g.id })}
                    style={{ gap: 6 }}
                  >
                    <View style={styles.headRow}>
                      <Text style={styles.venueName}>{g.name}</Text>
                      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                        {g.verified ? <Pill label="Verified" variant="success" /> : null}
                        <Pill
                          label={formatGroundPriceBadge(g)}
                          variant={normalizeGroundPricing(g).isPaid ? 'warn' : 'success'}
                        />
                      </View>
                    </View>
                    <View style={styles.metaRow}>
                      <Ionicons name="location-outline" size={14} color={colors.textSecondary} />
                      <Text style={styles.metaText}>{g.area_label || 'Nepal'}</Text>
                      {gTracking ? (
                        <View style={styles.distBadge}>
                          <Ionicons name="navigate" size={11} color={colors.primary} />
                          <Text style={styles.distText}>
                            {gTracking.distanceLabel} · {gTracking.cardinal}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                  {gHasCoords ? (
                    <View style={styles.locationActions}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        style={[styles.locBtn, styles.locBtnPrimary]}
                        onPress={() =>
                          router.push({
                            pathname: '/mapviewscreen',
                            params: { groundId: g.id, mode: 'grounds', track: '1' },
                          })
                        }
                      >
                        <Ionicons name="navigate-circle-outline" size={15} color={colors.primary} />
                        <Text style={[styles.locBtnText, styles.locBtnTextPrimary]}>Track Live</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        style={styles.locBtn}
                        onPress={() =>
                          void shareGroundLocation(
                            { id: g.id, name: g.name, area_label: g.area_label, lat: g.lat as number, lng: g.lng as number },
                            userLocation,
                          ).then((res) => {
                            if (res.copied) toast.success('Location link copied!');
                            else if (res.shared) toast.success('Ground location shared!');
                          })
                        }
                      >
                        <Ionicons name="share-social-outline" size={15} color={colors.text} />
                        <Text style={styles.locBtnText}>Share</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </Card>
              );
            })
          ) : (
            <EmptyState
              emoji="🏟️"
              title="No grounds available"
              subtitle="Browse the map or venues directory to find a ground."
            />
          )}
          <View style={{ paddingBottom: 32, marginTop: 8 }}>
            <Button label="Browse All Venues" variant="outline" size="md" onPress={() => router.replace('/findvenuescreen')} />
          </View>
        </ScrollView>
      </Screen>
    );
  }

  if (!ground) {
    return (
      <Screen header={header}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 16 }}>
          <EmptyState
            emoji="🏟️"
            title="Ground not found"
            subtitle="Select a verified ground from Venues to check slots and book."
          />
          <View style={{ marginTop: 16, gap: 10 }}>
            <Button label="Browse Venues" variant="primary" size="md" onPress={() => router.replace('/findvenuescreen')} />
            <Button label="Go Back" variant="outline" size="md" onPress={() => router.back()} />
          </View>
        </View>
      </Screen>
    );
  }

  const availableCount = TIME_SLOTS.filter((t) => !effectiveBookedSlots.includes(t)).length;

  return (
    <Screen header={header}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.accent} />}
      >
        <RateLimitFeedback
          isRateLimited={rateLimit.isRateLimited}
          remainingSeconds={rateLimit.remainingSeconds}
          message="Ground booking requests are temporarily rate-limited. Please wait "
        />
        <Card style={styles.venueCard}>
          <View style={styles.headRow}>
            <Text style={styles.venueName}>{ground.name}</Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {ground.verified ? <Pill label="Verified" variant="success" /> : null}
              <Pill
                label={formatGroundPriceBadge(ground)}
                variant={normalizeGroundPricing(ground).isPaid ? 'warn' : 'success'}
              />
            </View>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={14} color={colors.textSecondary} />
            <Text style={styles.metaText}>{ground.area_label || 'Nepal'}</Text>
            {hasCoords ? (
              <Text style={styles.metaText}>
                · {formatCoordinates(ground.lat as number, ground.lng as number, 4)}
              </Text>
            ) : null}
            {trackingSummary ? (
              <View style={styles.distBadge}>
                <Ionicons name="navigate" size={11} color={colors.primary} />
                <Text style={styles.distText}>
                  {trackingSummary.distanceLabel} · {trackingSummary.cardinal}
                </Text>
              </View>
            ) : null}
          </View>

          {hasCoords ? (
            <View style={styles.locationActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Track ground live on map"
                style={[styles.locBtn, styles.locBtnPrimary]}
                onPress={() =>
                  router.push({
                    pathname: '/mapviewscreen',
                    params: { groundId: ground.id, mode: 'grounds', track: '1' },
                  })
                }
              >
                <Ionicons name="navigate-circle-outline" size={15} color={colors.primary} />
                <Text style={[styles.locBtnText, styles.locBtnTextPrimary]}>Track Live</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Open directions in maps"
                style={styles.locBtn}
                onPress={() =>
                  void openGroundDirections(
                    {
                      name: ground.name,
                      area_label: ground.area_label,
                      lat: ground.lat as number,
                      lng: ground.lng as number,
                    },
                    userLocation,
                  )
                }
              >
                <Ionicons name="map-outline" size={15} color={colors.text} />
                <Text style={styles.locBtnText}>Directions</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Share ground location"
                style={styles.locBtn}
                onPress={() =>
                  void shareGroundLocation(
                    {
                      id: ground.id,
                      name: ground.name,
                      area_label: ground.area_label,
                      lat: ground.lat as number,
                      lng: ground.lng as number,
                    },
                    userLocation,
                  ).then((res) => {
                    if (res.copied) toast.success('Location link copied to clipboard!');
                    else if (res.shared) toast.success('Ground location shared!');
                  })
                }
              >
                <Ionicons name="share-social-outline" size={15} color={colors.text} />
                <Text style={styles.locBtnText}>Share</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Copy ground map link"
                style={styles.locBtn}
                onPress={() =>
                  void copyGroundLocationLink({
                    name: ground.name,
                    area_label: ground.area_label,
                    lat: ground.lat as number,
                    lng: ground.lng as number,
                  }).then(() => toast.success('Map link copied!'))
                }
              >
                <Ionicons name="copy-outline" size={14} color={colors.text} />
                <Text style={styles.locBtnText}>Copy Link</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </Card>

        {/* Date Selector */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionLabel, { color: colors.text }]}>Select Date</Text>
          <Text style={styles.sectionHint}>{selectedDate}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dateRow}>
          {availableDates.map((d) => (
            <TouchableOpacity
              key={d.iso}
              accessibilityRole="button"
              accessibilityLabel={`Select date ${d.label}`}
              accessibilityState={{ selected: selectedDate === d.iso }}
              style={[styles.dateChip, selectedDate === d.iso && styles.dateChipActive, { marginRight: 8 }]}
              onPress={() => router.setParams({ date: d.iso })}
            >
              <Text style={[styles.dateText, selectedDate === d.iso && styles.dateTextActive]}>
                {d.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Time Slot Grid */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionLabel, { color: colors.text }]}>Pick Time Slot</Text>
          {!effectiveAvailabilityLoading && !effectiveAvailabilityError ? (
            <Text style={styles.sectionHint}>
              {availableCount} of {TIME_SLOTS.length} open
            </Text>
          ) : null}
        </View>
        {effectiveAvailabilityLoading ? (
          <View style={{ marginBottom: 16 }}>
            <Skeleton lines={2} />
          </View>
        ) : effectiveAvailabilityError ? (
          <View style={styles.availabilityErrorCard} accessibilityRole="alert">
            <Text style={styles.availabilityErrorText}>{effectiveAvailabilityError}</Text>
            <Button
              label="Retry Availability"
              variant="outline"
              size="sm"
              accessibilityLabel="Retry loading availability"
              onPress={() => void loadBookedSlots()}
            />
          </View>
        ) : (
          <View style={styles.slotsGrid}>
            {TIME_SLOTS.map((time) => {
              const isBooked = effectiveBookedSlots.includes(time);
              const isSelected = slot === time;
              const isDisabled = effectiveAvailabilityLoading || Boolean(effectiveAvailabilityError) || isBooked;
              return (
                <TouchableOpacity
                  key={time}
                  accessibilityRole="button"
                  accessibilityLabel={`Time slot ${time}, ${isBooked ? 'booked' : 'available'}`}
                  accessibilityState={{ selected: isSelected, disabled: isDisabled }}
                  disabled={isDisabled}
                  style={[
                    styles.slotBtn,
                    isSelected && styles.slotActive,
                    isDisabled && styles.slotDisabled,
                  ]}
                  onPress={() => router.setParams({ time })}
                >
                  <Text
                    style={[
                      styles.slotTime,
                      { color: isDisabled ? colors.textMuted : colors.text },
                      isSelected && styles.slotActiveText,
                    ]}
                  >
                    {time}
                  </Text>
                  {isBooked ? (
                    <Ionicons name="close-circle" size={14} color={colors.danger} />
                  ) : isSelected ? (
                    <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Optional Booking Notes */}
        <Text style={[styles.sectionLabel, { color: colors.text, marginBottom: 8 }]}>
          Reservation Notes (Optional)
        </Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          maxLength={200}
          placeholder="e.g. 7v7 friendly match, need floodlights..."
          placeholderTextColor={colors.textMuted}
          style={styles.notesInput}
        />

        {/* Actions */}
        <View style={styles.actions}>
          <Button
            label={
              bookingInProgress
                ? 'Booking Ground...'
                : normalizeGroundPricing(ground).isPaid
                  ? `Reserve Paid Slot at ${slot}`
                  : `Book Free Slot at ${slot}`
            }
            variant="primary"
            size="md"
            disabled={
              bookingInProgress ||
              effectiveAvailabilityLoading ||
              Boolean(effectiveAvailabilityError) ||
              effectiveBookedSlots.includes(slot)
            }
            onPress={handleConfirmBooking}
          />
          <Button
            label={`Schedule Match at ${slot}`}
            variant="outline"
            size="md"
            onPress={goToMatchForm}
          />
          <Button
            label="Check Full Availability"
            variant="outline"
            size="sm"
            onPress={() =>
              router.push({
                pathname: '/groundavailabilitiescreen',
                params: { id: ground.id, date: selectedDate, time: slot },
              } as any)
            }
          />
        </View>

        {/* User's Active Bookings at this Ground */}
        {myBookings.length > 0 ? (
          <View style={{ paddingBottom: 32 }}>
            <Text style={[styles.sectionLabel, { color: colors.text, marginBottom: 8 }]}>
              Your Upcoming Bookings Here
            </Text>
            {myBookings.map((booking) => (
              <Card key={booking.id} style={styles.bookingCard}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                    {booking.date} · {booking.time_slot}
                  </Text>
                  {booking.notes ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                      {booking.notes}
                    </Text>
                  ) : null}
                </View>
                <Button
                  label="Cancel"
                  variant="outline"
                  size="sm"
                  loading={cancellingId === booking.id}
                  onPress={() => handleCancelBooking(booking)}
                />
              </Card>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
