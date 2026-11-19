import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, Button } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Slot = { time: string; available: boolean };

export default function GroundAvailabilityScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  date: { fontSize: 12, marginTop: 2 },
  container: { flex: 1, paddingHorizontal: 16 },
  slotRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: radii.md, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
  timeInfo: { flex: 1 },
  time: { fontSize: 14, fontWeight: 'bold' },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: colors.border },
}), [colors]);

  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; date?: string }>();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [defaultDate] = useState(() => new Date().toISOString().split('T')[0]);
  const date = params.date || defaultDate;

  useEffect(() => {
    void (async () => {
      let bookedTimes: string[] = [];
      try {
        const { data, error } = await supabase.rpc('get_booked_slots', {
          p_venue_id: params.id as string,
          p_date: date,
        });
        if (!error && Array.isArray(data)) {
          bookedTimes = data.map((b: { time_slot: string }) => b.time_slot);
        } else {
          const fallback = await supabase
            .from('ground_bookings')
            .select('time_slot')
            .eq('venue_id', params.id)
            .eq('date', date)
            .eq('status', 'confirmed');
          bookedTimes = (fallback.data ?? []).map((b) => b.time_slot);
        }
      } catch {
        bookedTimes = [];
      }
      
      const allSlots: Slot[] = ['06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'].map(time => ({
        time,
        available: !bookedTimes.includes(time),
      }));
      setSlots(allSlots);
      setLoading(false);
    })();
  }, [params.id, date]);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Check Ground Availability</Text>
      <Text style={[styles.date, { color: colors.textSecondary }]}>{date}</Text>
    </View>}>
      {loading ? (
        <View style={styles.container}>
          <ListSkeleton rows={4} />
        </View>
      ) : (
        <FlatList
          data={slots}
          keyExtractor={(item) => item.time}
          style={styles.container}
          showsVerticalScrollIndicator={false}
          renderItem={({ item: slot }) => (
            <TouchableOpacity
              key={slot.time}
              accessibilityRole="button"
              accessibilityLabel={`Time slot ${slot.time}, ${slot.available ? 'available' : 'booked'}`}
              accessibilityState={{ selected: selected === slot.time, disabled: !slot.available }}
              style={[styles.slotRow, { backgroundColor: slot.available ? colors.surface : colors.surface3 }, selected === slot.time && { borderColor: colors.primary, borderWidth: 2 }]}
              onPress={() => slot.available && setSelected(slot.time)}
            >
              <View style={styles.timeInfo}>
                <Text style={[styles.time, { color: slot.available ? colors.text : colors.textMuted }]}>{slot.time}</Text>
              </View>
              <Ionicons name={slot.available ? (selected === slot.time ? 'checkmark-circle' : 'ellipse-outline') : 'close-circle'} size={20} color={slot.available ? colors.success : colors.textMuted} />
            </TouchableOpacity>
          )}
          ListFooterComponent={
            selected ? (
              <View style={styles.footer}>
                <Button label={`Book ${selected}`} variant="primary" size="sm" onPress={() => router.dismissTo({ pathname: '/bookgroundscreen', params: { id: String(params.id), date, time: selected } })} />
              </View>
            ) : null
          }
        />
      )}
    </Screen>
  );
}

