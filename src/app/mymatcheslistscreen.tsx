import { friendlyError } from '@/lib/errors';
import { useCallback, useState, useMemo, useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Input,
  Screen,
  ScreenHeader,
  Segmented,
  StatusPill,
  VirtualizedList,
  showConfirm,
  useToast,
  type StatusTone,
} from '@/components/ui';
import { cachedRpc, invalidateMatches, invalidateRpc } from '@/lib/queries';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useTheme } from '@/theme/theme-context';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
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
const tabTone: Record<MatchTab, StatusTone> = { Upcoming: 'info', Played: 'success', Cancelled: 'warn' };

export default function MyMatchesListScreen() {
  const { colors, spacing } = useTheme();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => language === 'ne' ? nepali : english, [language]);
  const tabLabel = useCallback((tab: MatchTab) =>
    tx(tab, tab === 'Upcoming' ? 'आगामी' : tab === 'Played' ? 'खेलेका' : 'रद्द'), [tx]);
  const styles = useMemo(() => StyleSheet.create({
    content: { paddingTop: spacing.base, paddingBottom: spacing.xl, flexGrow: 1 },
    filterBlock: { gap: spacing.md, marginBottom: spacing.lg },
    searchRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
    searchInput: { flex: 1 },
    matchCard: { marginBottom: spacing.md },
    matchTitle: { color: colors.text, fontWeight: '700', fontSize: 15 },
    matchMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
    matchGround: { color: colors.textMuted, fontSize: 11.5, marginTop: 3 },
    score: { color: colors.accent, marginTop: 6, fontWeight: '700' },
    cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.surfaceAlt, gap: spacing.sm, flexWrap: 'wrap' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    footer: { paddingVertical: spacing.base, alignItems: 'center' },
    errorWrap: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.huge },
    errorTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
    errorSub: { color: colors.textMuted, fontSize: 12, textAlign: 'center', maxWidth: 320 },
  }), [colors, spacing]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const [activeTab, setActiveTab] = useState<MatchTab>('Upcoming');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchMatches = useCallback(async (offset: number, limit: number) => {
    const { data, error: queryError } = await cachedRpc<MatchRow[]>('list_my_matches', {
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
          const { data, error: queryError } = await cachedRpc<MatchRow[]>('list_my_matches', {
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
  const listLoading = isSearching ? searchRows === null : loading;

  // Pull-to-refresh and realtime both want server-fresh data, so bust the cached
  // list_my_matches window first; a plain re-open stays a warm cache hit (0 requests).
  const refreshFresh = useCallback(() => {
    invalidateMatches();
    refresh();
  }, [refresh]);

  useRealtimeChannel({
    name: 'my-matches',
    table: 'matches',
    event: '*',
    onEvent: refreshFresh,
    debounceMs: 700,
    enabled: isSupabaseConfigured,
  });
  useRealtimeChannel({
    name: 'my-match-results',
    table: 'match_results',
    event: '*',
    onEvent: refreshFresh,
    debounceMs: 700,
    enabled: isSupabaseConfigured,
  });

  const cancelMatch = useCallback(async (matchId: string) => {
    const ok = await showConfirm({
      title: tx('Cancel match?', 'खेल रद्द गर्ने?'),
      message: tx('This will cancel the scheduled match for both teams.', 'यसले दुवै टोलीका लागि तालिकाबद्ध खेल रद्द गर्नेछ।'),
      confirmText: tx('Cancel match', 'खेल रद्द गर्नुहोस्'),
      cancelText: tx('Keep match', 'खेल राख्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    try { const { error: rpcError } = await supabase.rpc('cancel_match', { p_match_id: matchId }); if (rpcError) throw rpcError; toast.success(tx('Match cancelled successfully.', 'खेल सफलतापूर्वक रद्द भयो।')); invalidateMatches(); refresh(); } catch (cause) { const err = friendlyError(cause); toast.error(err, tx('Could not cancel match', 'खेल रद्द गर्न सकिएन'));  }
  }, [tx, toast, refresh]);

  const leaveMatch = useCallback(async (matchId: string) => {
    const ok = await showConfirm({
      title: tx('Leave match?', 'खेल छोड्ने?'),
      message: tx('You will be removed from the lineup and your team admins will be notified. Leaving within 6 hours of kick-off may affect your reliability rating.', 'तपाईं लाइनअपबाट हट्नुहुनेछ र टोली एडमिनहरूलाई सूचित गरिनेछ। खेल सुरु हुनुभन्दा ६ घण्टाभित्र छोड्दा तपाईंको विश्वसनीयता मूल्याङ्कनमा असर पर्न सक्छ।'),
      confirmText: tx('Leave match', 'खेल छोड्नुहोस्'),
      cancelText: tx('Stay in match', 'खेलमा बस्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    try {
      const { error: rpcError } = await supabase.rpc('leave_match', { p_match_id: matchId });
      if (rpcError) throw rpcError;
      toast.success(tx('You have left the match.', 'तपाईंले खेल छोड्नुभयो।'));
      invalidateRpc('get_match_lineup');
      invalidateMatches();
      refresh();
    } catch (cause) {
      const err = friendlyError(cause);
      toast.error(err, tx('Could not leave match', 'खेल छोड्न सकिएन'));
    }
  }, [tx, toast, refresh]);

  const openDetails = useCallback((matchId: string) => {
    navigation.navigate('MatchDetails', { id: matchId });
  }, [navigation]);

  const renderItem = useCallback((match: MatchRow) => {
    const date = new Date(match.starts_at);
    const score = match.my_score == null || match.opponent_score == null ? null : `${match.my_score} – ${match.opponent_score}`;
    return (
      <Card style={styles.matchCard} onPress={() => openDetails(match.match_id)}>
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
          <StatusPill label={match.status.replace('_', ' ')} tone={tabTone[activeTab]} />
          <View style={styles.actions}>
            <Button label={tx('Details', 'विवरण')} variant="outline" size="sm" onPress={() => openDetails(match.match_id)} />
            {activeTab === 'Upcoming' ? (
              <>
                <Button label={tx('Lineup', 'टोली सूची')} variant="outline" size="sm" onPress={() => navigation.navigate('Lineup', { matchId: match.match_id })} />
                <Button label={tx('Leave', 'छोड्नुहोस्')} variant="danger" size="sm" onPress={() => void leaveMatch(match.match_id)} />
                <Button label={tx('Cancel', 'रद्द')} variant="danger" size="sm" onPress={() => void cancelMatch(match.match_id)} />
              </>
            ) : null}
            {activeTab === 'Played' && match.result_status === 'confirmed' ? (
              <Button label={tx('Rate', 'मूल्याङ्कन')} variant="outline" size="sm" onPress={() => navigation.navigate('MatchRating', { matchId: match.match_id })} />
            ) : null}
            <Button
              label={activeTab === 'Played' ? tx('Result', 'नतिजा') : tx('Chat', 'कुराकानी')}
              variant="outline"
              size="sm"
              onPress={() => navigation.navigate(activeTab === 'Played' ? 'MatchResultSubmit' : 'MatchChat', { matchId: match.match_id })}
            />
          </View>
        </View>
      </Card>
    );
  }, [styles, tx, navigation, activeTab, cancelMatch, leaveMatch, openDetails, userLocation]);

  const listHeader = useMemo(() => (
    <View style={styles.filterBlock}>
      <View style={styles.searchRow}>
        <Input
          style={styles.searchInput}
          leftIcon="search-outline"
          placeholder={tx('Filter by team or ground...', 'टोली वा मैदान अनुसार फिल्टर...')}
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {searchQuery ? (
          <IconButton
            icon="close-circle-outline"
            size="sm"
            accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')}
            onPress={() => setSearchQuery('')}
          />
        ) : null}
      </View>
      <Segmented
        options={tabs.map((tab) => ({ label: tabLabel(tab), value: tab }))}
        value={activeTab}
        onChange={(value) => setActiveTab(value as MatchTab)}
      />
    </View>
  ), [styles, searchQuery, activeTab, tx, tabLabel]);

  const listEmpty = useMemo(() => {
    if (isSearching) {
      return (
        <EmptyState
          emoji="🔍"
          title={tx('No matching fixtures', 'कुनै मिल्ने खेल भेटिएन')}
          subtitle={tx('Try a different team, opponent or ground name.', 'अर्को टोली, प्रतिद्वन्द्वी वा मैदानको नाम प्रयास गर्नुहोस्।')}
        />
      );
    }
    if (listError) {
      return (
        <View style={styles.errorWrap}>
          <Text style={styles.errorTitle}>{tx('Matches unavailable', 'खेलहरू अनुपलब्ध')}</Text>
          <Text style={styles.errorSub}>{listError}</Text>
          <Button label={tx('Try Again', 'फेरि प्रयास')} variant="outline" size="sm" onPress={() => void refresh()} style={{ marginTop: spacing.sm }} />
        </View>
      );
    }
    return (
      <EmptyState
        emoji="📅"
        title={searchQuery
          ? tx('No matching fixtures', 'कुनै मिल्ने खेल भेटिएन')
          : activeTab === 'Upcoming'
            ? tx('No upcoming matches', 'कुनै आगामी खेल छैन')
            : activeTab === 'Played'
              ? tx('No played matches', 'कुनै खेलेको खेल छैन')
              : tx('No cancelled matches', 'कुनै रद्द खेल छैन')}
        subtitle={searchQuery
          ? tx('Try clearing the search box.', 'खोज बक्स खाली गरेर हेर्नुहोस्।')
          : activeTab === 'Upcoming'
            ? tx('Create or join a challenge to schedule a match.', 'खेल तालिकाबद्ध गर्न चुनौती सिर्जना गर्नुहोस् वा सामेल हुनुहोस्।')
            : tx('Your match history will appear here.', 'तपाईंको खेल इतिहास यहाँ देखिनेछ।')}
        actions={activeTab === 'Upcoming' && !searchQuery ? (
          <Button
            label={tx('Publish a match', 'खेल प्रकाशित गर्नुहोस्')}
            variant="primary"
            size="sm"
            style={{ marginTop: spacing.sm }}
            onPress={() => navigation.navigate('CreateMatch')}
          />
        ) : undefined}
      />
    );
  }, [isSearching, listError, searchQuery, activeTab, tx, styles, spacing, navigation, refresh]);

  const listFooter = !isSearching && loadingMore ? (
    <View style={styles.footer}>
      <ActivityIndicator size="small" color={colors.accent} />
    </View>
  ) : null;

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('My matches', 'मेरो खेलहरू')}
          left={<IconButton icon="chevron-back" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack} />}
          right={<IconButton icon="add-circle-outline" accessibilityLabel={tx('Publish new match', 'नयाँ खेल प्रकाशित गर्नुहोस्')} onPress={() => navigation.navigate('CreateMatch')} />}
        />
      }
    >
      <VirtualizedList<MatchRow>
        style={{ flex: 1 }}
        data={displayRows}
        loading={listLoading}
        error={null}
        keyOf={(match) => match.match_id}
        renderItem={renderItem}
        extraData={{ activeTab, searchQuery }}
        contentContainerStyle={styles.content}
        skeleton={4}
        skeletonVariant="card"
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        ListEmptyComponent={listEmpty}
        refreshing={status === 'loading' && rows.length > 0}
        onRefresh={() => { void refreshFresh(); }}
        refreshTintColor={colors.accent}
        onEndReached={() => { if (!isSearching) loadMore(); }}
      />
    </Screen>
  );
}
