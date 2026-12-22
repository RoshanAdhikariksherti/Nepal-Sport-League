import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { useSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { Button, EmptyState, ErrorState, Select } from '@/components/ui';
import { useLanguage } from '@/lib/i18n';

type League = {
  id: string;
  name: string;
  sport_id: number;
  status: string;
  starts_on: string;
  ends_on: string;
  description: string | null;
};

export default function LeagueScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, marginHorizontal: 16, marginBottom: 10 },
    searchInput: { flex: 1, color: colors.text, fontSize: 13 },
    filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12, flexWrap: 'wrap' },
    filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: colors.surface },
    activeFilterChip: { backgroundColor: colors.accent },
    filterText: { color: colors.textSecondary, fontSize: 12 },
    activeFilterText: commonStyles.primaryButtonText,
    dropdownRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 2, marginBottom: 12 },
    dropdownItem: { width: 160, marginBottom: 0 },
    loader: commonStyles.loader,
    list: { padding: 16, paddingBottom: 32 },
    card: commonStyles.card,
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    sportBadge: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
    sportBadgeText: { color: colors.accent, fontSize: 11, fontWeight: '600' },
    statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
    statusText: { fontSize: 10, fontWeight: 'bold' },
    leagueName: { color: colors.text, fontSize: 17, fontWeight: 'bold', marginBottom: 6 },
    description: { color: colors.textMuted, fontSize: 13, lineHeight: 18, marginBottom: 10 },
    dates: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
    datesText: { color: colors.textMuted, fontSize: 12 },
    cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border },
    footerLink: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    secondaryText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
    viewText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  }), [colors]);

  const statusLabel = (s: string) => {
    const cap = s.charAt(0).toUpperCase() + s.slice(1);
    const ne = s === 'all' ? 'सबै' : s === 'upcoming' ? 'आगामी' : s === 'active' ? 'सक्रिय' : s === 'finished' ? 'सम्पन्न' : s === 'cancelled' ? 'रद्द' : cap;
    return tx(cap, ne);
  };

  const navigation = useAppNavigation();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const { sports } = useSports();
  const [leagues, setLeagues] = useState<League[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [activeSport, setActiveSport] = useState<number | null>(null);
  const [activeStatus, setActiveStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchLeagues = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    if (!isSupabaseConfigured) {
      setLeagues([]); setError(tx('Leagues are temporarily unavailable.', 'लिगहरू अस्थायी रूपमा अनुपलब्ध छन्।'));
      setLoading(false); setRefreshing(false);
      return;
    }
    try {
      const { data, error: rpcError } = await cachedRpc('list_leagues', {
        p_sport: activeSport,
        p_status: activeStatus === 'all' ? null : activeStatus,
      }, 20000);
      if (rpcError) throw rpcError;
      setLeagues((data ?? []) as League[]);
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeSport, activeStatus, tx]);

  useFocusEffect(useCallback(() => {
    void fetchLeagues();
  }, [fetchLeagues]));

  const onRefresh = useCallback(() => {
    void fetchLeagues(true);
  }, [fetchLeagues]);

  const filteredLeagues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return leagues;
    return leagues.filter(
      (l) => l.name.toLowerCase().includes(q) || (l.description && l.description.toLowerCase().includes(q)),
    );
  }, [leagues, searchQuery]);

  const statusColors: Record<string, string> = { upcoming: colors.accentGreen, active: colors.accent, finished: colors.textPlaceholder, cancelled: colors.danger };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('Leagues', 'लिगहरू')}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Create tournament" onPress={() => navigation.navigate('CreateTournament')}>
          <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <View style={[styles.searchBar, screenColumn]}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={tx('Search leagues...', 'लिगहरू खोज्नुहोस्...')}
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Status filter */}
      <View style={[styles.filterRow, screenColumn]}>
        {['all', 'upcoming', 'active', 'finished'].map((status) => (
          <TouchableOpacity key={status} style={[styles.filterChip, activeStatus === status && styles.activeFilterChip]} onPress={() => setActiveStatus(status)}>
            <Text style={[styles.filterText, activeStatus === status && styles.activeFilterText]}>{statusLabel(status)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Sport filter */}
      {sports.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
          <Select
            label={tx('Sport', 'खेल')}
            style={styles.dropdownItem}
            value={activeSport === null ? 'all' : String(activeSport)}
            options={[
              { value: 'all', label: tx('All sports', 'सबै खेलहरू') },
              ...sports.map((sport) => ({ value: String(sport.id), label: sport.name })),
            ]}
            onChange={(v) => setActiveSport(v === 'all' ? null : Number(v))}
            placeholder={tx('All sports', 'सबै खेलहरू')}
            searchable
          />
        </ScrollView>
      ) : null}

      {loading ? <ListSkeleton rows={4} /> : (
        <FlatList
          data={filteredLeagues}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            error ? (
              <ErrorState title={tx('Could not load leagues', 'लिगहरू लोड गर्न सकिएन')} message={error} onRetry={() => void fetchLeagues()} />
            ) : (
              <EmptyState
                emoji="🏆"
                title={tx('No leagues found', 'कुनै लिग भेटिएन')}
                subtitle={searchQuery || activeStatus !== 'all' || activeSport !== null ? tx('Try adjusting your filters or search query.', 'आफ्नो फिल्टर वा खोज समायोजन गर्नुहोस्।') : tx('No leagues or tournaments have been created yet.', 'अहिलेसम्म कुनै लिग वा प्रतियोगिता बनाइएको छैन।')}
                actions={<Button label={tx('Create Tournament', 'प्रतियोगिता बनाउनुहोस्')} size="sm" onPress={() => navigation.navigate('CreateTournament')} />}
              />
            )
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`${view === 'bracket' ? 'View bracket for' : 'View standings for'} ${item.name}`}
              style={styles.card}
              onPress={() => view === 'bracket' ? navigation.navigate('Bracket', { id: item.id }) : navigation.navigate('LeagueStandings', { leagueId: item.id })}
            >
              <View style={styles.cardTop}>
                <View style={styles.sportBadge}>
                  <Text style={styles.sportBadgeText}>{sportName(sports, item.sport_id)}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: `${statusColors[item.status] ?? colors.textPlaceholder}22` }]}>
                  <Text style={[styles.statusText, { color: statusColors[item.status] ?? colors.textPlaceholder }]}>{statusLabel(item.status).toUpperCase()}</Text>
                </View>
              </View>
              <Text style={styles.leagueName}>{item.name}</Text>
              {item.description ? <Text style={styles.description} numberOfLines={2}>{item.description}</Text> : null}
              <View style={styles.dates}>
                <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
                <Text style={styles.datesText}>{new Date(item.starts_on).toLocaleDateString()} – {new Date(item.ends_on).toLocaleDateString()}</Text>
              </View>
              <View style={styles.cardFooter}>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.footerLink}
                  onPress={() => navigation.navigate('TournamentDetails', { id: item.id })}
                >
                  <Ionicons name="information-circle-outline" size={15} color={colors.textSecondary} />
                  <Text style={styles.secondaryText}>{tx('Details', 'विवरण')}</Text>
                </TouchableOpacity>
                <View style={styles.footerLink}>
                  <Text style={styles.viewText}>{view === 'bracket' ? tx('View bracket', 'ब्राकेट हेर्नुहोस्') : tx('View standings', 'अङ्कतालिका हेर्नुहोस्')}</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.accent} />
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}
