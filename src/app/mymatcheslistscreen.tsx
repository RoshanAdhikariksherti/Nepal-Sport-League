import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo, useEffect } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Button, useToast } from '@/components/ui';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type MatchRow = {
  match_id: string;
  status: string;
  sport_id: number;
  starts_at: string;
  ground_name: string;
  format: string | null;
  my_team_id: string;
  my_team_name: string;
  opponent_team_id: string;
  opponent_name: string;
  my_score: number | null;
  opponent_score: number | null;
  result: string | null;
  result_status: string | null;
  cancel_reason: string | null;
};
type MatchTab = 'Upcoming' | 'Played' | 'Cancelled';
const tabs: MatchTab[] = ['Upcoming', 'Played', 'Cancelled'];
const statusToTab: Record<MatchTab, string> = { Upcoming: 'upcoming', Played: 'played', Cancelled: 'cancelled' };

export default function MyMatchesListScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const tabLabel = (tab: MatchTab) =>
    tx(tab, tab === 'Upcoming' ? 'आगामी' : tab === 'Played' ? 'खेलेका' : 'रद्द');
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    content: { padding: 16, paddingBottom: 24, flexGrow: 1 },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      height: 40,
      marginBottom: 12,
      gap: 8,
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 13 },
    tabContainer: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 8, padding: 4, marginBottom: 14 },
    tabButton: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
    activeTabButton: { backgroundColor: colors.accent },
    tabText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
    activeTabText: { color: colors.onPrimary },
    matchCard: { backgroundColor: colors.surface, borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: colors.border },
    matchTitle: { color: colors.text, fontWeight: 'bold', fontSize: 15 },
    matchMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
    matchGround: { color: colors.textMuted, fontSize: 11.5, marginTop: 3 },
    score: { color: colors.accent, marginTop: 6, fontWeight: 'bold' },
    cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.surfaceAlt, gap: 8, flexWrap: 'wrap' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    statusConfirmed: { color: colors.accent, fontWeight: 'bold', fontSize: 12, textTransform: 'capitalize' },
    statusWaiting: { color: colors.warningAccent, fontWeight: 'bold', fontSize: 12, textTransform: 'capitalize' },
    statusCompleted: { color: colors.accentGreen, fontWeight: 'bold', fontSize: 12, textTransform: 'capitalize' },
    viewBtn: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 6 },
    viewBtnText: { color: colors.text, fontSize: 11, fontWeight: '600' },
    emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, gap: 8 },
    emptyTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
    emptySub: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const [activeTab, setActiveTab] = useState<MatchTab>('Upcoming');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchMatches = useCallback(async (offset: number, limit: number) => {
    const { data, error: queryError } = await supabase.rpc('list_my_matches', {
      p_tab: statusToTab[activeTab],
      p_limit: limit,
      p_offset: offset,
    });
    if (queryError) throw queryError;
    return { rows: (data ?? []) as MatchRow[] };
  }, [activeTab]);

  const {
    items: rows,
    status,
    error,
    loadingMore,
    loadMore,
    refresh,
  } = usePaginatedList<MatchRow>({
    queryKey: activeTab,
    fetchPage: fetchMatches,
    getKey: (match) => match.match_id,
    pageSize: 20,
    enabled: isSupabaseConfigured,
  });
  const loading = status === 'loading';
  const listError = isSupabaseConfigured ? error : tx('Your matches are temporarily unavailable. Please try again later.', 'तपाईंका खेलहरू अस्थायी रूपमा अनुपलब्ध छन्। कृपया पछि फेरि प्रयास गर्नुहोस्।');

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (m) =>
        m.my_team_name.toLowerCase().includes(q) ||
        m.opponent_name.toLowerCase().includes(q) ||
        m.ground_name.toLowerCase().includes(q),
    );
  }, [rows, searchQuery]);

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const isSearching = trimmedSearch.length > 0;

  // Client-only search: fetch the tab's full window (the list_my_matches RPC caps a
  // single call at 50 rows) and filter locally, so a query is not limited to the rows
  // already paged in. Unlimited server-side search needs a p_query param (a migration).
  const [searchState, setSearchState] = useState<{ q: string; rows: MatchRow[] | null }>({ q: '', rows: null });
  useEffect(() => {
    if (!isSearching || !isSupabaseConfigured) return;
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { data, error: queryError } = await supabase.rpc('list_my_matches', {
            p_tab: statusToTab[activeTab],
            p_limit: 50,
            p_offset: 0,
          });
          if (!active) return;
          if (queryError) { setSearchState({ q: trimmedSearch, rows: [] }); return; }
          const all = (data ?? []) as MatchRow[];
          setSearchState({
            q: trimmedSearch,
            rows: all.filter((m) =>
              m.my_team_name.toLowerCase().includes(trimmedSearch) ||
              m.opponent_name.toLowerCase().includes(trimmedSearch) ||
              m.ground_name.toLowerCase().includes(trimmedSearch),
            ),
          });
        } catch {
          if (active) setSearchState({ q: trimmedSearch, rows: [] });
        }
      })();
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [isSearching, trimmedSearch, activeTab]);

  // Results only count when they belong to the query currently typed; otherwise the
  // list is still fetching for this query, so we show the skeleton.
  const searchRows = isSearching && searchState.q === trimmedSearch ? searchState.rows : null;
  const displayRows = isSearching ? (searchRows ?? []) : filteredRows;

  useFocusEffect(useCallback(() => {
    if (!isSupabaseConfigured) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { refresh(); }, 700);
    };
    const channel = supabase.channel('my-matches')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_results' }, schedule)
      .subscribe(realtimeStatusLogger('my-matches'));
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [refresh]));

  const cancelMatch = (matchId: string) => Alert.alert(tx('Cancel match?', 'खेल रद्द गर्ने?'), tx('This will cancel the scheduled match for both teams.', 'यसले दुवै टोलीका लागि तालिकाबद्ध खेल रद्द गर्नेछ।'), [
    { text: tx('Keep match', 'खेल राख्नुहोस्'), style: 'cancel' },
    { text: tx('Cancel match', 'खेल रद्द गर्नुहोस्'), style: 'destructive', onPress: () => { void (async () => { try { const { error: rpcError } = await supabase.rpc('cancel_match', { p_match_id: matchId }); if (rpcError) throw rpcError; toast.success(tx('Match cancelled successfully.', 'खेल सफलतापूर्वक रद्द भयो।')); refresh(); } catch (cause) { const err = friendlyError(cause); toast.error(err, tx('Could not cancel match', 'खेल रद्द गर्न सकिएन')); Alert.alert(tx('Could not cancel match', 'खेल रद्द गर्न सकिएन'), err); } })(); } },
  ]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('My matches', 'मेरो खेलहरू')}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tx('Publish new match', 'नयाँ खेल प्रकाशित गर्नुहोस्')}
          onPress={() => navigation.navigate('CreateMatch')}
        >
          <Ionicons name="add-circle-outline" size={26} color={colors.accent} />
        </TouchableOpacity>
      </View>
      <FlatList
        data={displayRows}
        keyExtractor={(item) => item.match_id}
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={status === 'loading' && rows.length > 0} onRefresh={() => { void refresh(); }} tintColor={colors.accent} />}
        {...listPerfProps}
        onEndReached={() => { if (!isSearching) loadMore(); }}
        onEndReachedThreshold={listEndReachedThreshold}
        ListHeaderComponent={
          <View>
            <View style={styles.searchRow}>
              <Ionicons name="search-outline" size={16} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder={tx('Filter by team or ground...', 'टोली वा मैदान अनुसार फिल्टर...')}
                placeholderTextColor={colors.textPlaceholder}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.tabContainer}>
              {tabs.map((tab) => (
                <TouchableOpacity
                  key={tab}
                  style={[styles.tabButton, activeTab === tab && styles.activeTabButton]}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tabLabel(tab)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        }
        ListFooterComponent={!isSearching && loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 16 }} /> : null}
        ListEmptyComponent={
          isSearching ? (
            searchRows === null ? (
              <ListSkeleton rows={4} />
            ) : (
              <View style={styles.emptyWrap}>
                <Ionicons name="search-outline" size={40} color={colors.textPlaceholder} />
                <Text style={styles.emptyTitle}>{tx('No matching fixtures', 'कुनै मिल्ने खेल भेटिएन')}</Text>
                <Text style={styles.emptySub}>{tx('Try a different team, opponent or ground name.', 'अर्को टोली, प्रतिद्वन्द्वी वा मैदानको नाम प्रयास गर्नुहोस्।')}</Text>
              </View>
            )
          ) : loading ? (
            <ListSkeleton rows={4} />
          ) : listError ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>{tx('Matches unavailable', 'खेलहरू अनुपलब्ध')}</Text>
              <Text style={styles.emptySub}>{listError}</Text>
              <Button label={tx('Try Again', 'फेरि प्रयास')} variant="outline" size="sm" onPress={() => void refresh()} style={{ marginTop: 8 }} />
            </View>
          ) : (
            <View style={styles.emptyWrap}>
              <Ionicons name="calendar-outline" size={40} color={colors.textPlaceholder} />
              <Text style={styles.emptyTitle}>
                {searchQuery
                  ? tx('No matching fixtures', 'कुनै मिल्ने खेल भेटिएन')
                  : activeTab === 'Upcoming'
                    ? tx('No upcoming matches', 'कुनै आगामी खेल छैन')
                    : activeTab === 'Played'
                      ? tx('No played matches', 'कुनै खेलेको खेल छैन')
                      : tx('No cancelled matches', 'कुनै रद्द खेल छैन')}
              </Text>
              <Text style={styles.emptySub}>
                {searchQuery
                  ? tx('Try clearing the search box.', 'खोज बक्स खाली गरेर हेर्नुहोस्।')
                  : activeTab === 'Upcoming'
                    ? tx('Create or join a challenge to schedule a match.', 'खेल तालिकाबद्ध गर्न चुनौती सिर्जना गर्नुहोस् वा सामेल हुनुहोस्।')
                    : tx('Your match history will appear here.', 'तपाईंको खेल इतिहास यहाँ देखिनेछ।')}
              </Text>
              {activeTab === 'Upcoming' && !searchQuery ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={{ marginTop: 8, backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 8 }}
                  onPress={() => navigation.navigate('CreateMatch')}
                >
                  <Text style={{ color: colors.onPrimary, fontWeight: 'bold', fontSize: 13 }}>{tx('Publish a match', 'खेल प्रकाशित गर्नुहोस्')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )
        }
        renderItem={({ item: match }) => {
          const date = new Date(match.starts_at);
          const score = match.my_score == null || match.opponent_score == null ? null : `${match.my_score} – ${match.opponent_score}`;
          return (
            <TouchableOpacity
              activeOpacity={0.85}
              accessibilityRole="button"
              style={styles.matchCard}
              onPress={() => navigation.navigate('MatchDetails', { id: match.match_id })}
            >
              <Text style={styles.matchTitle}>{match.my_team_name} {tx('vs', 'बनाम')} {match.opponent_name}</Text>
              <Text style={styles.matchMeta}>{date.toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} {match.format ? `· ${match.format}` : ''}</Text>
              <Text style={styles.matchGround}>{match.ground_name}</Text>
              {score ? <Text style={styles.score}>{score}{match.result ? ` · ${match.result}` : ''}</Text> : null}

              <GroundLocationActions
                groundName={match.ground_name}
                userLocation={userLocation}
                compact
                hideTitle
              />

              <View style={styles.cardBottom}>
                <Text style={activeTab === 'Upcoming' ? styles.statusConfirmed : activeTab === 'Played' ? styles.statusCompleted : styles.statusWaiting}>
                  {match.status.replace('_', ' ')}
                </Text>
                <View style={styles.actions}>
                  <TouchableOpacity style={styles.viewBtn} onPress={() => navigation.navigate('MatchDetails', { id: match.match_id })}>
                    <Text style={styles.viewBtnText}>{tx('Details', 'विवरण')}</Text>
                  </TouchableOpacity>
                  {activeTab === 'Upcoming' ? (
                    <>
                      <TouchableOpacity style={styles.viewBtn} onPress={() => navigation.navigate('Lineup', { matchId: match.match_id })}>
                        <Text style={styles.viewBtnText}>{tx('Lineup', 'टोली सूची')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.viewBtn} onPress={() => cancelMatch(match.match_id)}>
                        <Text style={styles.viewBtnText}>{tx('Cancel', 'रद्द')}</Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                  {activeTab === 'Played' && match.result_status === 'confirmed' ? (
                    <TouchableOpacity style={styles.viewBtn} onPress={() => navigation.navigate('MatchRating', { matchId: match.match_id })}>
                      <Text style={styles.viewBtnText}>{tx('Rate', 'मूल्याङ्कन')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={styles.viewBtn}
                    onPress={() => navigation.navigate(activeTab === 'Played' ? 'MatchResultSubmit' : 'MatchChat', { matchId: match.match_id })}
                  >
                    <Text style={styles.viewBtnText}>{activeTab === 'Played' ? tx('Result', 'नतिजा') : tx('Chat', 'कुराकानी')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </SafeAreaView>
  );
}
