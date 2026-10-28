import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { Screen, MetricCard, SectionTitle } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

const MANAGE_OPTIONS = [
  { key: 'ManageTeams', icon: 'people-outline', label: 'Teams' },
  { key: 'ManagePlayers', icon: 'person-outline', label: 'Players' },
  { key: 'ManageMatches', icon: 'football-outline', label: 'Matches' },
  { key: 'ManageChallenges', icon: 'flash-outline', label: 'Challenges' },
  { key: 'ManageTournaments', icon: 'trophy-outline', label: 'Tournaments' },
  { key: 'FindVenue', icon: 'location-outline', label: 'Venues & Grounds' },
  { key: 'BlockedUsers', icon: 'shield-checkmark-outline', label: 'Blocked & Moderated Users' },
] as const;

export default function AdminDashboardScreen() {
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const [stats, setStats] = useState({ users: 0, teams: 0, matches: 0, tournaments: 0, grounds: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchStats = async () => {
    try {
      const [usersRes, teamsRes, matchesRes, tournamentsRes, groundsRes] = await Promise.all([
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabase.from('teams').select('*', { count: 'exact', head: true }),
        supabase.from('matches').select('*', { count: 'exact', head: true }),
        supabase.from('leagues').select('*', { count: 'exact', head: true }),
        supabase.from('grounds').select('*', { count: 'exact', head: true }),
      ]);
      setStats({
        users: usersRes.count || 0,
        teams: teamsRes.count || 0,
        matches: matchesRes.count || 0,
        tournaments: tournamentsRes.count || 0,
        grounds: groundsRes.count || 0,
      });
    } catch (err) {
      void writeDiagnosticLog('admin.stats', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [usersRes, teamsRes, matchesRes, tournamentsRes, groundsRes] = await Promise.all([
          supabase.from('profiles').select('*', { count: 'exact', head: true }),
          supabase.from('teams').select('*', { count: 'exact', head: true }),
          supabase.from('matches').select('*', { count: 'exact', head: true }),
          supabase.from('leagues').select('*', { count: 'exact', head: true }),
          supabase.from('grounds').select('*', { count: 'exact', head: true }),
        ]);
        if (!active) return;
        setStats({
          users: usersRes.count || 0,
          teams: teamsRes.count || 0,
          matches: matchesRes.count || 0,
          tournaments: tournamentsRes.count || 0,
          grounds: groundsRes.count || 0,
        });
      } catch (err) {
        if (active) void writeDiagnosticLog('admin.stats', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <Screen
      header={
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Admin Dashboard</Text>
          <TouchableOpacity onPress={() => { setRefreshing(true); void fetchStats(); }}>
            <Ionicons name="refresh" size={20} color={colors.accent} />
          </TouchableOpacity>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void fetchStats(); }} tintColor={colors.accent} />}
      >
        {loading ? (
          <ListSkeleton rows={4} />
        ) : (
          <View style={styles.metricsGrid}>
            <MetricCard label="Athletes" value={stats.users} note="Registered" />
            <MetricCard label="Teams" value={stats.teams} />
            <MetricCard label="Matches" value={stats.matches} />
            <MetricCard label="Tournaments" value={stats.tournaments} />
            <MetricCard label="Venues" value={stats.grounds} />
          </View>
        )}

        <SectionTitle title="Platform Management" style={{ marginTop: 20, marginBottom: 12 }} />
        <View style={[styles.manageList, { backgroundColor: colors.surface }]}>
          {MANAGE_OPTIONS.map((item) => (
            <TouchableOpacity
              key={item.key}
              style={[styles.manageRow, { borderBottomColor: colors.border }]}
              onPress={() => navigation.navigate(item.key as any)}
            >
              <Ionicons name={item.icon as any} size={18} color={colors.accent} />
              <Text style={[styles.manageLabel, { color: colors.text }]}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.accent} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  manageList: { borderRadius: 12, overflow: 'hidden' },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  manageLabel: { flex: 1, fontSize: 14, fontWeight: '500' },
});
