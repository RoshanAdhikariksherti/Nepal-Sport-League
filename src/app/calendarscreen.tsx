import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { Screen, Input, Button, showToast, showConfirm, EmptyState } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { sanitizeText } from '@/lib/sanitization';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { getNepalDateString } from '@/lib/nepal-date';

type CalendarEvent = {
  id: string;
  title: string;
  date: string;
  type?: string;
  event_type?: string;
  match_id?: string;
  ground_name?: string;
  details?: { ground_name?: string; venue_id?: string; slot?: string; booking_id?: string };
};

// Nepali (Devanagari) transliterations of the Gregorian months used by this UI.
const MONTHS_NE = [
  'जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन',
  'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर',
];

// Ground name lives at top-level for match rows, but inside `details` for
// booking-derived calendar_events rows (see book_ground RPC).
function eventGroundName(e: CalendarEvent): string | undefined {
  return e.ground_name || e.details?.ground_name;
}

// Normalise any event's date (ISO timestamptz, UTC date, or device-local) to
// the Asia/Kathmandu calendar date so day placement is correct for time-bearing
// events (e.g. ground bookings stored with an NPT timestamp).
function eventNepalDate(e: { date: string }): string {
  const raw = e.date;
  // Already a plain YYYY-MM-DD (no time component) — use as-is.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return getNepalDateString(d);
}

type MatchRow = {
  match_id: string;
  my_team_name: string;
  opponent_name: string;
  starts_at: string;
  ground_name?: string;
};

function formatCalendarDate(date: string, lang: 'en' | 'ne') {
  const [year, month, day] = eventNepalDate({ date }).split('-').map(Number);
  if (lang === 'ne') {
    return `${day} ${MONTHS_NE[month - 1] ?? ''} ${year}`;
  }
  return new Date(year, month - 1, day).toLocaleDateString();
}

