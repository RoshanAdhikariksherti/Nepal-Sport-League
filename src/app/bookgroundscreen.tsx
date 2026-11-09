import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, Card, Button, Pill, Skeleton, useToast } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';

type Ground = { id: string; name: string; area_label: string | null; verified: boolean };

export default function BookGroundScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ id?: string; time?: string }>();

  const [ground, setGround] = useState<Ground | null>(null);
  const [loading, setLoading] = useState(true);
  const [bookingInProgress, setBookingInProgress] = useState(false);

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

  const [selectedDate, setSelectedDate] = useState(availableDates[0].iso);
  const [slot, setSlot] = useState(params.time || '17:00');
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
      const { data } = await supabase
        .from('ground_bookings')
        .select('time_slot')
        .eq('venue_id', params.id)
        .eq('date', selectedDate)
        .eq('status', 'confirmed');
      setBookedSlots(data ? data.map((b) => b.time_slot) : []);
    } catch {
      setBookedSlots([]);
    }
  };

  useEffect(() => {
    let active = true;
    if (!params.id) return;
    void supabase
      .from('ground_bookings')
      .select('time_slot')
      .eq('venue_id', params.id)
      .eq('date', selectedDate)
      .eq('status', 'confirmed')
      .then(
        ({ data }) => {
          if (!active) return;
          setBookedSlots(data ? data.map((b) => b.time_slot) : []);
        },
        () => {
          if (active) setBookedSlots([]);
        }
      );
    return () => {
      active = false;
    };
  }, [params.id, selectedDate]);

  // Direct Booking Write Action
  const handleConfirmBooking = async () => {
    if (!ground || bookingInProgress) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in to complete ground bookings.');
      return;
    }

    setBookingInProgress(true);
    try {
      // 1. Insert into ground_bookings
      const { error: bookingError } = await supabase.from('ground_bookings').insert({
        venue_id: ground.id,
        user_id: user.id,
        date: selectedDate,
        time_slot: slot,
        status: 'confirmed',
        notes: `Direct turf reservation at ${ground.name}`,
      });

      if (bookingError) throw bookingError;

      // 2. Also record in calendar_events so it appears on the in-app calendar.
      // The slot is a local wall-clock time, so build a local Date: appending "Z"
      // stored a UTC instant and shifted the event for Nepal (UTC+5:45).
      const eventDate = new Date(`${selectedDate}T${slot}:00`).toISOString();
      const { error: calendarError } = await supabase.from('calendar_events').insert({
        user_id: user.id,
        title: `Ground Booking: ${ground.name} (${slot})`,
        date: eventDate,
        type: 'training',
        details: { venue_id: ground.id, slot, ground_name: ground.name },
      });

      // The booking itself succeeded; report the calendar outcome honestly instead of
      // always claiming it was added.
      toast.success(
        `Reservation at ${ground.name} for ${selectedDate} at ${slot} confirmed!`,
        'Booking Confirmed'
      );
      Alert.alert(
        'Booking Confirmed!',
        calendarError
          ? `Your reservation at ${ground.name} for ${selectedDate} at ${slot} is confirmed. It could not be added to your calendar.`
          : `Your reservation at ${ground.name} for ${selectedDate} at ${slot} is confirmed. It has also been added to your calendar.`,
        [
          ...(calendarError ? [] : [{ text: 'View Calendar', onPress: () => router.push('/calendarscreen') }]),
          { text: 'Done', onPress: () => router.back() },
        ]
      );
      void loadBookedSlots();
    } catch (err) {
      const errMsg = friendlyError(err);
      toast.error(errMsg, 'Booking Error');
      Alert.alert('Booking Error', errMsg);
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
          <Text style={[styles.title, { color: colors.text }]}>Book Ground</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => router.back()}>
            <Ionicons name="close" size={22} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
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
              style={[styles.dateChip, selectedDate === d.iso && styles.dateChipActive, { marginRight: 8 }]}
              onPress={() => setSelectedDate(d.iso)}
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
                disabled={isBooked}
                style={[
                  styles.slotBtn,
                  isSelected && styles.slotActive,
                  isBooked && styles.slotDisabled,
                ]}
                onPress={() => setSlot(time)}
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
                params: { id: String(params.id ?? '') },
              } as any)
            }
          />
        </View>
      </ScrollView>
    </Screen>
  );
}
