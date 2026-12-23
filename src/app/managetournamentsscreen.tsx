import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { invalidateLeagues, invalidateMatches } from '@/lib/queries';
import { useThemeColors } from '@/theme/theme-context';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { Button, Card, Chip, EmptyState, ErrorState, IconButton, Pill, Screen, VirtualizedList, useToast, showToast, showConfirm } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { ListSkeleton } from '@/components/shimmer';
import { friendlyError } from '@/lib/errors';
import { control, radii } from '@/theme/colors';
import { useLanguage } from '@/lib/i18n';

type Tournament = {
  id: string;
  name: string;
  status: string;
  starts_on: string;
  ends_on: string;
  league_teams?: { count: number }[];
};

type StatusFilter = 'all' | 'upcoming' | 'active' | 'finished' | 'cancelled';

export default function ManageTournamentsScreen() {
  const go = useAppNavigation();
  const router = useRouter();
  const colors = useThemeColors();
  const toast = useToast();
  const adminState = usePlatformAdmin();
  const { isOnline } = useNetworkStatus();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );

  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const statusLabel = useCallback(
    (s: string) => {
      const ne = s === 'all' ? 'सबै' : s === 'upcoming' ? 'आगामी' : s === 'active' ? 'सक्रिय' : s === 'finished' ? 'सम्पन्न' : s === 'cancelled' ? 'रद्द' : s;
      return tx(s, ne);
    },
    [tx],
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          paddingHorizontal: 16,
          paddingVertical: 12,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        },
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        title: { fontSize: 18, fontWeight: 'bold' },
        container: { flex: 1, paddingHorizontal: 16 },
        searchBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.md,
          paddingHorizontal: 10,
          paddingVertical: 8,
          marginBottom: 10,
        },
        searchInput: { flex: 1, fontSize: 13, color: colors.text },
        filterBar: { flexDirection: 'row', marginBottom: 12, flexGrow: 0 },
        list: { flex: 1 },
        newLabel: { color: colors.primary, fontWeight: 'bold', fontSize: 14 },
        linkPressed: { opacity: 0.7 },
        offlineBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.warningSoft,
          borderRadius: radii.sm,
          paddingHorizontal: 12,
          paddingVertical: 10,
          marginBottom: 10,
        },
        offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
        card: { padding: 14, marginBottom: 10, gap: 6 },
        cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
        cardTitle: { fontSize: 15, fontWeight: 'bold', flex: 1 },
        meta: { fontSize: 12 },
        actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
        blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, marginTop: 40 },
        blockedTitle: { fontSize: 16, fontWeight: 'bold' },
        blockedText: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
      }),
    [colors],
  );

  const loadTournaments = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from('leagues')
        .select('id, name, status, starts_on, ends_on, league_teams(count)')
        .order('starts_on')
        .limit(80);
      if (error) throw error;
      setTournaments((data as unknown as Tournament[]) ?? []);
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadTournaments();
    }, [loadTournaments]),
  );

  const handleGenerateFixtures = useCallback(async (t: Tournament) => {
    const teamCount = t.league_teams?.[0]?.count ?? 0;
    if (teamCount < 2) {
      showToast.error(tx('At least 2 teams must register before generating fixtures.', 'तालिका बनाउनु अघि कम्तीमा २ टोली दर्ता हुनुपर्छ।'), tx('Cannot generate fixtures', 'तालिका बनाउन सकिएन'));
      return;
    }

    const ok = await showConfirm({
      title: tx('Generate Round-Robin Fixtures?', 'राउण्ड-रोबिन तालिका बनाउने?'),
      message: tx(`This will schedule matches between all ${teamCount} registered teams across tournament dates and activate ${t.name}.`, `यसले ${teamCount} दर्ता भएका टोलीबीच प्रतियोगिता मिति अनुसार खेल तालिका बनाउनेछ र ${t.name} सक्रिय गर्नेछ।`),
      confirmText: tx('Generate Fixtures', 'तालिका बनाउनुहोस्'),
      cancelText: tx('Cancel', 'रद्द'),
    });
    if (!ok) return;
    void (async () => {
      setBusyId(t.id);
      try {
        const { data, error } = await supabase.rpc('generate_league_fixtures', {
          p_league_id: t.id,
        });
        if (error) {
          if (error.message?.includes('fixtures_already_exist')) {
            throw new Error('Fixtures have already been generated for this tournament.');
          }
          throw error;
        }
        const result = data as any;
        invalidateLeagues();
        invalidateMatches();
        toast.success(
          tx(`${result?.matches_created ?? 'Matches'} generated across ${result?.rounds ?? ''} rounds!`, `${result?.rounds ?? ''} चरणमा ${result?.matches_created ?? 'खेलहरू'} तालिका बनेको!`),
          tx('Fixtures Created', 'तालिका बन्यो'),
        );
        showToast.success(tx(`${result?.matches_created ?? 'Matches'} scheduled successfully.`, `${result?.matches_created ?? 'खेलहरू'} सफलतापूर्वक तालिकाबद्ध भए।`), tx('Fixtures generated!', 'तालिका बन्यो!'));
        void loadTournaments(true);
      } catch (err) {
        const msg = friendlyError(err);
        toast.error(msg, tx('Generation Failed', 'सिर्जना असफल'));
        showToast.error(msg, tx('Could not generate fixtures', 'तालिका बनाउन सकिएन'));
      } finally {
        setBusyId('');
      }
    })();
  }, [tx, toast, loadTournaments]);

  const handleSetStatus = useCallback(
    async (t: Tournament, nextStatus: 'active' | 'finished' | 'cancelled') => {
      const verb = nextStatus === 'cancelled' ? 'Cancel' : nextStatus === 'finished' ? 'Finish' : 'Activate';
      const verbNe = nextStatus === 'cancelled' ? 'रद्द' : nextStatus === 'finished' ? 'समाप्त' : 'सक्रिय';
      const ok = await showConfirm({
        title: tx(`${verb} tournament?`, `${verbNe} प्रतियोगिता?`),
        message: nextStatus === 'cancelled'
          ? tx(`Cancel ${t.name}? Registered teams will no longer be able to play fixtures.`, `${t.name} रद्द गर्ने? दर्ता भएका टोलीहरूले अब खेल्न सक्ने छैनन्।`)
          : tx(`Mark ${t.name} as ${nextStatus}?`, `${t.name} लाई ${nextStatus} को रूपमा चिन्ह लगाउने?`),
        confirmText: tx(verb, verbNe),
        cancelText: tx('Keep', 'राख्नुहोस्'),
        destructive: nextStatus === 'cancelled',
      });
      if (!ok) return;
      void (async () => {
        setBusyId(t.id);
        const { error } = await supabase.rpc('admin_set_league_status', {
          p_league_id: t.id,
          p_status: nextStatus,
        });
        setBusyId('');
        if (!error) {
          toast.success(tx(`${t.name} marked as ${nextStatus}.`, `${t.name} लाई ${nextStatus} को रूपमा चिन्ह लगाइयो।`));
          setTournaments((prev) =>
            prev.map((item) => (item.id === t.id ? { ...item, status: nextStatus } : item)),
          );
        } else {
          void writeDiagnosticLog('manage.tournaments.status', error);
          toast.error(friendlyError(error));
        }
      })();
    },
    [toast, tx],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (q && !t.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tournaments, query, statusFilter]);

  const onRefresh = useCallback(() => {
    void loadTournaments(true);
  }, [loadTournaments]);

  const keyOfTournament = useCallback((t: Tournament) => t.id, []);

  const renderTournamentCard = useCallback(
    (t: Tournament) => (
      <Card style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>{t.name}</Text>
          <Pill
            label={statusLabel(t.status)}
            variant={
              t.status === 'active'
                ? 'success'
                : t.status === 'cancelled'
                  ? 'muted'
                  : 'warn'
            }
          />
        </View>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {new Date(t.starts_on).toLocaleDateString()} → {new Date(t.ends_on).toLocaleDateString()} ·{' '}
          {tx(`${t.league_teams?.[0]?.count ?? 0} teams`, `${t.league_teams?.[0]?.count ?? 0} टोली`)}
        </Text>
        <View style={styles.actions}>
          <Button label={tx('View', 'हेर्नुहोस्')} variant="soft" size="sm" onPress={() => go.navigate('TournamentDetails', { id: t.id })} />
          <Button label={tx('Dashboard', 'ड्यासबोर्ड')} variant="outline" size="sm" onPress={() => go.navigate('TournamentDashboard', { id: t.id })} />
          <Button
            label={tx('Bracket', 'ब्राकेट')}
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/bracketscreen', params: { id: t.id } })}
          />
          <Button label={tx('Standings', 'अङ्कतालिका')} variant="outline" size="sm" onPress={() => go.navigate('LeagueStandings', { leagueId: t.id })} />
          {t.status === 'upcoming' ? (
            <Button
              label={tx('Activate', 'सक्रिय')}
              variant="soft"
              size="sm"
              loading={busyId === t.id}
              onPress={() => handleSetStatus(t, 'active')}
            />
          ) : null}
          {t.status !== 'cancelled' && (t.league_teams?.[0]?.count ?? 0) >= 2 ? (
            <Button
              label={tx('Fixtures', 'तालिका')}
              variant="primary"
              size="sm"
              loading={busyId === t.id}
              onPress={() => handleGenerateFixtures(t)}
            />
          ) : null}
          {t.status === 'active' ? (
            <Button
              label={tx('Finish', 'समाप्त')}
              variant="outline"
              size="sm"
              loading={busyId === t.id}
              onPress={() => handleSetStatus(t, 'finished')}
            />
          ) : null}
          {t.status !== 'cancelled' ? (
            <Button
              label={busyId === t.id ? '…' : tx('Cancel', 'रद्द')}
              variant="danger"
              size="sm"
              loading={busyId === t.id}
              onPress={() => handleSetStatus(t, 'cancelled')}
            />
          ) : null}
        </View>
      </Card>
    ),
    [styles, colors, tx, statusLabel, go, router, busyId, handleSetStatus, handleGenerateFixtures],
  );

  const listEmpty = loading ? (
    <ListSkeleton rows={4} />
  ) : loadError ? (
    <ErrorState
      title={tx('Could not load tournaments', 'प्रतियोगिताहरू लोड गर्न सकिएन')}
      message={loadError}
      onRetry={() => void loadTournaments()}
    />
  ) : (
    <EmptyState
      emoji="🏆"
      title={tx('No tournaments', 'कुनै प्रतियोगिता छैन')}
      subtitle={query || statusFilter !== 'all' ? tx('No tournaments match your current filters.', 'तपाईंको हालको फिल्टरसँग कुनै प्रतियोगिता मिलेन।') : tx('Create tournaments to get started.', 'सुरु गर्न प्रतियोगिताहरू बनाउनुहोस्।')}
      actions={<Button label={tx('Create Tournament', 'प्रतियोगिता बनाउनुहोस्')} size="sm" onPress={() => go.navigate('CreateTournament')} />}
    />
  );

  const header = (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <IconButton icon="chevron-back" size="lg" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={() => go.goBack()} />
        <Text style={[styles.title, { color: colors.text }]}>{tx('Manage Tournaments', 'प्रतियोगिता व्यवस्थापन')}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tx('Create tournament', 'प्रतियोगिता बनाउनुहोस्')}
        onPress={() => go.navigate('CreateTournament')}
        hitSlop={8}
        style={({ pressed }) => [{ minHeight: control.touchTargetMin, justifyContent: 'center' }, pressed && styles.linkPressed]}
      >
        <Text style={styles.newLabel}>{tx('+ New', '+ नयाँ')}</Text>
      </Pressable>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={[styles.blockedTitle, { color: colors.text }]}>{tx('Platform admins only', 'केवल प्लेटफर्म व्यवस्थापक')}</Text>
          <Text style={[styles.blockedText, { color: colors.textMuted }]}>
            {tx('Managing tournaments and generating fixtures requires administrator privileges.', 'प्रतियोगिता व्यवस्थापन र तालिका निर्माणका लागि प्रशासकीय अधिकार चाहिन्छ।')}
          </Text>
          <Button label={tx('Go Back', 'फर्कनुहोस्')} variant="outline" size="sm" onPress={() => go.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      <View style={styles.container}>
        {!isOnline && tournaments.length > 0 ? (
          <View style={styles.offlineBar} accessibilityRole="alert">
            <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
            <Text style={styles.offlineText}>{tx('Offline — showing cached tournaments.', 'अफलाइन — भण्डारित प्रतियोगिताहरू देखाइँदैछ।')}</Text>
          </View>
        ) : null}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={tx('Search tournaments...', 'प्रतियोगिता खोज्नुहोस्...')}
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
          {query ? (
            <IconButton icon="close-circle" size="sm" accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')} onPress={() => setQuery('')} />
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar}>
          {(['all', 'upcoming', 'active', 'finished', 'cancelled'] as const).map((status) => (
            <Chip
              key={status}
              label={statusLabel(status)}
              selected={statusFilter === status}
              onPress={() => setStatusFilter(status)}
              style={{ marginRight: 8 }}
            />
          ))}
        </ScrollView>

        <VirtualizedList
          style={styles.list}
          data={filtered}
          loading={false}
          keyOf={keyOfTournament}
          renderItem={renderTournamentCard}
          extraData={busyId}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshing={refreshing}
          onRefresh={onRefresh}
          refreshTintColor={colors.accent}
          ListEmptyComponent={listEmpty}
        />
      </View>
    </Screen>
  );
}
