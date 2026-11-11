import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, Alert, TextInput, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Screen } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { sanitizeText } from '@/lib/sanitization';

type CalendarEvent = {
  id: string;
  title: string;
  date: string;
  type?: string;
  event_type?: string;
  /** Set for events derived from real match records. */
  match_id?: string;
};

type MatchRow = {
  match_id: string;
  my_team_name: string;
  opponent_name: string;
  starts_at: string;
};

export default function CalendarScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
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
    label: { color: colors.textSecondary, fontSize: 13, marginBottom: 6, fontWeight: '600' },
    retryBtn: { marginTop: 12, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: colors.primary, borderRadius: 8, alignSelf: 'center' },
    retryBtnText: { color: colors.onPrimary, fontWeight: 'bold' },
    fab: { position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
    modalContent: { backgroundColor: colors.background, borderRadius: 16, padding: 20, maxHeight: '80%' },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
    modalTitle: { fontSize: 18, fontWeight: 'bold' },
    dayEventRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
    deleteBtn: { padding: 8 },
    createInput: { backgroundColor: colors.surface, borderRadius: 8, padding: 12, marginBottom: 12, color: colors.text, borderWidth: 1, borderColor: colors.border },
    createBtn: { backgroundColor: colors.primary, borderRadius: 8, padding: 14, alignItems: 'center' },
    createBtnText: { color: colors.onPrimary, fontWeight: 'bold' },
  }), [colors]);

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [showDayModal, setShowDayModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');

  const loadEvents = useCallback(async (showRefreshing = false) => {
    if (showRefreshing) setRefreshing(true);
    else if (!loading) setLoading(true);
    setError(null);
    
    try {
      const year = currentDate.getFullYear();
      const month = String(currentDate.getMonth() + 1).padStart(2, '0');

      // Fetch manually-created calendar events
      const { data: calData, error: calErr } = await supabase
        .from('calendar_events')
        .select('*')
        .gte('date', `${year}-${month}-01`)
        .lte('date', `${year}-${month}-31`)
        .order('date', { ascending: true });

      if (calErr) throw calErr;
      const calendarEvents: CalendarEvent[] = (calData as CalendarEvent[]) || [];

      // Fetch real matches for this user and convert to calendar events
      let matchEvents: CalendarEvent[] = [];
      try {
        const { data: matchData } = await supabase.rpc('list_my_matches', {
          p_tab: 'upcoming',
          p_limit: 50,
          p_offset: 0,
        });
        const rows = (matchData ?? []) as MatchRow[];
        matchEvents = rows
          .filter((row) => {
            const d = new Date(row.starts_at);
            return d.getFullYear() === year && d.getMonth() + 1 === Number(month);
          })
          .map((row) => ({
            id: `match_${row.match_id}`,
            title: `${row.my_team_name} vs ${row.opponent_name}`,
            date: row.starts_at.slice(0, 10),
            type: 'match',
            match_id: row.match_id,
          }));
      } catch {
        // Match fetch failure should not block calendar_events from rendering
      }

      // Merge: deduplicate by id; real matches come first within each day
      const seen = new Set<string>();
      const merged: CalendarEvent[] = [];
      for (const ev of [...matchEvents, ...calendarEvents]) {
        if (!seen.has(ev.id)) {
          seen.add(ev.id);
          merged.push(ev);
        }
      }
      merged.sort((a, b) => a.date.localeCompare(b.date));
      setEvents(merged);
    } catch (err) {
      console.error('Calendar load error:', err);
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentDate, loading]);

  useEffect(() => {
    let active = true;
    void (async () => {
      await loadEvents();
      return () => { active = false; };
    })();
  }, [loadEvents]);

  const onRefresh = useCallback(() => {
    loadEvents(true);
  }, [loadEvents]);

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

  const selectedDayEvents = useMemo(() => {
    if (!selectedDay) return [];
    return eventsOnDay(selectedDay);
  }, [events, selectedDay, year, month]);

  const handleDayPress = (day: number) => {
    setSelectedDay(day);
    setShowDayModal(true);
  };

  const handleDeleteEvent = async (eventId: string) => {
    Alert.alert(
      'Delete Event',
      'Are you sure you want to delete this event?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await supabase.from('calendar_events').delete().eq('id', eventId);
              await loadEvents(true);
              setShowDayModal(false);
            } catch (err) {
              Alert.alert('Error', 'Failed to delete event');
            }
          },
        },
      ]
    );
  };

  const handleCreateEvent = async () => {
    const sanitizedTitle = sanitizeText(newEventTitle, { maxLength: 100 });
    if (!sanitizedTitle) {
      Alert.alert('Error', 'Please enter an event title');
      return;
    }
    
    try {
      const day = selectedDay || todayDate;
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      
      await supabase.from('calendar_events').insert({
        title: sanitizedTitle,
        date: dateStr,
        type: 'other',
      });
      
      setNewEventTitle('');
      setShowCreateModal(false);
      await loadEvents(true);
    } catch (err) {
      Alert.alert('Error', 'Failed to create event');
    }
  };

  return (
    <Screen header={<View style={styles.header}>
      <TouchableOpacity onPress={() => navigation.goBack()}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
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
      <ScrollView 
        showsVerticalScrollIndicator={false} 
        style={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {loading && !refreshing ? (
          <ListSkeleton rows={4} />
        ) : error ? (
          <View style={{ paddingVertical: 32 }}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => loadEvents()}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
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
                  <TouchableOpacity 
                    key={day} 
                    style={styles.dayCell}
                    onPress={() => handleDayPress(day)}
                    accessibilityLabel={`Day ${day}${dayEvents.length > 0 ? `, ${dayEvents.length} events` : ''}`}
                  >
                    <Text style={[styles.dayNum, { color: colors.text, ...(isToday ? styles.today : {}) }]}>{day}</Text>
                    {isToday && <View style={[styles.todayBg, { borderColor: colors.primary }]} />}
                    {dayEvents.length > 0 && <View style={styles.dot} />}
                  </TouchableOpacity>
                );
              })}
            </View>
            
            {events.length > 0 ? (
              <View style={styles.eventsList}>
                <Text style={[styles.eventsTitle, { color: colors.text, fontWeight: 'bold', marginBottom: 8 }]}>This Month&apos;s Events</Text>
                {events.map((e) => (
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

      {/* FAB for creating events */}
      <TouchableOpacity 
        style={styles.fab}
        onPress={() => {
          setSelectedDay(todayDate);
          setShowCreateModal(true);
        }}
        accessibilityLabel="Add event"
      >
        <Ionicons name="add" size={28} color={colors.onPrimary} />
      </TouchableOpacity>

      {/* Day Detail Modal */}
      <Modal
        visible={showDayModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDayModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {selectedDay ? `${monthName} ${selectedDay}, ${year}` : 'Events'}
              </Text>
              <TouchableOpacity onPress={() => setShowDayModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            
            {selectedDayEvents.length > 0 ? (
              <ScrollView style={{ maxHeight: 300 }}>
                {selectedDayEvents.map((event) => {
                  const isMatchEvent = event.type === 'match' && event.match_id;
                  return (
                    <View key={event.id} style={styles.dayEventRow}>
                      <View style={[styles.eventDot, { backgroundColor: isMatchEvent ? colors.primary : colors.info }]} />
                      <TouchableOpacity
                        style={styles.eventInfo}
                        disabled={!isMatchEvent}
                        onPress={() => {
                          if (isMatchEvent) {
                            setShowDayModal(false);
                            navigation.navigate('MatchDetails', { id: event.match_id! });
                          }
                        }}
                      >
                        <Text style={[styles.eventTitle, { color: colors.text }]}>{event.title}</Text>
                        {isMatchEvent && (
                          <Text style={[styles.eventDate, { color: colors.primary }]}>Tap to view match</Text>
                        )}
                      </TouchableOpacity>
                      {!isMatchEvent && (
                        <TouchableOpacity
                          style={styles.deleteBtn}
                          onPress={() => handleDeleteEvent(event.id)}
                        >
                          <Ionicons name="trash-outline" size={20} color={colors.danger} />
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
            ) : (
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>No events on this day</Text>
            )}

            <TouchableOpacity 
              style={[styles.createBtn, { marginTop: 16 }]}
              onPress={() => {
                setShowDayModal(false);
                setShowCreateModal(true);
              }}
            >
              <Text style={styles.createBtnText}>Add Event</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Create Event Modal */}
      <Modal
        visible={showCreateModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCreateModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>New Event</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            
            <Text style={[styles.label, { color: colors.textSecondary }]}>Date</Text>
            <Text style={{ color: colors.text, marginBottom: 16 }}>
              {monthName} {selectedDay || todayDate}, {year}
            </Text>
            
            <Text style={[styles.label, { color: colors.textSecondary }]}>Event Title</Text>
            <TextInput
              style={styles.createInput}
              placeholder="Enter event title"
              placeholderTextColor={colors.textMuted}
              value={newEventTitle}
              onChangeText={setNewEventTitle}
              maxLength={100}
            />

            <TouchableOpacity style={styles.createBtn} onPress={handleCreateEvent}>
              <Text style={styles.createBtnText}>Create Event</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

