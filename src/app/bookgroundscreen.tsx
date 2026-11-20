import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, Card, Button, Pill, Skeleton, useToast, RateLimitFeedback } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { useRateLimit } from '@/hooks/use-rate-limit';

type Ground = { id: string; name: string; area_label: string | null; verified: boolean };

function localDateString(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function BookGroundScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string; date?: string; time?: string }>();

  const [ground, setGround] = useState<Ground | null>(null);
  const [loading, setLoading] = useState(true);
  const [bookingInProgress, setBookingInProgress] = useState(false);
  const rateLimit = useRateLimit({ actionKey: 'book_ground', defaultCooldownSeconds: 60 });

  // Available dates: next 5 days
  const availableDates = useMemo(() => {
    const dates = [];
    for (let i = 0; i < 5; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      dates.push({
        iso: d.toISOString().split('T')[0],
        label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
      });
    }
    return dates;
  }, []);

  const selectedDate = params.date || availableDates[0].iso;
  const slot = params.time || '17:00';
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);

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
        venueCard: { padding: 16, marginBottom: 16 },
        headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
        sectionLabel: { fontSize: 14, fontWeight: 'bold', marginBottom: 8 },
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
        dateTextActive: { color: colors.background, fontWeight: 'bold' },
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
        actions: { gap: 10, paddingBottom: 40 },
      }),
    [colors]
  );

  const timeSlots = ['06:00', '07:00', '08:00', '09:00', '10:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'];

  // Load ground details
  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('grounds')
        .select('*')
        .eq('id', String(params.id ?? ''))
        .maybeSingle();
      if (data) setGround(data as Ground);
      setLoading(false);
    })();
  }, [params.id]);

  // Load booked slots for selected date
  const loadBookedSlots = async () => {
    if (!params.id) return;
    try {
      const { data, error } = await supabase.rpc('get_booked_slots', {
        p_venue_id: params.id as string,
        p_date: selectedDate,
      });
      if (!error && Array.isArray(data)) {
        setBookedSlots(data.map((b: { time_slot: string }) => b.time_slot));
        return;
      }
      const fallback = await supabase
        .from('ground_bookings')
        .select('time_slot')
        .eq('venue_id', params.id)
        .eq('date', selectedDate)
        .eq('status', 'confirmed');
      setBookedSlots(fallback.data ? fallback.data.map((b) => b.time_slot) : []);
    } catch {
      setBookedSlots([]);
    }
  };

  useEffect(() => {
    let active = true;
    if (!params.id) return;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('get_booked_slots', {
          p_venue_id: params.id as string,
          p_date: selectedDate,
        });
        if (!active) return;
        if (!error && Array.isArray(data)) {
          setBookedSlots(data.map((b: { time_slot: string }) => b.time_slot));
          return;
        }
        const fallback = await supabase
          .from('ground_bookings')
          .select('time_slot')
          .eq('venue_id', params.id)
          .eq('date', selectedDate)
          .eq('status', 'confirmed');
        if (!active) return;
        setBookedSlots(fallback.data ? fallback.data.map((b) => b.time_slot) : []);
      } catch {
        if (active) setBookedSlots([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.id, selectedDate]);

  // Atomic Booking RPC Action
  const handleConfirmBooking = async () => {
    if (!ground || bookingInProgress) return;
    if (rateLimit.isRateLimited) {
      Alert.alert('Action Temporarily Limited', `Please wait ${rateLimit.formatRemainingTime()} before attempting another booking.`);
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in to complete ground bookings.');
      return;
    }

    setBookingInProgress(true);
    try {
      // Call atomic booking RPC with double-booking prevention & calendar integration
      const { error: bookingError } = await supabase.rpc('book_ground', {
        p_ground_id: ground.id,
        p_date: selectedDate,
        p_time_slot: slot,
        p_notes: `Direct turf reservation at ${ground.name}`,
      });

      if (bookingError) {
        throw bookingError;
      }

      toast.success(
        `Reservation at ${ground.name} for ${selectedDate} at ${slot} confirmed!`,
        'Booking Confirmed'
      );
      Alert.alert(
        'Booking Confirmed!',
        `Your reservation at ${ground.name} for ${selectedDate} at ${slot} is confirmed and recorded in your schedule.`,
        [
          { text: 'View Calendar', onPress: () => router.push('/calendarscreen') },
          { text: 'Done', onPress: () => router.back() },
        ]
      );
      void loadBookedSlots();
    } catch (err) {
      rateLimit.checkAndHandleError(err);
      const errMsg = friendlyError(err);
      toast.error(errMsg, 'Booking Error');
      Alert.alert('Booking Error', errMsg);
      void loadBookedSlots();
    } finally {
      setBookingInProgress(false);
    }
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

  if (loading) {
    return (
      <Screen>
        <View style={{ padding: 16 }}>
          <Skeleton lines={3} />
        </View>
      </Screen>
    );
  }

  if (!ground) {
    return (
      <Screen>
        <Text style={{ color: colors.textMuted, padding: 16 }}>Ground not found</Text>
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: colors.text }]}>Book Ground</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close ground booking" onPress={() => router.back()}>
            <Ionicons name="close" size={22} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        <RateLimitFeedback
          isRateLimited={rateLimit.isRateLimited}
          remainingSeconds={rateLimit.remainingSeconds}
          message="Ground booking requests are temporarily rate-limited. Please wait "
        />
        <Card style={styles.venueCard}>
          <View style={styles.headRow}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: 'bold' }}>{ground.name}</Text>
            {ground.verified ? <Pill label="Verified" variant="success" /> : null}
          </View>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
            {ground.area_label || 'Nepal'}
          </Text>
        </Card>

        {/* Date Selector */}
        <Text style={[styles.sectionLabel, { color: colors.text }]}>Select Date</Text>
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
        <Text style={[styles.sectionLabel, { color: colors.text }]}>Pick Time Slot</Text>
        <View style={styles.slotsGrid}>
          {timeSlots.map((time) => {
            const isBooked = bookedSlots.includes(time);
            const isSelected = slot === time;
            return (
              <TouchableOpacity
                key={time}
                accessibilityRole="button"
                accessibilityLabel={`Time slot ${time}, ${isBooked ? 'booked' : 'available'}`}
                accessibilityState={{ selected: isSelected, disabled: isBooked }}
                disabled={isBooked}
                style={[
                  styles.slotBtn,
                  isSelected && styles.slotActive,
                  isBooked && styles.slotDisabled,
                ]}
                onPress={() => router.setParams({ time })}
              >
                <Text
                  style={[
                    styles.slotTime,
                    { color: isBooked ? colors.textMuted : colors.text },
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

        {/* Actions */}
        <View style={styles.actions}>
          <Button
            label={bookingInProgress ? 'Booking Ground...' : `Reserve Ground at ${slot}`}
            variant="primary"
            size="md"
            disabled={bookingInProgress || bookedSlots.includes(slot)}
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
                params: { id: String(params.id ?? ''), date: selectedDate, time: slot },
              } as any)
            }
          />
        </View>
      </ScrollView>
    </Screen>
  );
}
