import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, Alert, TextInput, RefreshControl } from 'react-native';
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

function localDateString(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatCalendarDate(date: string) {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString();
}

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
    dayCellContainer: { width: '14.28%', aspectRatio: 1, justifyContent: 'center', alignItems: 'center', position: 'relative', zIndex: 1 },
    dayCell: { width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center', position: 'relative' },
    dayNum: { fontSize: 13 },
    today: { fontWeight: 'bold' },
    eventDayNum: { fontWeight: 'bold' },
    todayBg: { position: 'absolute', width: 28, height: 28, borderRadius: 14, borderWidth: 2 },
    eventRedCircle: {
      position: 'absolute',
      width: 32,
      height: 32,
      borderRadius: 16,
      borderWidth: 2,
      borderColor: '#EF4444',
      backgroundColor: '#EF444415',
    },
    dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#EF4444', position: 'absolute', bottom: 3 },
    tooltipContainer: {
      position: 'absolute',
      bottom: '102%',
      alignSelf: 'center',
      minWidth: 100,
      maxWidth: 160,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 6,
      borderWidth: 1,
      zIndex: 9999,
      elevation: 6,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.25,
      shadowRadius: 4,
      pointerEvents: 'none',
    },
    tooltipText: {
      fontSize: 10,
      fontWeight: '600',
      textAlign: 'center',
      lineHeight: 13,
    },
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
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [showDayModal, setShowDayModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');

  const loadEvents = useCallback(async (showRefreshing = false) => {
    if (showRefreshing) setRefreshing(true);
    else setLoading(true);
    setError(null);
    
    try {
      const year = currentDate.getFullYear();
      const month = String(currentDate.getMonth() + 1).padStart(2, '0');
      const nextMonth = new Date(year, currentDate.getMonth() + 1, 1);
      const nextMonthStart = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01`;

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = authData?.user;

      let calendarEvents: CalendarEvent[] = [];
      if (user) {
        // Fetch manually-created calendar events for authenticated user
        const { data: calData, error: calErr } = await supabase
          .from('calendar_events')
          .select('*')
          .gte('date', `${year}-${month}-01`)
          .lt('date', nextMonthStart)
          .order('date', { ascending: true });

        if (calErr) throw calErr;
        calendarEvents = (calData ?? []) as CalendarEvent[];
      }

      // Fetch real matches for this user and convert to calendar events
      let matchEvents: CalendarEvent[] = [];
      if (user) {
        const { data: matchData, error: matchError } = await supabase.rpc('list_my_matches', {
          p_tab: 'upcoming',
          p_limit: 50,
          p_offset: 0,
        });
        if (matchError) throw matchError;
        const rows = (matchData ?? []) as MatchRow[];
        matchEvents = rows
          .filter((row) => {
            const d = new Date(row.starts_at);
            return d.getFullYear() === year && d.getMonth() + 1 === Number(month);
          })
          .map((row) => ({
            id: `match_${row.match_id}`,
            title: `${row.my_team_name} vs ${row.opponent_name}`,
            date: localDateString(new Date(row.starts_at)),
            type: 'match',
            match_id: row.match_id,
          }));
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
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentDate]);

  useEffect(() => {
    const t = setTimeout(() => void loadEvents(), 0);
    return () => clearTimeout(t);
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
      const datePart = e.date.slice(0, 10);
      const parts = datePart.split('-');
      if (parts.length === 3) {
        const y = Number(parts[0]);
        const m = Number(parts[1]);
        const d = Number(parts[2]);
        if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
          return y === year && (m - 1) === month && d === day;
        }
      }
      const d = new Date(e.date);
      return d.getDate() === day && d.getMonth() === month && d.getFullYear() === year;
    });

  const selectedDayEvents = selectedDay ? eventsOnDay(selectedDay) : [];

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
            } catch {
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
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = authData?.user;
      if (!user) {
        Alert.alert('Sign in required', 'Please sign in to create calendar events.');
        return;
      }

      const day = selectedDay || todayDate;
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      
      const { error: insertErr } = await supabase.from('calendar_events').insert({
        user_id: user.id,
        title: sanitizedTitle,
        date: dateStr,
        type: 'other',
      });
      if (insertErr) throw insertErr;
      
      setNewEventTitle('');
      setShowCreateModal(false);
      await loadEvents(true);
    } catch (err: any) {
      Alert.alert('Error', friendlyError(err) || 'Failed to create event');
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
                const hasEvents = dayEvents.length > 0;
                const isToday = isCurrentMonth && day === todayDate;
                const eventTitles = dayEvents.map(e => e.title).join(', ');
                const isHovered = hoveredDay === day;

                return (
                  <View
                    key={day}
                    style={styles.dayCellContainer}
                    // @ts-ignore web hover support
                    onMouseEnter={() => setHoveredDay(day)}
                    // @ts-ignore web hover support
                    onMouseLeave={() => setHoveredDay(null)}
                    accessibilityLabel={`Day ${day}${hasEvents ? `, ${dayEvents.length} events: ${eventTitles}` : ''}`}
                    // @ts-ignore native web tooltip
                    title={hasEvents ? eventTitles : undefined}
                  >
                    <TouchableOpacity 
                      style={styles.dayCell}
                      onPress={() => handleDayPress(day)}
                    >
                      {/* Red circle on event date */}
                      {hasEvents && <View style={styles.eventRedCircle} />}
                      {isToday && !hasEvents && <View style={[styles.todayBg, { borderColor: colors.primary }]} />}
                      <Text style={[
                        styles.dayNum,
                        { color: colors.text },
                        isToday && styles.today,
                        hasEvents && styles.eventDayNum,
                      ]}>
                        {day}
                      </Text>
                      {hasEvents && <View style={styles.dot} />}
                    </TouchableOpacity>

                    {/* Tooltip on hover showing event name */}
                    {isHovered && hasEvents && (
                      <View style={[styles.tooltipContainer, { backgroundColor: colors.surface, borderColor: '#EF4444' }]}>
                        <Text style={[styles.tooltipText, { color: colors.text }]} numberOfLines={3}>
                          {eventTitles}
                        </Text>
                      </View>
                    )}
                  </View>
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
                      <Text style={[styles.eventDate, { color: colors.textMuted }]}>{formatCalendarDate(e.date)}</Text>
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

