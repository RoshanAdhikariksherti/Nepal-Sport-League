import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { supabase } from '@/lib/supabase';
import { Screen } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';

type CalendarEvent = { id: string; title: string; date: string; type?: string; event_type?: string };

export default function CalendarScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: 'bold' },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  month: { fontSize: 12, marginTop: 2 },
  navBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, paddingHorizontal: 16 },
  daysHeader: { flexDirection: 'row', marginBottom: 6 },
  dayLabel: { flex: 1, textAlign: 'center', fontSize: 10, fontWeight: 'bold' },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 },
  emptyDay: { width: '14.28%', aspectRatio: 1 },
  dayCell: { width: '14.28%', aspectRatio: 1, justifyContent: 'center', alignItems: 'center', position: 'relative' },
  dayNum: { fontSize: 13 },
  today: { fontWeight: 'bold' },
  todayBg: { position: 'absolute', width: 28, height: 28, borderRadius: 14, borderWidth: 2 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.primary, position: 'absolute', bottom: 4 },
  eventsList: { marginTop: 12 },
  eventsTitle: { fontSize: 14 },
  eventRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  eventDot: { width: 8, height: 8, borderRadius: 4 },
  eventInfo: { flex: 1 },
  eventTitle: { fontSize: 13 },
  eventDate: { fontSize: 11, marginTop: 2 },
  emptyText: { color: colors.textMuted, textAlign: 'center', paddingVertical: 32 },
  errorText: { color: colors.danger, textAlign: 'center', paddingVertical: 16 },
}), [colors]);

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentDate, setCurrentDate] = useState(new Date());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error: fetchErr } = await supabase
          .from('calendar_events')
          .select('*')
          .order('date', { ascending: true })
          .limit(50);
        
        if (!active) return;
        if (fetchErr) throw fetchErr;
        setEvents((data as CalendarEvent[]) || []);
      } catch (err) {
        if (!active) return;
        console.error('Calendar load error:', err);
        setError(friendlyError(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const monthName = currentDate.toLocaleString('default', { month: 'long' });
  
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
  const todayDate = today.getDate();

  const navigateMonth = (direction: number) => {
    setCurrentDate(new Date(year, month + direction, 1));
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  const eventsOnDay = (day: number) =>
    events.filter(e => {
      const d = new Date(e.date);
      return d.getDate() === day && d.getMonth() === month && d.getFullYear() === year;
    });

  const selectedMonthEvents = events.filter(e => {
    const d = new Date(e.date);
    return d.getMonth() === month && d.getFullYear() === year;
  }).slice(0, 10);

  return (
    <Screen header={<View style={styles.header}>
      <View>
        <Text style={[styles.title, { color: colors.text }]}>Calendar</Text>
        <Text style={[styles.month, { color: colors.textSecondary }]}>{monthName} {year}</Text>
      </View>
      <View style={styles.monthRow}>
        <TouchableOpacity 
          style={styles.navBtn}
          onPress={() => navigateMonth(-1)}
          accessibilityLabel="Previous month"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>
        {!(isCurrentMonth) && (
          <TouchableOpacity 
            style={styles.navBtn}
            onPress={goToToday}
            accessibilityLabel="Go to today"
          >
            <Ionicons name="today-outline" size={20} color={colors.text} />
          </TouchableOpacity>
        )}
        <TouchableOpacity 
          style={styles.navBtn}
          onPress={() => navigateMonth(1)}
          accessibilityLabel="Next month"
        >
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>Loading events...</Text>
        ) : error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : (
          <>
            <View style={styles.daysHeader}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => (
                <Text key={d} style={[styles.dayLabel, { color: colors.textMuted }]}>{d}</Text>
              ))}
            </View>
            <View style={styles.daysGrid}>
              {Array.from({ length: firstDay }).map((_, i) => <View key={`empty-${i}`} style={styles.emptyDay} />)}
              {days.map((day) => {
                const dayEvents = eventsOnDay(day);
                const isToday = isCurrentMonth && day === todayDate;
                return (
                  <View key={day} style={styles.dayCell}>
                    <Text style={[styles.dayNum, { color: colors.text, ...(isToday ? styles.today : {}) }]}>{day}</Text>
                    {isToday && <View style={[styles.todayBg, { borderColor: colors.primary }]} />}
                    {dayEvents.length > 0 && <View style={styles.dot} />}
                  </View>
                );
              })}
            </View>
            
            {selectedMonthEvents.length > 0 ? (
              <View style={styles.eventsList}>
                <Text style={[styles.eventsTitle, { color: colors.text, fontWeight: 'bold', marginBottom: 8 }]}>This Month&apos;s Events</Text>
                {selectedMonthEvents.map((e) => (
                  <View key={e.id} style={styles.eventRow}>
                    <View style={[styles.eventDot, { backgroundColor: (e.type || e.event_type) === 'match' ? colors.primary : (e.type || e.event_type) === 'tournament' ? colors.accent : colors.info }]} />
                    <View style={styles.eventInfo}>
                      <Text style={[styles.eventTitle, { color: colors.text }]}>{e.title}</Text>
                      <Text style={[styles.eventDate, { color: colors.textMuted }]}>{new Date(e.date).toLocaleDateString()}</Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View style={{ paddingVertical: 20 }}>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>No events in {monthName}</Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
