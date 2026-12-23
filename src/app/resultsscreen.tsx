import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { control } from '@/theme/colors';
import { screenColumn } from '@/lib/responsive';
import { Screen, EmptyState, ErrorState, IconButton, Select, Skeleton, Pill, Button, VirtualizedList } from '@/components/ui';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useResponsive } from '@/lib/responsive';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type Played = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  my_team_name: string;
  opponent_name: string;
  my_score: number | null;
  opponent_score: number | null;
  result: 'won' | 'lost' | 'draw' | 'no_result' | null;
  result_status: string | null;
};

type ResultFilter = 'all' | 'won' | 'lost' | 'draw' | 'pending';

function resultPill(result: Played['result'], tx: (en: string, ne: string) => string) {
  if (result === 'won') return { label: tx('Won', 'जिते'), variant: 'success' as const };
  if (result === 'lost') return { label: tx('Lost', 'हारे'), variant: 'danger' as const };
  if (result === 'draw') return { label: tx('Draw', 'बराबरी'), variant: 'muted' as const };
  if (result === 'no_result') return { label: tx('No result', 'नतिजा छैन'), variant: 'warn' as const };
  return { label: tx('Awaiting result', 'नतिजा पर्खाइमा'), variant: 'warn' as const };
}

export default function ResultsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const { columns } = useResponsive();
  const { isOnline } = useNetworkStatus();
  const { location: userLocation } = useLiveUserLocation(true);
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 12,
        },
        headerTitleWrap: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
        headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold' },
        headerSub: { color: colors.textMuted, fontSize: 11.5, marginTop: 2 },
        container: { paddingHorizontal: 4, paddingBottom: 32 },
        list: { flex: 1 },
        columnWrapper: { gap: 10 },
        offlineBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.warningSoft,
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 10,
          marginTop: 8,
          marginBottom: 4,
        },
        offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
        searchRow: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          height: 40,
          marginTop: 8,
          gap: 8,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 13 },
        filterSelect: { width: 200, marginTop: 10, marginBottom: 4 },
        summary: { flexDirection: 'row', gap: 8, marginBottom: 12 },
        summaryCell: {
          flex: 1,
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingVertical: 10,
          alignItems: 'center',
        },
        summaryValue: { color: colors.text, fontSize: 18, fontWeight: '800' },
        summaryLabel: {
          color: colors.textMuted,
          fontSize: 10.5,
          fontWeight: '700',
          textTransform: 'uppercase',
          letterSpacing: 0.5,
          marginTop: 2,
        },
        card: {
          backgroundColor: colors.surface,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 14,
          marginBottom: 10,
        },
        cardPressed: { opacity: 0.9 },
        top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        date: { color: colors.textMuted, fontSize: 11.5 },
        spacer: { flex: 1 },
        teams: { color: colors.text, fontSize: 14.5, fontWeight: '700', marginTop: 8 },
        scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
        score: { color: colors.text, fontSize: 16, fontWeight: '800' },
        venue: { color: colors.textMuted, fontSize: 11.5, marginTop: 6 },
        rowActions: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
        hint: { color: colors.textMuted, fontSize: 11.5, lineHeight: 17, marginTop: 4 },
      }),
    [colors],
  );

  const [rows, setRows] = useState<Played[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ResultFilter>('all');

  const fetchResults = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    if (!isSupabaseConfigured) {
      setRows([]);
      setLoadError(tx('Results are temporarily unavailable. Please try again later.', 'नतिजाहरू अस्थायी रूपमा अनुपलब्ध छन्। कृपया पछि फेरि प्रयास गर्नुहोस्।'));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const { data, error } = await cachedRpc('list_my_matches', {
        p_tab: 'played',
        p_limit: 50,
        p_offset: 0,
      }, 12000);
      if (error) throw error;
      setRows((data ?? []) as Played[]);
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void fetchResults(false);
    }, [fetchResults]),
  );

  const tally = useMemo(() => {
    let won = 0;
    let lost = 0;
    let draw = 0;
    let pending = 0;
    for (const row of rows) {
      if (row.result === 'won') won += 1;
      else if (row.result === 'lost') lost += 1;
      else if (row.result === 'draw') draw += 1;
      if (row.result_status !== 'confirmed') pending += 1;
    }
    return { won, lost, draw, pending };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === 'won' && row.result !== 'won') return false;
      if (filter === 'lost' && row.result !== 'lost') return false;
      if (filter === 'draw' && row.result !== 'draw') return false;
      if (filter === 'pending' && row.result_status === 'confirmed') return false;
      if (!q) return true;
      return (
        row.my_team_name.toLowerCase().includes(q) ||
        row.opponent_name.toLowerCase().includes(q) ||
        row.ground_name.toLowerCase().includes(q)
      );
    });
  }, [rows, filter, search]);

  const onRefresh = useCallback(() => {
    void fetchResults(true);
  }, [fetchResults]);

  const keyOfResult = useCallback((row: Played) => row.match_id, []);

  const renderResultCard = useCallback(
    (row: Played) => {
      const pill = resultPill(row.result, tx);
      const pending = row.result_status !== 'confirmed';
      return (
        <View style={styles.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${row.my_team_name} ${tx('vs', 'बनाम')} ${row.opponent_name}`}
            onPress={() => navigation.navigate('MatchDetails', { id: row.match_id })}
            style={({ pressed }) => [pressed && styles.cardPressed]}
          >
            <View style={styles.top}>
              <Text style={styles.date}>
                {new Date(row.starts_at).toLocaleDateString('en-NP', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </Text>
              <View style={styles.spacer} />
              <Pill label={pill.label} variant={pill.variant} />
              {row.result_status && row.result_status !== 'confirmed' ? (
                <Pill label={row.result_status} variant="warn" />
              ) : null}
            </View>
            <Text style={styles.teams} numberOfLines={2}>
              {row.my_team_name} {tx('vs', 'बनाम')} {row.opponent_name}
            </Text>
            <View style={styles.scoreRow}>
              <Ionicons name="trophy-outline" size={14} color={colors.accent} />
              <Text style={styles.score}>
                {row.my_score != null && row.opponent_score != null
                  ? `${row.my_score} – ${row.opponent_score}`
                  : tx('Score pending', 'स्कोर पर्खिरेको')}
              </Text>
            </View>
            <Text style={styles.venue} numberOfLines={2}>
              {row.ground_name}
            </Text>
          </Pressable>

          <GroundLocationActions
            groundName={row.ground_name}
            userLocation={userLocation}
            compact
            hideTitle
          />

          <View style={styles.rowActions}>
            <Button
              label={pending ? tx('Submit / view score', 'स्कोर पेश / हेर्नुहोस्') : tx('Match report', 'खेल रिपोर्ट')}
              variant={pending ? 'primary' : 'outline'}
              size="sm"
              onPress={() => {
                if (pending) {
                  navigation.navigate('MatchResultSubmit', { matchId: row.match_id });
                } else {
                  navigation.navigate('MatchDetails', { id: row.match_id });
                }
              }}
            />
            {!pending ? (
              <Button
                label={tx('Rate match', 'खेल मूल्याङ्कन')}
                variant="outline"
                size="sm"
                onPress={() => navigation.navigate('MatchRating', { matchId: row.match_id })}
              />
            ) : null}
          </View>
        </View>
      );
    },
    [styles, colors, navigation, tx, userLocation],
  );

  const listHeader = (
    <View>
      {!isOnline ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>{tx('Offline — showing cached results.', 'अफलाइन — भण्डारित नतिजाहरू देखाइँदैछ।')}</Text>
        </View>
      ) : null}
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={tx('Search team or ground...', 'टोली वा मैदान खोज्नुहोस्...')}
          placeholderTextColor={colors.textPlaceholder}
          value={search}
          onChangeText={setSearch}
        />
        {search ? (
          <IconButton icon="close-circle" size="sm" accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')} onPress={() => setSearch('')} />
        ) : null}
      </View>

      <Select
        label={tx('Result', 'नतिजा')}
        style={styles.filterSelect}
        value={filter}
        options={[
          { value: 'all', label: `${tx('All', 'सबै')} (${rows.length})` },
          { value: 'won', label: `${tx('Won', 'जिते')} (${tally.won})` },
          { value: 'draw', label: `${tx('Draw', 'बराबरी')} (${tally.draw})` },
          { value: 'lost', label: `${tx('Lost', 'हारे')} (${tally.lost})` },
          { value: 'pending', label: `${tx('Pending', 'पर्खिरेको')} (${tally.pending})` },
        ]}
        onChange={(v) => setFilter(v as ResultFilter)}
      />

      <View style={styles.summary}>
        <View style={styles.summaryCell}>
          <Text style={[styles.summaryValue, { color: colors.success }]}>{tally.won}</Text>
          <Text style={styles.summaryLabel}>{tx('Won', 'जिते')}</Text>
        </View>
        <View style={styles.summaryCell}>
          <Text style={[styles.summaryValue, { color: colors.text }]}>{tally.draw}</Text>
          <Text style={styles.summaryLabel}>{tx('Draw', 'बराबरी')}</Text>
        </View>
        <View style={styles.summaryCell}>
          <Text style={[styles.summaryValue, { color: colors.dangerSoft }]}>{tally.lost}</Text>
          <Text style={styles.summaryLabel}>{tx('Lost', 'हारे')}</Text>
        </View>
      </View>
    </View>
  );

  return (
    <Screen
      header={
        <View style={styles.header}>
          <IconButton icon="chevron-back" size="lg" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack} />
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>{tx('Results', 'नतिजाहरू')}</Text>
            <Text style={styles.headerSub}>{tx('Completed matches and confirmed scores', 'सकिएका खेलहरू र पुष्टि भएका स्कोर')}</Text>
          </View>
          <IconButton
            icon="create-outline"
            size="md"
            accessibilityLabel={rows.some((r) => r.result_status !== 'confirmed') ? tx('Submit pending match result', 'पर्खिरेको नतिजा पेश गर्नुहोस्') : tx('Manage matches', 'खेलहरू व्यवस्थापन')}
            onPress={() => {
              const firstPending = rows.find((r) => r.result_status !== 'confirmed');
              if (firstPending) {
                navigation.navigate('MatchResultSubmit', { matchId: firstPending.match_id });
              } else {
                navigation.navigate('ManageMatches');
              }
            }}
          />
        </View>
      }
      scroll={false}
    >
      {loading ? (
        <View style={styles.container}>
          <Skeleton lines={4} />
        </View>
      ) : loadError ? (
        <ErrorState
          title={tx('Could not load results', 'नतिजाहरू लोड गर्न सकिएन')}
          message={loadError}
          onRetry={() => void fetchResults(false)}
        />
      ) : !rows.length ? (
        <EmptyState
          emoji="🏁"
          title={tx('No results yet', 'अहिलेसम्म कुनै नतिजा छैन')}
          subtitle={tx('Once your matches finish and results are confirmed, they appear here.', 'तपाईंका खेल सकिँदा र नतिजा पुष्टि हुँदा यहाँ देखिनेछ।')}
          actions={
            <Button
              label={tx('Browse My Matches', 'मेरो खेलहरू हेर्नुहोस्')}
              variant="outline"
              size="sm"
              onPress={() => navigation.navigate('MyMatches')}
            />
          }
        />
      ) : (
        <VirtualizedList
          style={styles.list}
          data={filtered}
          loading={false}
          keyOf={keyOfResult}
          renderItem={renderResultCard}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? styles.columnWrapper : undefined}
          contentContainerStyle={[styles.container, screenColumn]}
          refreshing={refreshing}
          onRefresh={onRefresh}
          refreshTintColor={colors.accent}
          ListHeaderComponent={listHeader}
          ListFooterComponent={<Text style={styles.hint}>{tx('Scores show once a result is confirmed by both teams.', 'दुवै टोलीले नतिजा पुष्टि गरेपछि स्कोर देखिन्छ।')}</Text>}
          ListEmptyComponent={
            <EmptyState
              emoji="🔎"
              title={tx('No matching results', 'कुनै मिल्ने नतिजा छैन')}
              subtitle={tx('Try adjusting your search or filter.', 'आफ्नो खोज वा फिल्टर मिलाएर हेर्नुहोस्।')}
            />
          }
        />
      )}
    </Screen>
  );
}
