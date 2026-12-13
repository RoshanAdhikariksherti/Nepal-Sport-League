import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useState, useMemo, useCallback } from 'react';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { useRealtimeChallenges } from '@/lib/realtime-service';
import { useSports } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';

const categories = ['All', 'Challenges'] as const;
const dates = ['Any date', 'Today', 'Tomorrow', 'This week'] as const;

type Category = (typeof categories)[number];
type Sport = string;
type DateFilter = (typeof dates)[number];
type FilterKey = 'sport' | 'date';

type ListingItem = {
  id: string;
  type: 'Challenges';
  title: string;
  subtitle: string;
  sport: string;
  venue: string;
  date: string;
  dateGroup: string;
  details: string;
  icon: 'shield-outline';
};

export default function FindMatchScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  headerTitleWrap: { flex: 1, marginLeft: 8 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 4,
  },
  mapToggleText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 12 },
  content: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 },
  title: { color: colors.text, fontSize: 20, fontWeight: 'bold' },
  subtitle: { color: colors.textMuted, fontSize: 13, marginTop: 2, marginBottom: 10 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    marginBottom: 12,
    minHeight: 40,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 13, paddingVertical: 8 },
  categoryRow: { gap: 8, paddingBottom: 12 },
  categoryChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: colors.surface },
  categoryChipActive: { backgroundColor: colors.accent },
  categoryText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  categoryTextActive: { color: colors.onPrimary },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterButton: { flex: 1, minWidth: 0, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: colors.surface, borderRadius: 8 },
  filterLabel: { color: colors.textMuted, fontSize: 10 },
  filterValueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 3 },
  filterValue: { color: colors.text, fontSize: 11, fontWeight: '600', flexShrink: 1 },
  optionsPanel: { backgroundColor: colors.surface, borderRadius: 10, marginTop: 6, paddingHorizontal: 12, paddingVertical: 4 },
  option: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderHairline },
  optionText: { color: colors.text, fontSize: 13 },
  resultsHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 10 },
  resultsTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
  resultsCount: { color: colors.accent, fontSize: 12 },
  listingCard: { backgroundColor: colors.surface, borderRadius: 12, padding: 14, marginBottom: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  iconWrap: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
  titleWrap: { flex: 1, marginLeft: 10, marginRight: 6 },
  cardTitle: { color: colors.text, fontSize: 14, fontWeight: 'bold' },
  cardSubtitle: { color: colors.textMuted, fontSize: 11, marginTop: 3 },
  typeBadge: { borderRadius: 10, backgroundColor: colors.surfaceAlt, paddingHorizontal: 8, paddingVertical: 5 },
  typeText: { color: colors.accent, fontSize: 10, fontWeight: '600' },
  metaRow: { gap: 7, marginTop: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { color: colors.textSecondary, fontSize: 11, flexShrink: 1 },
  cardFooter: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderHairline, marginTop: 12, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actionText: { color: colors.accent, fontSize: 12, fontWeight: 'bold' },
  emptyState: { alignItems: 'center', paddingVertical: 44, gap: 10 },
  emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  emptyBtn: { backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, marginTop: 4 },
  emptyBtnText: { color: colors.onPrimary, fontSize: 12, fontWeight: 'bold' },
  headerSection: { paddingHorizontal: 4, paddingTop: 4 },
}), [colors]);

  const navigation = useAppNavigation();
  const { sports: sportCatalog } = useSports();
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<Category>('All');
  const [sport, setSport] = useState<Sport>('All sports');
  const [date, setDate] = useState<DateFilter>('Any date');
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null);
  const { location: userLocation } = useLiveUserLocation(true);

  const { challenges, error, refresh } = useRealtimeChallenges();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  const combinedListings = useMemo(() => {
    return challenges.map((c) => ({
      id: c.id,
      type: 'Challenges' as const,
      title: c.team,
      subtitle: `Open challenge · ${c.level}`,
      sport: c.sport,
      venue: c.ground,
      date: `${c.date} · ${c.time}`,
      dateGroup: (() => {
        const start = new Date(c.startsAt);
        const today = new Date();
        const tomorrow = new Date();
        tomorrow.setDate(today.getDate() + 1);
        const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const weekEnd = new Date(today);
        weekEnd.setDate(today.getDate() + (7 - today.getDay()));
        return day(start) === day(today) ? 'Today' : day(start) === day(tomorrow) ? 'Tomorrow' : day(start) <= day(weekEnd) ? 'This week' : 'Later';
      })(),
      details: `${c.level} · ${c.playersPerSide} a side`,
      icon: 'shield-outline' as const,
    }));
  }, [challenges]);

  const filterOptions = {
    sport: { label: 'Sport', value: sport, options: ['All sports', ...sportCatalog.map((item) => item.name)], select: setSport },
    date: { label: 'Date', value: date, options: dates, select: setDate },
  } as const;

  const visibleListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combinedListings.filter((item) =>
      (category === 'All' || item.type === category) &&
      (sport === 'All sports' || item.sport === sport) &&
      (date === 'Any date' || item.dateGroup === date) &&
      (!q || item.title.toLowerCase().includes(q) || item.venue.toLowerCase().includes(q) || item.sport.toLowerCase().includes(q)),
    );
  }, [combinedListings, category, sport, date, searchQuery]);

  const renderListingCard = ({ item }: { item: ListingItem }) => (
    <View key={item.id} style={styles.listingCard}>
      <TouchableOpacity
        onPress={() => navigation.navigate('ChallengeDetail', { id: item.id })}
        accessibilityRole="button"
        accessibilityLabel={`${item.title} challenge, ${item.sport}, ${item.date}`}
      >
        <View style={styles.cardTop}>
          <View style={styles.iconWrap}><Ionicons name={item.icon} size={20} color={colors.accent} /></View>
          <View style={styles.titleWrap}>
            <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.cardSubtitle}>{item.subtitle}</Text>
          </View>
          <View style={styles.typeBadge}><Text style={styles.typeText}>{item.type}</Text></View>
        </View>
        <View style={styles.metaRow}>
          <View style={styles.metaItem}><Ionicons name="football-outline" size={14} color={colors.accent} /><Text style={styles.metaText}>{item.sport} · {item.details}</Text></View>
          <View style={styles.metaItem}><Ionicons name="calendar-outline" size={14} color={colors.accent} /><Text style={styles.metaText}>{item.date}</Text></View>
          <View style={styles.metaItem}><Ionicons name="location-outline" size={14} color={colors.accent} /><Text style={styles.metaText}>{item.venue}</Text></View>
        </View>
      </TouchableOpacity>

      {item.venue ? (
        <GroundLocationActions
          groundName={item.venue}
          userLocation={userLocation}
          compact
          hideTitle
        />
      ) : null}

      <TouchableOpacity
        style={styles.cardFooter}
        accessibilityRole="button"
        onPress={() => navigation.navigate('ChallengeDetail', { id: item.id })}
      >
        <Text style={styles.actionText}>View challenge</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  const listHeader = (
    <View style={styles.headerSection}>
      <Text style={styles.subtitle}>Browse live open challenges and matches near you.</Text>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search team, sport, or ground..."
          placeholderTextColor={colors.textPlaceholder}
          style={styles.searchInput}
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryRow}
        data={categories}
        keyExtractor={(item) => item}
        renderItem={({ item }) => (
          <TouchableOpacity
            key={item}
            style={[styles.categoryChip, category === item && styles.categoryChipActive]}
            onPress={() => setCategory(item)}
            accessibilityRole="button"
            accessibilityLabel={`Filter by ${item}`}
            accessibilityState={{ selected: category === item }}
          >
            <Text style={[styles.categoryText, category === item && styles.categoryTextActive]}>{item}</Text>
          </TouchableOpacity>
        )}
      />

      <View style={styles.filterRow}>
        {(Object.keys(filterOptions) as FilterKey[]).map((key) => {
          const filter = filterOptions[key];
          return (
            <TouchableOpacity
              key={key}
              style={styles.filterButton}
              onPress={() => setOpenFilter(openFilter === key ? null : key)}
              accessibilityRole="button"
              accessibilityLabel={`${filter.label}: ${filter.value}`}
              accessibilityHint="Double tap to change filter"
            >
              <Text style={styles.filterLabel}>{filter.label}</Text>
              <View style={styles.filterValueRow}>
                <Text style={styles.filterValue} numberOfLines={1}>{filter.value}</Text>
                <Ionicons name={openFilter === key ? 'chevron-up' : 'chevron-down'} size={13} color={colors.accent} />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {openFilter && (
        <View style={styles.optionsPanel}>
          {filterOptions[openFilter].options.map((option) => (
            <TouchableOpacity
              key={option}
              style={styles.option}
              onPress={() => {
                filterOptions[openFilter].select(option as never);
                setOpenFilter(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={option}
            >
              <Text style={styles.optionText}>{option}</Text>
              {filterOptions[openFilter].value === option && <Ionicons name="checkmark" size={17} color={colors.accent} />}
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.resultsHeading}>
        <Text style={styles.resultsTitle}>{category === 'All' ? 'Open challenges' : `Open ${category.toLowerCase()}`}</Text>
        <Text style={styles.resultsCount}>{visibleListings.length} found</Text>
      </View>
    </View>
  );

  const listEmpty = (
    <View style={styles.emptyState}>
      <Ionicons name="search-outline" size={28} color={colors.textPlaceholder} />
      <Text style={styles.emptyText}>
        {error ? error : 'No matches for these filters.'}
      </Text>
      {error ? (
        <TouchableOpacity style={styles.emptyBtn} onPress={() => void onRefresh()}>
          <Text style={styles.emptyBtnText}>Retry</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('NewChallenge')}>
          <Text style={styles.emptyBtnText}>Post a Challenge</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.topHeader, screenColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <Text style={styles.title}>Find a match</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Post new challenge"
            style={styles.iconBtn}
            onPress={() => navigation.navigate('NewChallenge')}
          >
            <Ionicons name="add" size={20} color={colors.accent} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Search filters"
            style={styles.iconBtn}
            onPress={() => navigation.navigate('SearchFilters')}
          >
            <Ionicons name="options-outline" size={20} color={colors.accent} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Map view"
            style={styles.mapToggleBtn}
            onPress={() => navigation.navigate('MapView')}
          >
            <Ionicons name="map-outline" size={16} color={colors.onPrimary} />
            <Text style={styles.mapToggleText}>Map</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={visibleListings}
        renderItem={renderListingCard}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews={true}
      />
    </SafeAreaView>
  );
}

