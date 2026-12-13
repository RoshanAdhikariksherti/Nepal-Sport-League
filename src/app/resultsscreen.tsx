import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { Screen, EmptyState, ErrorState, Skeleton, Pill, Button, Chip } from '@/components/ui';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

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

function resultPill(result: Played['result']) {
  if (result === 'won') return { label: 'Won', variant: 'success' as const };
  if (result === 'lost') return { label: 'Lost', variant: 'danger' as const };
  if (result === 'draw') return { label: 'Draw', variant: 'muted' as const };
  if (result === 'no_result') return { label: 'No result', variant: 'warn' as const };
  return { label: 'Awaiting result', variant: 'warn' as const };
}

export default function ResultsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const { location: userLocation } = useLiveUserLocation(true);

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
        headerBtn: {
          width: 36,
          height: 36,
          alignItems: 'center',
          justifyContent: 'center',
        },
        headerTitleWrap: { flex: 1, alignItems: 'center' },
        headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold' },
        headerSub: { color: colors.textMuted, fontSize: 11.5, marginTop: 2 },
        container: { paddingHorizontal: 4, paddingBottom: 32 },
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
        filterRow: { flexDirection: 'row', gap: 7, paddingVertical: 10 },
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
    try {
      const { data, error } = await supabase.rpc('list_my_matches', {
        p_tab: 'played',
        p_limit: 50,
        p_offset: 0,
      });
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

  return (
    <Screen
      header={
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.headerBtn}
            onPress={navigation.goBack}
          >
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>Results</Text>
            <Text style={styles.headerSub}>Completed matches and confirmed scores</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={rows.some((r) => r.result_status !== 'confirmed') ? 'Submit pending match result' : 'Manage matches'}
            style={styles.headerBtn}
            onPress={() => {
              const firstPending = rows.find((r) => r.result_status !== 'confirmed');
              if (firstPending) {
                navigation.navigate('MatchResultSubmit', { matchId: firstPending.match_id });
              } else {
                navigation.navigate('ManageMatch');
              }
            }}
          >
            <Ionicons name="create-outline" size={21} color={colors.accent} />
          </TouchableOpacity>
        </View>
      }
      scrollViewProps={{
        refreshControl: (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchResults(true)}
            tintColor={colors.accent}
          />
        ),
      }}
    >
      {loading ? (
        <View style={styles.container}>
          <Skeleton lines={4} />
        </View>
      ) : loadError ? (
        <ErrorState
          title="Could not load results"
          message={loadError}
          onRetry={() => void fetchResults(false)}
        />
      ) : !rows.length ? (
        <EmptyState
          emoji="🏁"
          title="No results yet"
          subtitle="Once your matches finish and results are confirmed, they appear here."
          actions={
            <Button
              label="Browse My Matches"
              variant="outline"
              size="sm"
              onPress={() => navigation.navigate('MyMatchesList')}
            />
          }
        />
      ) : (
        <View style={styles.container}>
          <View style={styles.searchRow}>
            <Ionicons name="search-outline" size={16} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search team or ground..."
              placeholderTextColor={colors.textPlaceholder}
              value={search}
              onChangeText={setSearch}
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {(
              [
                { key: 'all', label: `All (${rows.length})` },
                { key: 'won', label: `Won (${tally.won})` },
                { key: 'draw', label: `Draw (${tally.draw})` },
                { key: 'lost', label: `Lost (${tally.lost})` },
                { key: 'pending', label: `Pending (${tally.pending})` },
              ] as const
            ).map((opt) => (
              <Chip
                key={opt.key}
                label={opt.label}
                selected={filter === opt.key}
                onPress={() => setFilter(opt.key)}
              />
            ))}
          </ScrollView>

          <View style={styles.summary}>
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryValue, { color: colors.success }]}>{tally.won}</Text>
              <Text style={styles.summaryLabel}>Won</Text>
            </View>
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryValue, { color: colors.text }]}>{tally.draw}</Text>
              <Text style={styles.summaryLabel}>Draw</Text>
            </View>
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryValue, { color: colors.dangerSoft }]}>{tally.lost}</Text>
              <Text style={styles.summaryLabel}>Lost</Text>
            </View>
          </View>

          {filtered.length === 0 ? (
            <EmptyState
              emoji="🔎"
              title="No matching results"
              subtitle="Try adjusting your search or filter."
            />
          ) : (
            filtered.map((row) => {
              const pill = resultPill(row.result);
              const pending = row.result_status !== 'confirmed';
              return (
                <View key={row.match_id} style={styles.card}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => navigation.navigate('MatchDetails', { id: row.match_id })}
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
                    <Text style={styles.teams} numberOfLines={1}>
                      {row.my_team_name} vs {row.opponent_name}
                    </Text>
                    <View style={styles.scoreRow}>
                      <Ionicons name="trophy-outline" size={14} color={colors.accent} />
                      <Text style={styles.score}>
                        {row.my_score != null && row.opponent_score != null
                          ? `${row.my_score} – ${row.opponent_score}`
                          : 'Score pending'}
                      </Text>
                    </View>
                    <Text style={styles.venue} numberOfLines={1}>
                      {row.ground_name}
                    </Text>
                  </TouchableOpacity>

                  <GroundLocationActions
                    groundName={row.ground_name}
                    userLocation={userLocation}
                    compact
                    hideTitle
                  />

                  <View style={styles.rowActions}>
                    <Button
                      label={pending ? 'Submit / view score' : 'Match report'}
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
                        label="Rate match"
                        variant="outline"
                        size="sm"
                        onPress={() => navigation.navigate('MatchRating', { matchId: row.match_id })}
                      />
                    ) : null}
                  </View>
                </View>
              );
            })
          )}

          <Text style={styles.hint}>Scores show once a result is confirmed by both teams.</Text>
        </View>
      )}
    </Screen>
  );
}
