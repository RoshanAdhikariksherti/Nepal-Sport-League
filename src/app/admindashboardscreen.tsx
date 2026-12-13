import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, MetricCard, SectionTitle, Button } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

const MANAGE_OPTIONS = [
  { key: 'ManageTeams', icon: 'people-outline', label: 'Teams' },
  { key: 'ManagePlayers', icon: 'person-outline', label: 'Players' },
  { key: 'ManageMatches', icon: 'football-outline', label: 'Matches' },
  { key: 'ManageChallenges', icon: 'flash-outline', label: 'Challenges' },
  { key: 'ManageTournaments', icon: 'trophy-outline', label: 'Tournaments' },
  { key: 'FindVenue', icon: 'location-outline', label: 'Venues & Grounds' },
  { key: 'ManageGrounds', icon: 'checkmark-circle-outline', label: 'Verify Grounds & Venues' },
  { key: 'AdminReports', icon: 'flag-outline', label: 'Reports Queue' },
  { key: 'BlockedUsers', icon: 'shield-checkmark-outline', label: 'Blocked & Moderated Users' },
] as const;

type Stats = { users: number; teams: number; matches: number; tournaments: number; grounds: number };

const EMPTY_STATS: Stats = { users: 0, teams: 0, matches: 0, tournaments: 0, grounds: 0 };

export default function AdminDashboardScreen() {
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const adminState = usePlatformAdmin();
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
    manageList: { borderRadius: 12, overflow: 'hidden' },
    manageRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
    manageLabel: { flex: 1, fontSize: 14, fontWeight: '500' },
    notice: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 4 },
    blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
    blockedTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
    blockedText: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
    errorText: { color: colors.danger, fontSize: 12, textAlign: 'center', marginVertical: 10 },
    retry: { alignSelf: 'center', marginTop: 12 },
  }), [colors]);

  const fetchStats = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured) {
      if (isActive()) { setStats(EMPTY_STATS); setErrorMsg('The admin console is temporarily unavailable.'); setLoading(false); }
      return;
    }
    try {
      const [usersRes, teamsRes, matchesRes, tournamentsRes, groundsRes] = await Promise.all([
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabase.from('teams').select('*', { count: 'exact', head: true }),
        supabase.from('matches').select('*', { count: 'exact', head: true }),
        supabase.from('leagues').select('*', { count: 'exact', head: true }),
        supabase.from('grounds').select('*', { count: 'exact', head: true }),
      ]);
      const firstError = usersRes.error ?? teamsRes.error ?? matchesRes.error ?? tournamentsRes.error ?? groundsRes.error;
      if (!isActive()) return;
      if (firstError) throw firstError;
      setStats({
        users: usersRes.count ?? 0,
        teams: teamsRes.count ?? 0,
        matches: matchesRes.count ?? 0,
        tournaments: tournamentsRes.count ?? 0,
        grounds: groundsRes.count ?? 0,
      });
      setErrorMsg(null);
    } catch (error) {
      if (isActive()) setErrorMsg(friendlyError(error));
    } finally {
      if (isActive()) { setLoading(false); setRefreshing(false); }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (adminState === 'no') return;
    let active = true;
    setLoading(true);
    void fetchStats(() => active);
    return () => { active = false; };
  }, [adminState, fetchStats]));

  const header = (
    <View style={styles.header}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Admin Dashboard</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh statistics" onPress={() => { setRefreshing(true); void fetchStats(() => true); }}>
        <Ionicons name="refresh" size={20} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>Platform admins only</Text>
          <Text style={styles.blockedText}>This console manages the whole platform. Ask a platform administrator if you need access.</Text>
          <Button label="Go Back" variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void fetchStats(() => true); }} tintColor={colors.accent} />}
      >
        {errorMsg ? (
          <View>
            <Text style={styles.errorText}>{errorMsg}</Text>
            <Button label="Try Again" variant="outline" size="sm" onPress={() => { setLoading(true); void fetchStats(() => true); }} style={styles.retry} />
          </View>
        ) : null}

        {loading ? (
          <ListSkeleton rows={4} />
        ) : (
          <>
            <View style={styles.metricsGrid}>
              <MetricCard label="Athletes" value={stats.users} note="Visible profiles" />
              <MetricCard label="Teams" value={stats.teams} />
              <MetricCard label="Matches" value={stats.matches} />
              <MetricCard label="Tournaments" value={stats.tournaments} />
              <MetricCard label="Venues" value={stats.grounds} />
            </View>
            <Text style={styles.notice}>Counts reflect the rows your account is allowed to read, not platform totals.</Text>
          </>
        )}

        <SectionTitle title="Platform Management" style={{ marginTop: 20, marginBottom: 12 }} />
        <View style={[styles.manageList, { backgroundColor: colors.surface }]}>
          {MANAGE_OPTIONS.map((item) => (
            <TouchableOpacity
              key={item.key}
              style={[styles.manageRow, { borderBottomColor: colors.border }]}
              onPress={() => navigation.navigate(item.key as Parameters<typeof navigation.navigate>[0])}
            >
              <Ionicons name={item.icon as never} size={18} color={colors.accent} />
              <Text style={[styles.manageLabel, { color: colors.text }]}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.accent} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
