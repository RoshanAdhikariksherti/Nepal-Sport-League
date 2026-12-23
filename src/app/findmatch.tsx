import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCallback, useMemo, useState } from 'react';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useRealtimeChallenges } from '@/lib/realtime-service';
import { useSports } from '@/lib/sports';
import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';
import {
  Screen,
  Segmented,
  Select,
  Input,
  Button,
  IconButton,
  VirtualizedList,
  EmptyState,
} from '@/components/ui';
import { useLanguage } from '@/lib/i18n';
import { useNetworkStatus } from '@/hooks/use-network-status';

const categoryOptions = [
  { value: 'All', label: 'All' },
  { value: 'Challenges', label: 'Challenges' },
] as const;
const dates = ['Any date', 'Today', 'Tomorrow', 'This week'] as const;

type Category = (typeof categoryOptions)[number]['value'];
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
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );

  const styles = useMemo(() => StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.base,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xs,
    },
    headerTitleWrap: { flex: 1, minWidth: 0 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    title: { color: colors.text, fontSize: fontSize.h2, fontWeight: fontWeight.bold },
    subtitle: { color: colors.textMuted, fontSize: fontSize.note, marginTop: 2, marginBottom: spacing.md },
    searchBox: { marginBottom: spacing.md },
    offlineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.warningSoft,
      borderRadius: radii.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.md,
    },
    offlineText: { flex: 1, color: colors.warning, fontSize: fontSize.small, fontWeight: fontWeight.bold },
    categoryRow: { marginBottom: spacing.md },
    dropdownRow: { gap: spacing.base, paddingRight: spacing.xs },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    resultsHeading: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: spacing.base,
      marginBottom: spacing.md,
    },
    resultsTitle: { color: colors.text, fontSize: fontSize.h3, fontWeight: fontWeight.bold },
    resultsCount: { color: colors.primary, fontSize: fontSize.note },
    listingCard: {
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      marginBottom: spacing.md,
    },
    cardTop: { flexDirection: 'row', alignItems: 'center' },
    iconWrap: {
      width: 40,
      height: 40,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    titleWrap: { flex: 1, marginHorizontal: spacing.md, minWidth: 0 },
    cardTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: fontWeight.bold },
    cardSubtitle: { color: colors.textMuted, fontSize: fontSize.small, marginTop: 3 },
    typeBadge: {
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    typeText: { color: colors.primary, fontSize: fontSize.caption, fontWeight: fontWeight.semibold },
    metaRow: { gap: spacing.sm, marginTop: spacing.md },
    metaItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    metaText: { color: colors.textSecondary, fontSize: fontSize.small, flexShrink: 1 },
    cardFooter: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderHairline,
      marginTop: spacing.md,
      paddingTop: spacing.sm,
      minHeight: control.touchTargetMin,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    actionText: { color: colors.primary, fontSize: fontSize.note, fontWeight: fontWeight.bold },
  }), [colors, spacing, radii, fontSize, fontWeight]);

  const navigation = useAppNavigation();
  const { sports: sportCatalog } = useSports();
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<Category>('All');
  const [sport, setSport] = useState<Sport>('All sports');
  const [date, setDate] = useState<DateFilter>('Any date');
  const { location: userLocation } = useLiveUserLocation(true);
  const { isOnline } = useNetworkStatus();

  const categoryLabel = useCallback(
    (value: string) =>
      tx(value, value === 'All' ? 'सबै' : value === 'Challenges' ? 'चुनौतीहरू' : value),
    [tx],
  );
  const dateLabel = useCallback(
    (value: string) =>
      tx(value, value === 'Any date' ? 'कुनै पनि मिति' : value === 'Today' ? 'आज' : value === 'Tomorrow' ? 'भोलि' : value === 'This week' ? 'यो हप्ता' : value),
    [tx],
  );
  const sportLabel = useCallback(
    (value: string) => (value === 'All sports' ? tx('All sports', 'सबै खेल') : value),
    [tx],
  );

  const { challenges, error, refresh } = useRealtimeChallenges();

  const onRefresh = useCallback(async () => {
    try {
      await refresh();
    } catch {
      // realtime hook surfaces its own error state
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
  }, [challenges, tx]);

  const visibleListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combinedListings.filter((item) =>
      (category === 'All' || item.type === category) &&
      (sport === 'All sports' || item.sport === sport) &&
      (date === 'Any date' || item.dateGroup === date) &&
      (!q || item.title.toLowerCase().includes(q) || item.venue.toLowerCase().includes(q) || item.sport.toLowerCase().includes(q)),
    );
  }, [combinedListings, category, sport, date, searchQuery]);

  const openDetail = useCallback(
    (item: ListingItem) => navigation.navigate('ChallengeDetail', { id: item.id }),
    [navigation],
  );

  const renderListingCard = useCallback(
    (item: ListingItem) => (
      <View style={styles.listingCard}>
        <Pressable
          onPress={() => openDetail(item)}
          accessibilityRole="button"
          accessibilityLabel={`${item.title} ${tx('challenge', 'चुनौती')}, ${item.sport}, ${item.date}`}
          style={({ pressed }) => pressed && { opacity: 0.95 }}
        >
          <View style={styles.cardTop}>
            <View style={styles.iconWrap}><Ionicons name={item.icon} size={control.iconMd} color={colors.primary} /></View>
            <View style={styles.titleWrap}>
              <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={2}>{item.subtitle}</Text>
            </View>
            <View style={styles.typeBadge}><Text style={styles.typeText}>{categoryLabel(item.type)}</Text></View>
          </View>
          <View style={styles.metaRow}>
            <View style={styles.metaItem}><Ionicons name="football-outline" size={control.iconSm} color={colors.primary} /><Text style={styles.metaText}>{item.sport} · {item.details}</Text></View>
            <View style={styles.metaItem}><Ionicons name="calendar-outline" size={control.iconSm} color={colors.primary} /><Text style={styles.metaText}>{item.date}</Text></View>
            <View style={styles.metaItem}><Ionicons name="location-outline" size={control.iconSm} color={colors.primary} /><Text style={styles.metaText} numberOfLines={2}>{item.venue}</Text></View>
          </View>
        </Pressable>

        {item.venue ? (
          <GroundLocationActions
            groundName={item.venue}
            userLocation={userLocation}
            compact
            hideTitle
          />
        ) : null}

        <Pressable
          style={styles.cardFooter}
          accessibilityRole="button"
          accessibilityLabel={tx('View challenge', 'चुनौती हेर्नुहोस्')}
          onPress={() => openDetail(item)}
        >
          <Text style={styles.actionText}>{tx('View challenge', 'चुनौती हेर्नुहोस्')}</Text>
          <Ionicons name="arrow-forward" size={control.iconMd} color={colors.primary} />
        </Pressable>
      </View>
    ),
    [styles, openDetail, categoryLabel, tx, userLocation, colors],
  );

  const listHeader = (
    <View>
      {!isOnline ? (
        <View style={styles.offlineRow} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>{tx('You are offline. Showing cached challenges.', 'तपाईं अफलाइन हुनुहुन्छ। भण्डारण गरिएका चुनौती देखाइरहेका छौं।')}</Text>
        </View>
      ) : null}
      <Text style={styles.subtitle}>{tx('Browse live open challenges and matches near you.', 'तपाईंनजिकैका प्रत्यक्ष खुला चुनौती र खेलहरू हेर्नुहोस्।')}</Text>

      <View style={styles.searchBox}>
        <Input
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={tx('Search team, sport, or ground...', 'टोली, खेल वा मैदान खोज्नुहोस्...')}
          leftIcon="search"
          rightIcon={searchQuery ? 'close-circle' : undefined}
          onRightIconPress={searchQuery ? () => setSearchQuery('') : undefined}
          autoCapitalize="none"
          returnKeyType="search"
        />
      </View>

      <View style={styles.categoryRow}>
        <Segmented
          options={categoryOptions.map((c) => ({ value: c.value, label: categoryLabel(c.value) }))}
          value={category}
          onChange={(v) => setCategory(v as Category)}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
        <Select
          label={tx('Sport', 'खेल')}
          style={styles.dropdownItem}
          value={sport}
          options={(['All sports', ...sportCatalog.map((item) => item.name)] as string[]).map((o) => ({ value: o, label: sportLabel(o) }))}
          onChange={(v) => setSport(v as Sport)}
          placeholder={tx('All sports', 'सबै खेल')}
          searchable
        />
        <Select
          label={tx('Date', 'मिति')}
          style={styles.dropdownItem}
          value={date}
          options={dates.map((o) => ({ value: o, label: dateLabel(o) }))}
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

  const listEmpty = error ? (
    <EmptyState
      emoji="📡"
      title={tx('Could not load challenges', 'चुनौती लोड गर्न सकिएन')}
      subtitle={error}
      actions={<Button label={tx('Retry', 'फेरि प्रयास')} variant="primary" onPress={() => void onRefresh()} />}
    />
  ) : (
    <EmptyState
      emoji="🔎"
      title={tx('No matches for these filters.', 'यी फिल्टरहरूका लागि कुनै खेल भेटिएन।')}
      actions={<Button label={tx('Post a Challenge', 'चुनौती पोस्ट गर्नुहोस्')} variant="primary" onPress={() => navigation.navigate('NewChallenge')} />}
    />
  );

  return (
    <Screen
      scroll={false}
      header={
        <View style={styles.header}>
          <IconButton icon="chevron-back" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={() => navigation.goBack()} />
          <View style={styles.headerTitleWrap}>
            <Text style={styles.title} numberOfLines={2}>{tx('Find a match', 'खेल खोज्नुहोस्')}</Text>
          </View>
          <View style={styles.headerActions}>
            <IconButton icon="refresh" accessibilityLabel={tx('Refresh', 'रिफ्रेस')} onPress={() => void onRefresh()} />
            <IconButton icon="add" accessibilityLabel={tx('Post new challenge', 'नयाँ चुनौती पोस्ट गर्नुहोस्')} onPress={() => navigation.navigate('NewChallenge')} />
            <IconButton icon="options-outline" accessibilityLabel={tx('Search filters', 'खोज फिल्टर')} onPress={() => navigation.navigate('SearchFilters')} />
            <Button
              icon="map-outline"
              label={tx('Map', 'नक्सा')}
              size="sm"
              accessibilityLabel={tx('Map view', 'नक्सा दृश्य')}
              onPress={() => navigation.navigate('MapView')}
            />
          </View>
        </View>
      }
    >
      <VirtualizedList
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        data={visibleListings}
        loading={false}
        error={null}
        keyOf={(item) => item.id}
        renderItem={renderListingCard}
        onEndReached={undefined}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
      />
    </Screen>
  );
}
