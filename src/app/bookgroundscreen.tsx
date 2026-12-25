import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
  BackButton,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  RateLimitFeedback,
  Screen,
  Select,
  showConfirm,
  showToast,
  Skeleton,
  useToast,
} from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { type AvailableSlot, fetchAvailableSlots } from '@/lib/ground-availability';
import { addNepalCalendarDays, formatNepalDateLabel } from '@/lib/nepal-date';
import { useNepalTodayDate } from '@/hooks/use-nepal-today-date';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { cancelBookingRpc } from '@/lib/rpc';
import { decideGroundBooking, isPaidBookingEnabled } from '@/lib/launch-config';
import { useLanguage } from '@/lib/i18n';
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
  status: string;
  payment_status: string | null;
};

// Honest booking outcome labels. book_ground() returns a uuid only, and its
// branch is driven purely by the ground's is_paid flag:
//   paid  -> status 'pending_owner_approval', payment_status 'unpaid' (NOT in calendar yet)
//   free  -> status 'confirmed', payment_status 'not_required' (added to calendar)
// 'awaiting_payment' is a possible paid-flow state surfaced by owner/payment actions.
function bookingOutcome(
  status: string,
  paymentStatus: string | null,
): { label: string; variant: 'success' | 'warn' | 'info' | 'danger'; inSchedule: boolean } {
  switch (status) {
    case 'confirmed':
      return { label: 'Confirmed', variant: 'success', inSchedule: true };
    case 'pending_owner_approval':
      return { label: 'Pending owner approval', variant: 'warn', inSchedule: false };
    case 'awaiting_payment':
      return { label: paymentStatus === 'paid' ? 'Confirmed' : 'Awaiting payment', variant: 'warn', inSchedule: paymentStatus === 'paid' };
    case 'rejected':
      return { label: 'Rejected', variant: 'danger', inSchedule: false };
    case 'expired':
      return { label: 'Expired', variant: 'danger', inSchedule: false };
    case 'cancelled':
      return { label: 'Cancelled', variant: 'info', inSchedule: false };
    default:
      return { label: status, variant: 'info', inSchedule: false };
  }
}

