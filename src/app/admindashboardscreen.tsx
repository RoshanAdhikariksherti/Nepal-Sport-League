import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { mapRpcStats, type AdminPlatformStats } from '@/lib/admin-helpers';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, MetricCard, SectionTitle, Button, ScreenHeader, ListRow } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';

const MANAGE_OPTIONS = [
  { key: 'ManageTeams', icon: 'people-outline', label: 'Teams', labelNe: 'टोलीहरू' },
  { key: 'ManagePlayers', icon: 'person-outline', label: 'Players', labelNe: 'खेलाडीहरू' },
  { key: 'ManageMatches', icon: 'football-outline', label: 'Matches', labelNe: 'खेलहरू' },
  { key: 'ManageChallenges', icon: 'flash-outline', label: 'Challenges', labelNe: 'चुनौतीहरू' },
  { key: 'ManageTournaments', icon: 'trophy-outline', label: 'Tournaments', labelNe: 'प्रतियोगिताहरू' },
  { key: 'FindVenue', icon: 'location-outline', label: 'Venues & Grounds', labelNe: 'स्थल र मैदानहरू' },
  { key: 'ManageGrounds', icon: 'checkmark-circle-outline', label: 'Verify Grounds & Venues', labelNe: 'मैदान र स्थल प्रमाणीकरण' },
  { key: 'AdminReports', icon: 'flag-outline', label: 'Reports Queue', labelNe: 'रिपोर्ट लाइन' },
  { key: 'AdminOwnershipClaims', icon: 'key-outline', label: 'Ground Ownership Claims', labelNe: 'मैदान स्वामित्व दाबी' },
  { key: 'BlockedUsers', icon: 'shield-checkmark-outline', label: 'Blocked & Moderated Users', labelNe: 'अवरोधित र मोडरेट गरिएका प्रयोगकर्ताहरू' },
  { key: 'AdminAuditLogs', icon: 'receipt-outline', label: 'Audit Log', labelNe: 'अडिट लग' },
] as const;

type Stats = AdminPlatformStats;

const EMPTY_STATS: Stats = {
  users: 0, teams: 0, matches: 0, tournaments: 0, grounds: 0,
  reportsOpen: null, claimsPending: null, suspended: null,
};

export default function AdminDashboardScreen() {
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const adminState = usePlatformAdmin();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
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
      if (isActive()) { setStats(EMPTY_STATS); setErrorMsg(tx('The admin console is temporarily unavailable.', 'व्यवस्थापक कन्सोल अस्थायी रूपमा अनुपलब्ध छ।')); setLoading(false); }
      return;
    }
    try {
      // Preferred path: a require_admin()-guarded RPC that returns true platform totals.
      const rpc = await supabase.rpc('admin_get_platform_stats');
      if (!isActive()) return;
      if (!rpc.error && rpc.data) {
        const mapped = mapRpcStats(rpc.data);
        if (mapped) { setStats(mapped); setErrorMsg(null); setLoading(false); setRefreshing(false); return; }
      }
      // Fallback (RPC not yet deployed): RLS-scoped head counts, as before.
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
        reportsOpen: null,
        claimsPending: null,
        suspended: null,
      });
      setErrorMsg(null);
    } catch (error) {
      if (isActive()) setErrorMsg(friendlyError(error));
    } finally {
      if (isActive()) { setLoading(false); setRefreshing(false); }
    }
  }, [tx]);

  useFocusEffect(useCallback(() => {
    if (adminState === 'no') return;
    let active = true;
    setLoading(true);
    void fetchStats(() => active);
    return () => { active = false; };
  }, [adminState, fetchStats]));

  const header = (
    <ScreenHeader
      title={tx('Admin Dashboard', 'व्यवस्थापक ड्यासबोर्ड')}
      left={
        <Button
          iconOnly
          variant="ghost"
          icon="chevron-back"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
        />
      }
      right={
        <Button
          iconOnly
          variant="ghost"
          icon="refresh"
          accessibilityLabel="Refresh statistics"
          onPress={() => { setRefreshing(true); void fetchStats(() => true); }}
        />
      }
    />
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>{tx('Platform admins only', 'केवल प्लेटफर्म व्यवस्थापक')}</Text>
          <Text style={styles.blockedText}>{tx('This console manages the whole platform. Ask a platform administrator if you need access.', 'यो कन्सोलले सम्पूर्ण प्लेटफर्म व्यवस्थापन गर्छ। पहुँच चाहिन्छ भने प्लेटफर्म प्रशासकलाई सम्पर्क गर्नुहोस्।')}</Text>
          <Button label={tx('Go Back', 'फर्कनुहोस्')} variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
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
            <Button label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')} variant="outline" size="sm" onPress={() => { setLoading(true); void fetchStats(() => true); }} style={styles.retry} />
          </View>
        ) : null}

        {loading ? (
          <ListSkeleton rows={4} />
        ) : (
          <>
            <View style={styles.metricsGrid}>
              <MetricCard label={tx('Athletes', 'एथ्लिटहरू')} value={stats.users} note={tx('Visible profiles', 'देखा पर्ने प्रोफाइलहरू')} />
              <MetricCard label={tx('Teams', 'टोलीहरू')} value={stats.teams} />
              <MetricCard label={tx('Matches', 'खेलहरू')} value={stats.matches} />
              <MetricCard label={tx('Tournaments', 'प्रतियोगिताहरू')} value={stats.tournaments} />
              <MetricCard label={tx('Venues', 'स्थलहरू')} value={stats.grounds} />
              {stats.reportsOpen !== null ? (
                <MetricCard label={tx('Open Reports', 'खुला रिपोर्ट')} value={stats.reportsOpen} note={tx('Moderation queue', 'मोडरेसन लाइन')} />
              ) : null}
              {stats.claimsPending !== null ? (
                <MetricCard label={tx('Pending Claims', 'बाँकी दाबी')} value={stats.claimsPending} note={tx('Ownership review', 'स्वामित्व समीक्षा')} />
              ) : null}
              {stats.suspended !== null ? (
                <MetricCard label={tx('Suspended', 'निलम्बित')} value={stats.suspended} note={tx('Restricted accounts', 'प्रतिबन्धित खाता')} />
              ) : null}
            </View>
            <Text style={styles.notice}>{
              stats.reportsOpen !== null
                ? tx('Counts are live platform totals from the admin service.', 'गणनाहरू प्रशासन सेवाबाट प्रत्यक्ष प्लेटफर्म कुल हुन्।')
                : tx('Counts reflect the rows your account is allowed to read, not platform totals.', 'गणनाहरूले तपाईंको खाताले पढ्न मिल्ने पङ्क्तिहरू देखाउँछ, प्लेटफर्म कुल होइन।')
            }</Text>
          </>
        )}

        <SectionTitle title={tx('Platform Management', 'प्लेटफर्म व्यवस्थापन')} style={{ marginTop: 20, marginBottom: 12 }} />
        <View style={[styles.manageList, { backgroundColor: colors.surface }]}>
          {MANAGE_OPTIONS.map((item) => (
            <ListRow
              key={item.key}
              title={tx(item.label, item.labelNe)}
              avatar={<Ionicons name={item.icon as never} size={18} color={colors.accent} />}
              onPress={() => navigation.navigate(item.key as Parameters<typeof navigation.navigate>[0])}
            />
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