export default function CalendarScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const navigation = useAppNavigation();
  const { location: userLocation } = useLiveUserLocation(true);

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
        monthRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        month: { fontSize: 12, marginTop: 2 },
        navBtn: {
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
        },
        container: { flex: 1, paddingHorizontal: 4 },
        daysHeader: { flexDirection: 'row', marginBottom: 6 },
        dayLabel: { flex: 1, textAlign: 'center', fontSize: 10, fontWeight: 'bold' },
        daysGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 },
        emptyDay: { width: '14.28%', aspectRatio: 1 },
        dayCellContainer: {
          width: '14.28%',
          aspectRatio: 1,
          justifyContent: 'center',
          alignItems: 'center',
          position: 'relative',
          zIndex: 1,
        },
        dayCell: {
          width: '100%',
          height: '100%',
          justifyContent: 'center',
          alignItems: 'center',
          position: 'relative',
        },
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
          borderColor: colors.danger,
          backgroundColor: 'rgba(239,68,68,0.09)',
        },
        dot: {
          width: 4,
          height: 4,
          borderRadius: 2,
          backgroundColor: colors.danger,
          position: 'absolute',
          bottom: 3,
        },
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
        eventsList: { marginTop: 12, paddingBottom: 80 },
        eventsTitle: { fontSize: 14, fontWeight: 'bold', marginBottom: 8, color: colors.text },
        eventCard: {
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        },
        eventRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        eventDot: { width: 8, height: 8, borderRadius: 4 },
        eventInfo: { flex: 1 },
        eventTitle: { fontSize: 13, fontWeight: '600' },
        eventDate: { fontSize: 11, marginTop: 2 },
        emptyText: { color: colors.textMuted, textAlign: 'center', paddingVertical: 32 },
        errorText: { color: colors.danger, textAlign: 'center', paddingVertical: 16 },
        label: { color: colors.textSecondary, fontSize: 13, marginBottom: 6, fontWeight: '600' },
        retryBtn: {
          marginTop: 12,
          paddingHorizontal: 20,
          paddingVertical: 10,
          backgroundColor: colors.primary,
          borderRadius: 8,
          alignSelf: 'center',
        },
        retryBtnText: { color: colors.onPrimary, fontWeight: 'bold' },
        fab: {
          position: 'absolute',
          right: 20,
          bottom: 20,
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          elevation: 4,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.25,
          shadowRadius: 4,
        },
        modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
        modalContent: { backgroundColor: colors.background, borderRadius: 16, padding: 20, maxHeight: '80%' },
        modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
        modalTitle: { fontSize: 18, fontWeight: 'bold' },
        dayEventRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
        dayEventTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        deleteBtn: { padding: 8 },
        createInput: {
          backgroundColor: colors.surface,
          borderRadius: 8,
          padding: 12,
          marginBottom: 12,
          color: colors.text,
          borderWidth: 1,
          borderColor: colors.border,
        },
        createBtn: { backgroundColor: colors.primary, borderRadius: 8, padding: 14, alignItems: 'center' },
        createBtnText: { color: colors.onPrimary, fontWeight: 'bold' },
      }),
    [colors],
  );

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [showDayModal, setShowDayModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');

  const loadEvents = useCallback(
    async (showRefreshing = false) => {
      if (showRefreshing) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const year = currentDate.getFullYear();
        const monthNum = currentDate.getMonth() + 1;
        const month = String(monthNum).padStart(2, '0');
        const nextMonth = new Date(year, currentDate.getMonth() + 1, 1);
        const nextMonthStart = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01`;

        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const user = authData?.user;

        let calendarEvents: CalendarEvent[] = [];
        let matchEvents: CalendarEvent[] = [];

        if (user) {
          const [calRes, upcomingRes, playedRes] = await Promise.all([
            supabase
              .from('calendar_events')
              .select('*')
              .gte('date', `${year}-${month}-01`)
              .lt('date', nextMonthStart)
              .order('date', { ascending: true }),
            cachedRpc('list_my_matches', { p_tab: 'upcoming', p_limit: 50, p_offset: 0 }, 12000),
            cachedRpc('list_my_matches', { p_tab: 'played', p_limit: 50, p_offset: 0 }, 12000),
          ]);

          if (calRes.error) throw calRes.error;
          if (upcomingRes.error) throw upcomingRes.error;
          if (playedRes.error) throw playedRes.error;

          calendarEvents = (calRes.data ?? []) as CalendarEvent[];

          const combinedMatches = [
            ...((upcomingRes.data ?? []) as MatchRow[]),
            ...((playedRes.data ?? []) as MatchRow[]),
          ];

          matchEvents = combinedMatches
            .filter((row) => {
              const d = new Date(row.starts_at);
              return d.getFullYear() === year && d.getMonth() + 1 === monthNum;
            })
            .map((row) => ({
              id: `match_${row.match_id}`,
              title: `${row.my_team_name} vs ${row.opponent_name}`,
              date: getNepalDateString(new Date(row.starts_at)),
              type: 'match',
              match_id: row.match_id,
              ground_name: row.ground_name,
            }));
        }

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
    },
    [currentDate],
  );

  useFocusEffect(
    useCallback(() => {
      void loadEvents(false);
    }, [loadEvents]),
  );

  const onRefresh = useCallback(() => {
    void loadEvents(true);
  }, [loadEvents]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const monthName = language === 'ne' ? MONTHS_NE[month] : currentDate.toLocaleString('default', { month: 'long' });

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
    events.filter((e) => {
      const [y, m, d] = eventNepalDate(e).split('-').map(Number);
      return y === year && m - 1 === month && d === day;
    });

  const selectedDayEvents = selectedDay ? eventsOnDay(selectedDay) : [];

  const handleDayPress = (day: number) => {
    setSelectedDay(day);
    setShowDayModal(true);
  };

  const handleDeleteEvent = async (eventId: string) => {
    const ok = await showConfirm({
      title: tx('Delete Event', 'कार्यक्रम मेटाउनुहोस्'),
      message: tx('Are you sure you want to delete this event?', 'के तपाईं यो कार्यक्रम मेटाउन निश्चित हुनुहुन्छ?'),
      confirmText: tx('Delete', 'मेटाउनुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    try {
      const { error: delErr } = await supabase.from('calendar_events').delete().eq('id', eventId);
      if (delErr) throw delErr;
      await loadEvents(true);
      setShowDayModal(false);
    } catch {
      showToast.error(tx('Failed to delete event', 'कार्यक्रम मेटाउन असफल'), tx('Error', 'त्रुटि'));
    }
  };

  const handleCreateEvent = async () => {
    const sanitizedTitle = sanitizeText(newEventTitle, { maxLength: 100 });
    if (!sanitizedTitle) {
      showToast.error(tx('Please enter an event title', 'कृपया कार्यक्रम शीर्षक लेख्नुहोस्'), tx('Error', 'त्रुटि'));
      return;
    }

    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = authData?.user;
      if (!user) {
        showToast.info(tx('Please sign in to create calendar events.', 'पात्रो कार्यक्रम सिर्जना गर्न कृपया साइन इन गर्नुहोस्।'), tx('Sign in required', 'साइन इन आवश्यक'));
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
    } catch (err: unknown) {
      showToast.error(friendlyError(err) || tx('Failed to create event', 'कार्यक्रम सिर्जना गर्न असफल'), tx('Error', 'त्रुटि'));
    }
  };

  return (
    <Screen
      header={
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>{tx('Calendar', 'पात्रो')}</Text>
            <Text style={[styles.month, { color: colors.textSecondary }]}>
              {monthName} {year}
            </Text>
          </View>
          <View style={styles.monthRow}>
            <TouchableOpacity style={styles.navBtn} onPress={() => navigateMonth(-1)} accessibilityLabel={tx('Previous month', 'अघिल्लो महिना')}>
              <Ionicons name="chevron-back" size={20} color={colors.text} />
            </TouchableOpacity>
            {!isCurrentMonth && (
              <TouchableOpacity style={styles.navBtn} onPress={goToToday} accessibilityLabel={tx('Go to today', 'आजमा जानुहोस्')}>
                <Ionicons name="today-outline" size={20} color={colors.text} />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.navBtn} onPress={() => navigateMonth(1)} accessibilityLabel={tx('Next month', 'अर्को महिना')}>
              <Ionicons name="chevron-forward" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>
      }
      scrollViewProps={{
        refreshControl: (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        ),
      }}
    >
      <View style={styles.container}>
        {loading && !refreshing ? (
          <ListSkeleton rows={4} />
        ) : error ? (
          <View style={{ paddingVertical: 32 }}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => void loadEvents(false)}>
              <Text style={styles.retryBtnText}>{tx('Retry', 'पुनः प्रयास')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.daysHeader}>
              {(language === 'ne' ? ['आ', 'सो', 'म', 'बु', 'बि', 'शु', 'श'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S']).map((d, idx) => (
                <Text key={`${d}-${idx}`} style={[styles.dayLabel, { color: colors.textMuted }]}>
                  {d}
                </Text>
              ))}
            </View>
            <View style={styles.daysGrid}>
              {Array.from({ length: firstDay }).map((_, i) => (
                <View key={`empty-${i}`} style={styles.emptyDay} />
              ))}
              {days.map((day) => {
                const dayEvents = eventsOnDay(day);
                const hasEvents = dayEvents.length > 0;
                const isToday = isCurrentMonth && day === todayDate;
                const eventTitles = dayEvents.map((e) => e.title).join(', ');
                const isHovered = hoveredDay === day;

                return (
                  <View
                    key={day}
                    style={styles.dayCellContainer}
                    // @ts-ignore web hover support
                    onMouseEnter={() => setHoveredDay(day)}
                    // @ts-ignore web hover support
                    onMouseLeave={() => setHoveredDay(null)}
                    accessibilityLabel={`${tx('Day', 'दिन')} ${day}${hasEvents ? `, ${dayEvents.length} ${tx('events', 'कार्यक्रमहरू')}: ${eventTitles}` : ''}`}
                    // @ts-ignore native web tooltip
                    title={hasEvents ? eventTitles : undefined}
                  >
                    <TouchableOpacity style={styles.dayCell} onPress={() => handleDayPress(day)}>
                      {hasEvents && <View style={styles.eventRedCircle} />}
                      {isToday && !hasEvents && <View style={[styles.todayBg, { borderColor: colors.primary }]} />}
                      <Text
                        style={[
                          styles.dayNum,
                          { color: colors.text },
                          isToday && styles.today,
                          hasEvents && styles.eventDayNum,
                        ]}
                      >
                        {day}
                      </Text>
                      {hasEvents && <View style={styles.dot} />}
                    </TouchableOpacity>

                    {isHovered && hasEvents && (
                      <View
                        style={[
                          styles.tooltipContainer,
                          { backgroundColor: colors.surface, borderColor: colors.danger },
                        ]}
                      >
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
                <Text style={styles.eventsTitle}>{tx("This Month's Events", 'यस महिनाका कार्यक्रमहरू')}</Text>
                {events.map((e) => {
                  const isMatchEvent = Boolean(e.type === 'match' && e.match_id);
                  const ground = eventGroundName(e);
                  return (
                    <View key={e.id} style={styles.eventCard}>
                      <TouchableOpacity
                        style={styles.eventRow}
                        disabled={!isMatchEvent}
                        onPress={() => {
                          if (isMatchEvent && e.match_id) {
                            navigation.navigate('MatchDetails', { id: e.match_id });
                          }
                        }}
                      >
                        <View
                          style={[
                            styles.eventDot,
                            {
                              backgroundColor: isMatchEvent
                                ? colors.primary
                                : (e.type || e.event_type) === 'tournament'
                                  ? colors.accent
                                  : colors.info,
                            },
                          ]}
                        />
                        <View style={styles.eventInfo}>
                          <Text style={[styles.eventTitle, { color: colors.text }]}>{e.title}</Text>
                          <Text style={[styles.eventDate, { color: colors.textMuted }]}>
                            {formatCalendarDate(e.date, language)}
                            {ground ? ` · ${ground}` : ''}
                          </Text>
                        </View>
                        {isMatchEvent ? (
                          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                        ) : (
                          <TouchableOpacity
                            style={styles.deleteBtn}
                            onPress={() => void handleDeleteEvent(e.id)}
                          >
                            <Ionicons name="trash-outline" size={18} color={colors.danger} />
                          </TouchableOpacity>
                        )}
                      </TouchableOpacity>
                      {ground ? (
                        <GroundLocationActions
                          groundName={ground}
                          userLocation={userLocation}
                          compact
                          hideTitle
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : (
              <EmptyState
                title={tx(`No events in ${monthName}`, `${monthName} मा कुनै कार्यक्रम छैन`)}
                subtitle={tx('Tap + to add an event for this month.', 'यस महिनाको लागि कार्यक्रम थप्न + थिच्नुहोस्।')}
              />
            )}
          </>
        )}
      </View>

      <TouchableOpacity
        style={styles.fab}
        onPress={() => {
          setSelectedDay(todayDate);
          setShowCreateModal(true);
        }}
        accessibilityLabel={tx('Add event', 'कार्यक्रम थप्नुहोस्')}
      >
        <Ionicons name="add" size={28} color={colors.onPrimary} />
      </TouchableOpacity>

      <Modal visible={showDayModal} transparent animationType="slide" onRequestClose={() => setShowDayModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {selectedDay ? `${monthName} ${selectedDay}, ${year}` : tx('Events', 'कार्यक्रमहरू')}
              </Text>
              <TouchableOpacity onPress={() => setShowDayModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            {selectedDayEvents.length > 0 ? (
              <ScrollView style={{ maxHeight: 340 }}>
                {selectedDayEvents.map((event) => {
                  const isMatchEvent = Boolean(event.type === 'match' && event.match_id);
                  const ground = eventGroundName(event);
                  return (
                    <View key={event.id} style={styles.dayEventRow}>
                      <View style={styles.dayEventTop}>
                        <View
                          style={[
                            styles.eventDot,
                            { backgroundColor: isMatchEvent ? colors.primary : colors.info },
                          ]}
                        />
                        <TouchableOpacity
                          style={styles.eventInfo}
                          disabled={!isMatchEvent}
                          onPress={() => {
                            if (isMatchEvent && event.match_id) {
                              setShowDayModal(false);
                              navigation.navigate('MatchDetails', { id: event.match_id });
                            }
                          }}
                        >
                          <Text style={[styles.eventTitle, { color: colors.text }]}>{event.title}</Text>
                          {ground ? (
                            <Text style={[styles.eventDate, { color: colors.textMuted }]}>{ground}</Text>
                          ) : null}
                          {isMatchEvent ? (
                            <Text style={[styles.eventDate, { color: colors.primary }]}>{tx('Tap to view match', 'मेल हेर्न ट्याप गर्नुहोस्')}</Text>
                          ) : null}
                        </TouchableOpacity>
                        {!isMatchEvent && (
                          <TouchableOpacity
                            style={styles.deleteBtn}
                            onPress={() => void handleDeleteEvent(event.id)}
                          >
                            <Ionicons name="trash-outline" size={20} color={colors.danger} />
                          </TouchableOpacity>
                        )}
                      </View>
                      {ground ? (
                        <GroundLocationActions
                          groundName={ground}
                          userLocation={userLocation}
                          compact
                          hideTitle
                        />
                      ) : null}
                    </View>
                  );
                })}
              </ScrollView>
            ) : (
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>{tx('No events on this day', 'यस दिन कुनै कार्यक्रम छैन')}</Text>
            )}

            <TouchableOpacity
              style={[styles.createBtn, { marginTop: 16 }]}
              onPress={() => {
                setShowDayModal(false);
                setShowCreateModal(true);
              }}
            >
              <Text style={styles.createBtnText}>{tx('Add Event', 'कार्यक्रम थप्नुहोस्')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showCreateModal} transparent animationType="slide" onRequestClose={() => setShowCreateModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{tx('New Event', 'नयाँ कार्यक्रम')}</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>{tx('Date', 'मिति')}</Text>
            <Text style={{ color: colors.text, marginBottom: 16 }}>
              {monthName} {selectedDay || todayDate}, {year}
            </Text>

            <Text style={[styles.label, { color: colors.textSecondary }]}>{tx('Event Title', 'कार्यक्रम शीर्षक')}</Text>
            <Input
              placeholder={tx('Enter event title', 'कार्यक्रम शीर्षक लेख्नुहोस्')}
              value={newEventTitle}
              onChangeText={setNewEventTitle}
              maxLength={100}
            />

            <Button
              block
              label={tx('Create Event', 'कार्यक्रम सिर्जना गर्नुहोस्')}
              style={{ marginTop: 16 }}
              onPress={() => void handleCreateEvent()}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