export default function BookGroundScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const navigation = useAppNavigation();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string; date?: string; time?: string }>();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);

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

  // Available dates: full 90-day booking window [today, today + 90] in Asia/Kathmandu
  // matching the server-side book_ground / list_available_ground_slots SQL constraint.
  const todayNepal = useNepalTodayDate();
  const availableDates = useMemo(() => {
    const dates = [];
    for (let i = 0; i <= 90; i++) {
      const iso = addNepalCalendarDays(todayNepal, i);
      dates.push({
        iso,
        label:
          i === 0
            ? tx('Today', 'आज')
            : i === 1
              ? tx('Tomorrow', 'भोलि')
              : formatNepalDateLabel(iso),
      });
    }
    return dates;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayNepal, language]);

  const selectedDate =
    params.date && availableDates.some((d) => d.iso === params.date)
      ? params.date
      : availableDates[0].iso;
  const venueId = typeof params.id === 'string' ? params.id.trim() : '';
  const currentAvailabilityKey = `${venueId}:${selectedDate}`;
  const [serverSlots, setServerSlots] = useState<AvailableSlot[]>([]);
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
  // Server-authoritative slots only: an empty response (unverified ground, a date
  // outside the bookable window, or a fully-sold grid) renders no fake slots.
  const activeSlotItems: AvailableSlot[] = isAvailabilityStale ? [] : serverSlots;
  const slot =
    typeof params.time === 'string' && activeSlotItems.some((s) => s.time_slot === params.time)
      ? params.time
      : (activeSlotItems.find((s) => s.is_available)?.time_slot ?? '');
  const selectedSlotInfo = activeSlotItems.find((s) => s.time_slot === slot) ?? null;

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
        dateRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
        datePickerWrap: { marginBottom: 16 },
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
        dropdownRow: { flexDirection: 'row', gap: 12, paddingVertical: 2, paddingRight: 4 },
        dropdownItem: { width: 160, marginBottom: 0 },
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
      const { data, error } = await supabase
        .from('ground_bookings')
        .select('id, date, time_slot, notes, status, payment_status')
        .eq('venue_id', venueId)
        .eq('user_id', user.id)
        .in('status', ['confirmed', 'pending_owner_approval', 'awaiting_payment'])
        .gte('date', todayNepal)
        .order('date', { ascending: true })
        .order('time_slot', { ascending: true })
        .limit(10);
      if (!isMountedRef.current) return;
      if (error) {
        // Surface instead of silently rendering an empty list (which reads as "no bookings").
        toast.error(friendlyError(error), tx('Could not load your bookings', 'तपाईंका बुकिङहरू लोड गर्न सकिएन'));
        return;
      }
      setMyBookings((data ?? []) as MyBooking[]);
    } catch (cause) {
      if (isMountedRef.current) toast.error(friendlyError(cause), tx('Could not load your bookings', 'तपाईंका बुकिङहरू लोड गर्न सकिएन'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venueId, todayNepal, toast, language]);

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

  // Load server-generated slots & overlap-aware availability for selected date
  const loadBookedSlots = useCallback(async () => {
    const requestId = ++availabilityRequestIdRef.current;
    const requestKey = `${venueId}:${selectedDate}`;

    setAvailabilityLoading(true);
    setAvailabilityError(null);
    setServerSlots([]);
    setBookedSlots([]);

    const result = await fetchAvailableSlots(venueId || undefined, selectedDate);
    if (!isMountedRef.current || requestId !== availabilityRequestIdRef.current) {
      return;
    }

    if (result.ok) {
      setServerSlots(result.slots);
      setBookedSlots(result.slots.filter((s) => !s.is_available).map((s) => s.time_slot));
      setAvailabilityError(null);
    } else {
      setServerSlots([]);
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
      !slot ||
      bookingInProgress ||
      effectiveAvailabilityLoading ||
      effectiveAvailabilityError ||
      effectiveBookedSlots.includes(slot)
    ) {
      return;
    }
    if (rateLimit.isRateLimited) {
      showToast.info(
        tx(
          `Please wait ${rateLimit.formatRemainingTime()} before attempting another booking.`,
          `अर्को बुकिङ प्रयास गर्नुअघि ${rateLimit.formatRemainingTime()} पर्खनुहोस्।`,
        ),
        tx('Action Temporarily Limited', 'कार्य अस्थायी रूपमा सीमित'),
      );
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      showToast.info(
        tx('Please sign in to complete ground bookings.', 'बुकिङ पूरा गर्न कृपया साइन इन गर्नुहोस्।'),
        tx('Sign in required', 'साइन इन आवश्यक'),
      );
      return;
    }

    // G-02 launch control: paid ground booking is disabled until a real payment
    // gateway ships, so the app never submits a booking that promises a payment
    // it cannot take. Free/public grounds continue to book normally.
    const paidGround = normalizeGroundPricing(ground).isPaid;
    if (!decideGroundBooking(paidGround).allowed) {
      toast.info(
        tx(
          `Paid grounds can't be booked in the app yet — contact ${ground.name} directly.`,
          `सुल्क भएको मैदान अहिले एपमा बुक गर्न मिल्दैन — सिधै ${ground.name} सँग सम्पर्क गर्नुहोस्।`,
        ),
        tx('Paid booking unavailable', 'सुल्क बुकिङ उपलब्ध छैन'),
      );
      return;
    }

    setBookingInProgress(true);
    try {
      const trimmedNotes = notes.trim();
      const { data: bookingId, error: bookingError } = await supabase.rpc('book_ground', {
        p_ground_id: ground.id,
        p_date: selectedDate,
        p_time_slot: slot,
        p_notes: trimmedNotes || `Direct turf reservation at ${ground.name}`,
      });

      if (bookingError) {
        throw bookingError;
      }
      if (!bookingId) {
        throw new Error(tx('The booking could not be completed. Please try again.', 'बुकिङ पूरा गर्न सकिएन। फेरि प्रयास गर्नुहोस्।'));
      }

      setNotes('');
      // book_ground() returns only a uuid; derive the honest outcome from the
      // ground's is_paid flag (paidGround, computed above), which is exactly
      // what the RPC branches on.
      if (paidGround) {
        toast.warn(
          tx(
            `Request sent to the owner of ${ground.name} for ${selectedDate} at ${slot}. Awaiting approval & payment.`,
            `${ground.name} को मालिकलाई ${selectedDate} ${slot} को अनुरोध पठाइयो। स्वीकृति र भुक्तानी बाँकी छ।`,
          ),
          tx('Booking Requested', 'बुकिङ अनुरोध'),
        );
        const ok = await showConfirm({
          title: tx('Booking Requested', 'बुकिङ अनुरोध'),
          message: tx(
            `Your request for ${ground.name} on ${selectedDate} at ${slot} is pending owner approval and is unpaid until confirmed. It is not yet added to your calendar.`,
            `${ground.name} मा ${selectedDate} ${slot} को अनुरोध मालिकको स्वीकृति बाँकी छ र पुष्टि नभएसम्म भुक्तानी बाँकी छ। यो अहिले तपाईंको पात्रोमा थपिएको छैन।`,
          ),
          confirmText: tx('View my requests', 'अनुरोधहरू हेर्नुहोस्'),
          cancelText: tx('Done', 'भयो'),
        });
        if (ok) router.push('/groundownerportalscreen');
      } else {
        toast.success(
          tx(
            `Reservation at ${ground.name} for ${selectedDate} at ${slot} confirmed!`,
            `${ground.name} मा ${selectedDate} ${slot} को बुकिङ पुष्टि भयो!`,
          ),
          tx('Booking Confirmed', 'बुकिङ पुष्टि'),
        );
        const ok = await showConfirm({
          title: tx('Booking Confirmed!', 'बुकिङ पुष्टि भयो!'),
          message: tx(
            `Your reservation at ${ground.name} for ${selectedDate} at ${slot} is confirmed and recorded in your schedule.`,
            `${ground.name} मा ${selectedDate} ${slot} को बुकिङ पुष्टि भई तपाईंको तालिकामा दर्ता भएको छ।`,
          ),
          confirmText: tx('View Calendar', 'पात्रो हेर्नुहोस्'),
          cancelText: tx('Done', 'भयो'),
        });
        if (ok) router.push('/calendarscreen');
      }
      await Promise.all([loadBookedSlots(), loadMyBookings()]);
    } catch (err) {
      rateLimit.checkAndHandleError(err);
      const errMsg = friendlyError(err);
      toast.error(errMsg, tx('Booking Error', 'बुकिङ त्रुटि'));
      void loadBookedSlots();
    } finally {
      if (isMountedRef.current) setBookingInProgress(false);
    }
  };

  const handleCancelBooking = async (booking: MyBooking) => {
    const ok = await showConfirm({
      title: tx('Cancel reservation?', 'बुकिङ रद्द गर्ने?'),
      message: tx(
        `Cancel your ${booking.date} at ${booking.time_slot} reservation?`,
        `तपाईंको ${booking.date} ${booking.time_slot} को बुकिङ रद्द गर्ने?`,
      ),
      confirmText: tx('Cancel Booking', 'बुकिङ रद्द'),
      cancelText: tx('Keep', 'राख्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setCancellingId(booking.id);
    try {
      const { error } = await cancelBookingRpc(booking.id);
      if (error) throw error;
      toast.success(tx('Reservation cancelled.', 'बुकिङ रद्द गरियो।'));
      await Promise.all([loadBookedSlots(), loadMyBookings()]);
    } catch (err) {
      toast.error(friendlyError(err), tx('Cancel Failed', 'रद्द असफल'));
    } finally {
      if (isMountedRef.current) setCancellingId(null);
    }
  };

  const goToMatchForm = () => {
    if (!ground || !slot) return;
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
      <BackButton fallback="/(tabs)/home" />
      <Text style={[styles.title, { color: colors.text }]}>{tx('Book Ground', 'मैदान बुक गर्नुहोस्')}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={tx('Open venues list', 'स्थलहरूको सूची खोल्नुहोस्')}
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
            title={tx('Could not load ground', 'मैदान लोड गर्न सकिएन')}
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
      <Screen header={header} scroll={false}>
        <ScrollView
          style={styles.container}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.accent} />}
        >
          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.sectionLabel, { color: colors.text }]}>{tx('Select a Ground to Book', 'बुक गर्न मैदान छान्नुहोस्')}</Text>
            <Text style={styles.sectionHint}>{tx('Choose a public free ground or private paid venue below.', 'तल सार्वजनिक निःशुल्क वा निजी सुल्क भएको मैदान रोज्नुहोस्।')}</Text>
          </View>
          {pickerGrounds.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
              <Select
                label={tx('Ground', 'मैदान')}
                style={styles.dropdownItem}
                value={null}
                options={pickerGrounds.map((g) => ({
                  value: g.id,
                  label: g.name,
                  sublabel: `${g.area_label || tx('Nepal', 'नेपाल')} · ${formatGroundPriceBadge(g)}${g.verified ? ` · ${tx('Verified', 'प्रमाणित')}` : ''}`,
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
              subtitle={tx('Browse the map or venues directory to find a ground.', 'मैदान खोज्न नक्सा वा स्थल निर्देशिका हेर्नुहोस्।')}
            />
          )}
          <View style={{ paddingBottom: 32, marginTop: 8 }}>
            <Button label={tx('Browse All Venues', 'सबै स्थलहरू हेर्नुहोस्')} variant="outline" size="md" onPress={() => router.replace('/findvenuescreen')} />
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
            title={tx('Ground not found', 'मैदान भेटिएन')}
            subtitle={tx('Select a verified ground from Venues to check slots and book.', 'स्लट हेर्न र बुक गर्न स्थलहरूबाट प्रमाणित मैदान छान्नुहोस्।')}
          />
          <View style={{ marginTop: 16, gap: 10 }}>
            <Button label={tx('Browse Venues', 'स्थलहरू हेर्नुहोस्')} variant="primary" size="md" onPress={() => router.replace('/findvenuescreen')} />
            <Button label={tx('Go Back', 'पछाडि जानुहोस्')} variant="outline" size="md" onPress={() => navigation.goBack('/(tabs)/home')} />
          </View>
        </View>
      </Screen>
    );
  }

  const isPaidGround = normalizeGroundPricing(ground).isPaid;
  const paidBookingBlocked = isPaidGround && !isPaidBookingEnabled();
  const availableCount = activeSlotItems.filter((s) => s.is_available).length;

  return (
    <Screen header={header} scroll={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.accent} />}
      >
        <RateLimitFeedback
          isRateLimited={rateLimit.isRateLimited}
          remainingSeconds={rateLimit.remainingSeconds}
          message={tx('Ground booking requests are temporarily rate-limited. Please wait ', 'मैदान बुकिङ अनुरोधहरू अस्थायी रूपमा सीमित छन्। कृपया पर्खनुहोस् ')}
        />
        <Card style={styles.venueCard}>
          <View style={styles.headRow}>
            <Text style={styles.venueName}>{ground.name}</Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {ground.verified ? <Pill label={tx('Verified', 'प्रमाणित')} variant="success" /> : null}
              <Pill
                label={formatGroundPriceBadge(ground)}
                variant={normalizeGroundPricing(ground).isPaid ? 'warn' : 'success'}
              />
            </View>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={14} color={colors.textSecondary} />
            <Text style={styles.metaText}>{ground.area_label || tx('Nepal', 'नेपाल')}</Text>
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
                accessibilityLabel={tx('Track ground live on map', 'नक्सामा मैदान प्रत्यक्ष ट्र्याक गर्नुहोस्')}
                style={[styles.locBtn, styles.locBtnPrimary]}
                onPress={() =>
                  router.push({
                    pathname: '/mapviewscreen',
                    params: { groundId: ground.id, mode: 'grounds', track: '1' },
                  })
                }
              >
                <Ionicons name="navigate-circle-outline" size={15} color={colors.primary} />
                <Text style={[styles.locBtnText, styles.locBtnTextPrimary]}>{tx('Track Live', 'प्रत्यक्ष ट्र्याक')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Open directions in maps', 'नक्सामा मार्गनिर्देशन खोल्नुहोस्')}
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
                <Text style={styles.locBtnText}>{tx('Directions', 'मार्गनिर्देशन')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Share ground location', 'मैदानको स्थान सेयर गर्नुहोस्')}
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
                    if (res.copied) toast.success(tx('Location link copied to clipboard!', 'स्थान लिंक क्लिपबोर्डमा प्रतिलिपि भयो!'));
                    else if (res.shared) toast.success(tx('Ground location shared!', 'मैदानको स्थान सेयर भयो!'));
                  })
                }
              >
                <Ionicons name="share-social-outline" size={15} color={colors.text} />
                <Text style={styles.locBtnText}>{tx('Share', 'सेयर')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Copy ground map link', 'मैदानको नक्सा लिंक प्रतिलिपि गर्नुहोस्')}
                style={styles.locBtn}
                onPress={() =>
                  void copyGroundLocationLink({
                    name: ground.name,
                    area_label: ground.area_label,
                    lat: ground.lat as number,
                    lng: ground.lng as number,
                  }).then(() => toast.success(tx('Map link copied!', 'नक्सा लिंक प्रतिलिपि भयो!')))
                }
              >
                <Ionicons name="copy-outline" size={14} color={colors.text} />
                <Text style={styles.locBtnText}>{tx('Copy Link', 'लिंक प्रतिलिपि')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </Card>

        {/* Date Selector (90-day Asia/Kathmandu booking window) */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionLabel, { color: colors.text }]}>{tx('Select Date', 'मिति छान्नुहोस्')}</Text>
          <Text style={styles.sectionHint}>{selectedDate} · {tx('Up to 90 days', '९० दिनसम्म')}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dateRow}>
          {(() => {
            const quickDates = availableDates.slice(0, 14);
            const selectedItem = availableDates.find((d) => d.iso === selectedDate);
            const visibleChips =
              selectedItem && !quickDates.some((d) => d.iso === selectedItem.iso)
                ? [...quickDates, selectedItem]
                : quickDates;
            return visibleChips.map((d) => (
              <TouchableOpacity
                key={d.iso}
                accessibilityRole="button"
                accessibilityLabel={tx(`Select date ${d.label}`, `मिति ${d.label} छान्नुहोस्`)}
                accessibilityState={{ selected: selectedDate === d.iso }}
                style={[styles.dateChip, selectedDate === d.iso && styles.dateChipActive, { marginRight: 8 }]}
                onPress={() => router.setParams({ date: d.iso })}
              >
                <Text style={[styles.dateText, selectedDate === d.iso && styles.dateTextActive]}>
                  {d.label}
                </Text>
              </TouchableOpacity>
            ));
          })()}
        </ScrollView>
        <View style={styles.datePickerWrap}>
          <Select
            label={tx('Browse all 90 days', '९० दिनको मिति छान्नुहोस्')}
            value={selectedDate}
            options={availableDates.map((d) => ({
              value: d.iso,
              label: d.label,
              sublabel: d.iso,
              icon: 'calendar-outline',
            }))}
            onChange={(v) => router.setParams({ date: v })}
            placeholder={tx('Pick any date within 90 days', '९० दिनभित्रको मिति छान्नुहोस्')}
            searchable
          />
        </View>

        {/* Time Slot Grid */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionLabel, { color: colors.text }]}>{tx('Pick Time Slot', 'समय खण्ड रोज्नुहोस्')}</Text>
          {!effectiveAvailabilityLoading && !effectiveAvailabilityError ? (
            <Text style={styles.sectionHint}>
              {selectedSlotInfo && selectedSlotInfo.end_time
                ? tx(
                    `${availableCount} of ${activeSlotItems.length} open · ${selectedSlotInfo.duration_minutes}m${isPaidGround && selectedSlotInfo.amount_npr > 0 ? ` · NPR ${selectedSlotInfo.amount_npr}` : ''}`,
                    `${activeSlotItems.length} मध्ये ${availableCount} खाली · ${selectedSlotInfo.duration_minutes} मि${isPaidGround && selectedSlotInfo.amount_npr > 0 ? ` · रु. ${selectedSlotInfo.amount_npr}` : ''}`,
                  )
                : tx(`${availableCount} of ${activeSlotItems.length} open`, `${activeSlotItems.length} मध्ये ${availableCount} खाली`)}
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
              label={tx('Retry Availability', 'उपलब्धता फेरि जाँच्नुहोस्')}
              variant="outline"
              size="sm"
              accessibilityLabel={tx('Retry loading availability', 'उपलब्धता फेरि लोड गर्नुहोस्')}
              onPress={() => void loadBookedSlots()}
            />
          </View>
        ) : activeSlotItems.length === 0 ? (
          <Text style={[styles.sectionHint, { marginBottom: 16 }]}>
            {tx('No bookable slots for this date.', 'यस मितिमा बुक गर्न मिल्ने स्लट छैन।')}
          </Text>
        ) : (
          <View style={styles.slotsGrid}>
            {activeSlotItems.map((item) => {
              const time = item.time_slot;
              const isBooked = !item.is_available;
              const isSelected = slot === time;
              const isBlocked = isBooked;
              const isDisabled = effectiveAvailabilityLoading || Boolean(effectiveAvailabilityError) || isBlocked;
              const rangeLabel = item.end_time ? `${item.start_time}–${item.end_time}` : time;
              return (
                <TouchableOpacity
                  key={time}
                  accessibilityRole="button"
                  accessibilityLabel={tx(
                    `Time slot ${rangeLabel}, ${isBlocked ? 'unavailable' : 'available'}${isPaidGround && item.amount_npr > 0 ? `, NPR ${item.amount_npr}` : ''}`,
                    `समय खण्ड ${rangeLabel}, ${isBlocked ? 'अनुपलब्ध' : 'खाली'}${isPaidGround && item.amount_npr > 0 ? `, रु. ${item.amount_npr}` : ''}`,
                  )}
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
                    {rangeLabel}
                  </Text>
                  {isSelected ? (
                    <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
                  ) : isBlocked ? (
                    <Ionicons name="close-circle" size={14} color={colors.danger} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Optional Booking Notes */}
        <Text style={[styles.sectionLabel, { color: colors.text, marginBottom: 8 }]}>
          {tx('Reservation Notes (Optional)', 'बुकिङ टिप्पणी (ऐच्छिक)')}
        </Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          maxLength={200}
          placeholder={tx('e.g. 7v7 friendly match, need floodlights...', 'जस्तै: ७v७ मैत्रीपूर्ण खेल, फ्लडलाइट चाहिन्छ...')}
          placeholderTextColor={colors.textMuted}
          style={styles.notesInput}
        />

        {/* Actions */}
        <View style={styles.actions}>
          <Button
            label={
              bookingInProgress
                ? tx('Booking Ground...', 'मैदान बुक हुँदैछ...')
                : !slot
                  ? tx('No slots available', 'स्लट उपलब्ध छैन')
                  : paidBookingBlocked
                    ? tx('Paid booking unavailable', 'सुल्क बुकिङ उपलब्ध छैन')
                    : isPaidGround
                      ? tx(`Reserve Paid Slot at ${slot}`, `${slot} बजेको सुल्क स्लट सुरक्षित गर्नुहोस्`)
                      : tx(`Book Free Slot at ${slot}`, `${slot} बजेको निःशुल्क स्लट बुक गर्नुहोस्`)
            }
            variant="primary"
            size="md"
            disabled={
              bookingInProgress ||
              !slot ||
              effectiveAvailabilityLoading ||
              Boolean(effectiveAvailabilityError) ||
              (isPaidGround && effectiveBookedSlots.includes(slot))
            }
            onPress={handleConfirmBooking}
          />
          <Button
            label={slot ? tx(`Schedule Match at ${slot}`, `${slot} बजे खेल तालिका`) : tx('Schedule Match', 'खेल तालिका')}
            variant="outline"
            size="md"
            disabled={!slot}
            onPress={goToMatchForm}
          />
          <Button
            label={tx('Check Full Availability', 'पूर्ण उपलब्धता हेर्नुहोस्')}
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
              {tx('Your Upcoming Bookings Here', 'यहाँ तपाईंका आउने बुकिङहरू')}
            </Text>
            {myBookings.map((booking) => (
              <Card key={booking.id} style={styles.bookingCard}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                      {booking.date} · {booking.time_slot}
                    </Text>
                    {(() => {
                      const outcome = bookingOutcome(booking.status, booking.payment_status);
                      const label =
                        booking.status === 'confirmed'
                          ? tx('Confirmed', 'पुष्टि')
                          : booking.status === 'pending_owner_approval'
                            ? tx('Pending owner approval', 'मालिकको स्वीकृति बाँकी')
                            : booking.status === 'awaiting_payment'
                              ? tx('Awaiting payment', 'भुक्तानी बाँकी')
                              : outcome.label;
                      return <Pill label={label} variant={outcome.variant} />;
                    })()}
                  </View>
                  {booking.notes ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                      {booking.notes}
                    </Text>
                  ) : null}
                </View>
                <Button
                  label={booking.status === 'confirmed' ? tx('Cancel', 'रद्द') : tx('Cancel request', 'अनुरोध रद्द')}
                  variant="outline"
                  size="sm"
                  loading={cancellingId === booking.id}
                  onPress={() => void handleCancelBooking(booking)}
                />
              </Card>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
