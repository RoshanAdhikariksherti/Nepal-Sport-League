import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Button, Card, ErrorState, MetricCard, Screen, SectionTitle } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { friendlyError } from '@/lib/errors';

type League = {
  id: string;
  name: string;
  status: string;
  description: string | null;
  starts_on: string;
  ends_on: string;
};
type Team = { id: string; name: string };

export default function TournamentDashboardScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const [tournament, setTournament] = useState<League | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [matchCount, setMatchCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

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
        container: { flex: 1, paddingHorizontal: 16 },
        tourCard: { padding: 16, marginBottom: 16 },
        status: { fontSize: 12, marginTop: 4 },
        metricsGrid: { flexDirection: 'row', gap: 8, marginBottom: 16 },
        quickActions: { flexDirection: 'row', gap: 8, marginBottom: 18, flexWrap: 'wrap' },
        teamRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          marginBottom: 6,
        },
        teamName: { flex: 1, fontSize: 14, fontWeight: 'bold' },
      }),
    [colors],
  );

  const loadDashboard = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      try {
        const leagueId = params.id ? String(params.id) : '';
        let league: League | null = null;

        if (leagueId) {
          const { data, error } = await supabase
            .from('leagues')
            .select('id, name, status, description, starts_on, ends_on')
            .eq('id', leagueId)
            .maybeSingle();
          if (error) throw error;
          league = (data as League) ?? null;
        } else {
          const { data, error } = await supabase
            .from('leagues')
            .select('id, name, status, description, starts_on, ends_on')
            .neq('status', 'cancelled')
            .order('starts_on', { ascending: true })
            .limit(1)
            .maybeSingle();
          if (error) throw error;
          league = (data as League) ?? null;
        }

        setTournament(league);

        if (league) {
          const [ltRes, matchesRes] = await Promise.all([
            supabase
              .from('league_teams')
              .select('team_id')
              .eq('league_id', league.id)
              .limit(32),
            supabase
              .from('matches')
              .select('id', { count: 'exact', head: true })
              .eq('league_id', league.id),
          ]);
          setMatchCount(matchesRes.count ?? 0);
          const ids = (ltRes.data ?? []).map((row) => row.team_id);
          if (ids.length) {
            const { data: teamsData } = await supabase.from('teams').select('id, name').in('id', ids);
            setTeams((teamsData as Team[] | null) ?? []);
          } else {
            setTeams([]);
          }
        } else {
          setTeams([]);
          setMatchCount(0);
        }
      } catch (err) {
        setLoadError(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [params.id],
  );

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const header = (
    <View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: colors.text }]}>Tournament Dashboard</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh dashboard" onPress={() => void loadDashboard(true)}>
        <Ionicons name="refresh" size={20} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  return (
    <Screen header={header}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadDashboard(true)}
            tintColor={colors.accent}
          />
        }
      >
        {loading ? (
          <ListSkeleton rows={4} />
        ) : loadError ? (
          <ErrorState
            title="Could not load dashboard"
            message={loadError}
            onRetry={() => void loadDashboard()}
          />
        ) : (
          <>
            {tournament ? (
              <Card style={styles.tourCard}>
                <Text style={{ color: colors.text, fontSize: 20, fontWeight: 'bold' }}>
                  {tournament.name}
                </Text>
                <Text style={[styles.status, { color: colors.textSecondary }]}>
                  {new Date(tournament.starts_on).toLocaleDateString()} →{' '}
                  {new Date(tournament.ends_on).toLocaleDateString()} · {tournament.status}
                </Text>
                {tournament.description ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 8, lineHeight: 18 }}>
                    {tournament.description}
                  </Text>
                ) : null}
              </Card>
            ) : (
              <Card style={styles.tourCard}>
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                  No tournament yet. Create one to see its dashboard here.
                </Text>
                <Button
                  label="Create Tournament"
                  variant="primary"
                  size="sm"
                  onPress={() => router.push('/createtournamentscreen')}
                  style={{ marginTop: 12 }}
                />
              </Card>
            )}

            <View style={styles.metricsGrid}>
              <MetricCard label="Teams" value={teams.length} note={`${teams.length} registered`} style={{ flex: 1 }} />
              <MetricCard label="Fixtures" value={matchCount} note="Scheduled" style={{ flex: 1 }} />
              <MetricCard label="Status" value={tournament?.status || 'N/A'} style={{ flex: 1 }} />
            </View>

            {tournament ? (
              <View style={styles.quickActions}>
                <Button
                  label="Details"
                  variant="outline"
                  size="sm"
                  onPress={() => router.push({ pathname: '/tournamentdetailsscreen', params: { id: tournament.id } })}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Bracket"
                  variant="outline"
                  size="sm"
                  onPress={() => router.push({ pathname: '/bracketscreen', params: { id: tournament.id } })}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Standings"
                  variant="primary"
                  size="sm"
                  onPress={() => router.push({ pathname: '/leaguestandingsscreen', params: { leagueId: tournament.id } })}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}

            <SectionTitle title="Teams" subtitle={`${teams.length} teams`} />
            {teams.length > 0 ? (
              teams.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={styles.teamRow}
                  onPress={() => router.push({ pathname: '/teamprofiledetailscreen', params: { id: t.id } })}
                >
                  <Ionicons name="shield-outline" size={18} color={colors.primary} />
                  <Text style={[styles.teamName, { color: colors.text }]}>{t.name}</Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              ))
            ) : (
              <Text style={{ color: colors.textMuted, fontSize: 13, paddingVertical: 12 }}>
                No teams registered yet.
              </Text>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
