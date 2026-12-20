import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useState, useMemo, useCallback } from 'react';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { useRealtimeChallenges } from '@/lib/realtime-service';
import { useSports } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';
import { Select } from '@/components/ui';
import { useLanguage } from '@/lib/i18n';

const categories = ['All', 'Challenges'] as const;
const dates = ['Any date', 'Today', 'Tomorrow', 'This week'] as const;

type Category = (typeof categories)[number];
type Sport = string;
type DateFilter = (typeof dates)[number];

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
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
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
  dropdownRow: { flexDirection: 'row', gap: 12, paddingBottom: 12, paddingRight: 4 },
  dropdownItem: { width: 160, marginBottom: 0 },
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
  const { location: userLocation } = useLiveUserLocation(true);

  const categoryLabel = (value: string) =>
    tx(value, value === 'All' ? 'सबै' : value === 'Challenges' ? 'चुनौतीहरू' : value);
  const dateLabel = (value: string) =>
    tx(value, value === 'Any date' ? 'कुनै पनि मिति' : value === 'Today' ? 'आज' : value === 'Tomorrow' ? 'भोलि' : value === 'This week' ? 'यो हप्ता' : value);
  const sportLabel = (value: string) =>
    value === 'All sports' ? tx('All sports', 'सबै खेल') : value;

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
      subtitle: `${tx('Open challenge', 'खुला चुनौती')} · ${c.level}`,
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
      details: `${c.level} · ${c.playersPerSide} ${tx('a side', 'जना एकतर्फ')}`,
      icon: 'shield-outline' as const,
    }));
  }, [challenges, language]);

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
        accessibilityLabel={`${item.title} ${tx('challenge', 'चुनौती')}, ${item.sport}, ${item.date}`}
      >
        <View style={styles.cardTop}>
          <View style={styles.iconWrap}><Ionicons name={item.icon} size={20} color={colors.accent} /></View>
          <View style={styles.titleWrap}>
            <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.cardSubtitle}>{item.subtitle}</Text>
          </View>
          <View style={styles.typeBadge}><Text style={styles.typeText}>{categoryLabel(item.type)}</Text></View>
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
        <Text style={styles.actionText}>{tx('View challenge', 'चुनौती हेर्नुहोस्')}</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  const listHeader = (
    <View style={styles.headerSection}>
      <Text style={styles.subtitle}>{tx('Browse live open challenges and matches near you.', 'तपाईंनजिकैका प्रत्यक्ष खुला चुनौती र खेलहरू हेर्नुहोस्।')}</Text>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={tx('Search team, sport, or ground...', 'टोली, खेल वा मैदान खोज्नुहोस्...')}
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
            accessibilityLabel={tx(`Filter by ${item}`, `${categoryLabel(item)} अनुसार फिल्टर`)}
            accessibilityState={{ selected: category === item }}
          >
            <Text style={[styles.categoryText, category === item && styles.categoryTextActive]}>{categoryLabel(item)}</Text>
          </TouchableOpacity>
        )}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
        <Select
          label={tx('Sport', 'खेल')}
          style={styles.dropdownItem}
          value={sport}
          options={filterOptions.sport.options.map((o) => ({ value: o, label: sportLabel(o) }))}
          onChange={(v) => setSport(v as Sport)}
          placeholder={tx('All sports', 'सबै खेल')}
          searchable
        />
        <Select
          label={tx('Date', 'मिति')}
          style={styles.dropdownItem}
          value={date}
          options={filterOptions.date.options.map((o) => ({ value: o, label: dateLabel(o) }))}
          onChange={(v) => setDate(v as DateFilter)}
          placeholder={tx('Any date', 'कुनै पनि मिति')}
        />
      </ScrollView>

      <View style={styles.resultsHeading}>
        <Text style={styles.resultsTitle}>{category === 'All' ? tx('Open challenges', 'खुला चुनौतीहरू') : tx(`Open ${category.toLowerCase()}`, `खुला ${categoryLabel(category).toLowerCase()}`)}</Text>
        <Text style={styles.resultsCount}>{visibleListings.length} {tx('found', 'भेटियो')}</Text>
      </View>
    </View>
  );

  const listEmpty = (
    <View style={styles.emptyState}>
      <Ionicons name="search-outline" size={28} color={colors.textPlaceholder} />
      <Text style={styles.emptyText}>
        {error ? error : tx('No matches for these filters.', 'यी फिल्टरहरूका लागि कुनै खेल भेटिएन।')}
      </Text>
      {error ? (
        <TouchableOpacity style={styles.emptyBtn} onPress={() => void onRefresh()}>
          <Text style={styles.emptyBtnText}>{tx('Retry', 'फेरि प्रयास')}</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('NewChallenge')}>
          <Text style={styles.emptyBtnText}>{tx('Post a Challenge', 'चुनौती पोस्ट गर्नुहोस्')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.topHeader, screenColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <Text style={styles.title}>{tx('Find a match', 'खेल खोज्नुहोस्')}</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Post new challenge', 'नयाँ चुनौती पोस्ट गर्नुहोस्')}
            style={styles.iconBtn}
            onPress={() => navigation.navigate('NewChallenge')}
          >
            <Ionicons name="add" size={20} color={colors.accent} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Search filters', 'खोज फिल्टर')}
            style={styles.iconBtn}
            onPress={() => navigation.navigate('SearchFilters')}
          >
            <Ionicons name="options-outline" size={20} color={colors.accent} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Map view', 'नक्सा दृश्य')}
            style={styles.mapToggleBtn}
            onPress={() => navigation.navigate('MapView')}
          >
            <Ionicons name="map-outline" size={16} color={colors.onPrimary} />
            <Text style={styles.mapToggleText}>{tx('Map', 'नक्सा')}</Text>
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
