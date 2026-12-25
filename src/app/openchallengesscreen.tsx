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
import { isSupabaseConfigured } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { useResponsive } from '@/lib/responsive';
import { control, radii } from '@/theme/colors';
import {
  Screen,
  Button,
  EmptyState,
  ErrorState,
  Select,
  IconButton,
  StatusPill,
  VirtualizedList,
} from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type OpenChallenge = {
  id: string;
  team_id: string;
  team_name: string;
  team_rating_avg: number | null;
  team_played: number | null;
  sport_id: number;
  ground_name: string;
  starts_at: string;
  players_per_side: number;
  skill: string;
  format: string | null;
  notes: string | null;
  distance_km: number | null;
  is_mine: boolean | null;
  my_request_status: string | null;
};

const formatWhen = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time to be confirmed';
  return date.toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function OpenChallengesScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const router = useRouter();
  const { sports } = useSports();
  const { columns } = useResponsive();
  const { location: userLocation } = useLiveUserLocation(true);
  const { isOnline } = useNetworkStatus();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );

  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { fontSize: 18, fontWeight: 'bold' },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: radii.md2,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      minHeight: control.touchTargetMin,
      marginBottom: 10,
      gap: 8,
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 13 },
    selectRow: { flexGrow: 0, marginBottom: 12 },
    selectRowContent: { gap: 10 },
    selectScope: { width: control.selectRowWidth, marginBottom: 0 },
    selectSport: { width: control.selectRowWidth, marginBottom: 0 },
    offlineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.warningSoft,
      borderRadius: radii.sm,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 12,
    },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '700' },
    challengeCard: { padding: 14, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
    listContent: { paddingHorizontal: 16, paddingBottom: 24 },
    columnWrapper: { gap: 10 },
    challengeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
    challengeTitle: { flex: 1, fontSize: 15, fontWeight: 'bold' },
    meta: { fontSize: 11.5, marginTop: 3 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
    footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8 },
    errorWrap: { paddingHorizontal: 16 },
  }), [colors]);

  const [challenges, setChallenges] = useState<OpenChallenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedSport, setSelectedSport] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [forMyTeam, setForMyTeam] = useState(false);

  const userLat = userLocation?.latitude ?? null;
  const userLng = userLocation?.longitude ?? null;

  const loadChallenges = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    if (!isSupabaseConfigured) {
      setChallenges([]);
      setErrorMsg('Challenges are temporarily unavailable. Please try again later.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      if (forMyTeam) {
        const { data, error } = await cachedRpc('list_directed_challenges', undefined, 15000, 'rpc:list_directed_challenges', isRefresh);
        if (error) throw error;
        const rows = ((data as { challenges?: Record<string, unknown>[] } | null)?.challenges ?? []) as {
          id: string; host_team_id: string; host_team_name: string; sport_id: number; ground_name: string;
          starts_at: string; players_per_side: number; skill: string; format: string | null; notes: string | null;
        }[];
        setChallenges(rows.map((r) => ({
          id: r.id, team_id: r.host_team_id, team_name: r.host_team_name, team_rating_avg: null, team_played: null,
          sport_id: r.sport_id, ground_name: r.ground_name, starts_at: r.starts_at, players_per_side: r.players_per_side,
          skill: r.skill, format: r.format, notes: r.notes, distance_km: null, is_mine: false, my_request_status: null,
        })));
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const { data, error } = await cachedRpc('search_challenges', {
        p_sport: selectedSport === 'all' ? null : selectedSport,
        p_lat: userLat,
        p_lng: userLng,
        p_from: new Date().toISOString(),
        p_limit: 40,
        p_offset: 0,
      }, 15000, `rpc:search_challenges:${selectedSport ?? 'all'}:${userLat != null ? Number(userLat).toFixed(2) : 'nl'}:${userLng != null ? Number(userLng).toFixed(2) : 'nl'}`);
      if (error) throw error;
      setChallenges((data ?? []) as unknown as OpenChallenge[]);
    } catch (error) {
      setChallenges([]);
      setErrorMsg(friendlyError(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedSport, userLat, userLng, forMyTeam]);

  useFocusEffect(useCallback(() => {
    void reloadKey;
    void loadChallenges(false);
  }, [loadChallenges, reloadKey]));

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return challenges;
    return challenges.filter(
      (c) =>
        c.team_name.toLowerCase().includes(q) ||
        c.ground_name.toLowerCase().includes(q) ||
        (c.notes ?? '').toLowerCase().includes(q),
    );
  }, [challenges, searchQuery]);

  const open = useCallback((id: string) => router.navigate({ pathname: '/challengedetailscreen', params: { id } }), [router]);
  const openTeam = useCallback((id: string) => navigation.navigate('TeamProfileDetail', { id }), [navigation]);
  const newChallenge = useCallback(() => navigation.navigate('NewChallenge'), [navigation]);
  const manageChallenges = useCallback(() => navigation.navigate('ManageChallenges'), [navigation]);
  const retry = useCallback(() => setReloadKey((value) => value + 1), []);
  const onRefresh = useCallback(() => { void loadChallenges(true); }, [loadChallenges]);

  const renderChallenge = useCallback((c: OpenChallenge) => (
    <View style={styles.challengeCard}>
      <View style={styles.challengeHeader}>
        <Ionicons name="flash-outline" size={20} color={colors.primary} />
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          accessibilityLabel={tx(`View ${c.team_name} team`, `${c.team_name} टोली हेर्नुहोस्`)}
          onPress={() => openTeam(c.team_id)}
        >
          <Text style={[styles.challengeTitle, { color: colors.text }]} numberOfLines={1}>{c.team_name}</Text>
        </Pressable>
        {c.is_mine ? (
          <StatusPill label={tx('YOUR TEAM', 'तपाईंको टोली')} tone="success" />
        ) : forMyTeam ? (
          <StatusPill label={tx('FOR YOU', 'तपाईंको लागि')} tone="info" />
        ) : null}
      </View>
      <Pressable
        onPress={() => open(c.id)}
        accessibilityRole="button"
        accessibilityLabel={tx(`Open challenge from ${c.team_name}`, `${c.team_name} को चुनौती हेर्नुहोस्`)}
      >
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          {sportName(sports, c.sport_id)} · {c.players_per_side} {tx('a side', 'जना प्रति टोली')} · {c.skill}
        </Text>
        <View style={styles.metaRow}>
          <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
          <Text style={[styles.meta, { color: colors.textMuted, marginTop: 0 }]}>{formatWhen(c.starts_at)}</Text>
        </View>
        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={13} color={colors.textMuted} />
          <Text style={[styles.meta, { color: colors.textMuted, marginTop: 0 }]} numberOfLines={1}>
            {c.ground_name}{c.distance_km == null ? '' : ` · ${Number(c.distance_km).toFixed(1)} km`}
          </Text>
        </View>
      </Pressable>

      <GroundLocationActions
        groundName={c.ground_name}
        userLocation={userLocation}
        compact
        hideTitle
      />

      <View style={styles.footer}>
        <Text style={[styles.meta, { color: colors.textSecondary, marginTop: 0 }]}>
          {c.team_rating_avg == null ? tx('New team', 'नयाँ टोली') : `★ ${Number(c.team_rating_avg).toFixed(1)} · ${c.team_played ?? 0} ${tx('played', 'खेलेको')}`}
        </Text>
        <Button
          label={c.my_request_status ? `${tx('Request', 'अनुरोध')} ${c.my_request_status}` : tx('View challenge', 'चुनौती हेर्नुहोस्')}
          variant="primary"
          size="sm"
          onPress={() => open(c.id)}
        />
      </View>
    </View>
  ), [styles, colors, sports, tx, forMyTeam, userLocation, open, openTeam]);

  const listHeader = useMemo(() => (
    <>
      {!isOnline ? (
        <View style={styles.offlineRow} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
          <Text style={styles.offlineText}>{tx('You are offline. Showing cached challenges.', 'तपाईं अफलाइन हुनुहुन्छ। भण्डारण गरिएका चुनौतीहरू देखाइँदैछ।')}</Text>
        </View>
      ) : null}
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={tx('Search host team or ground...', 'आयोजक टोली वा मैदान खोज्नुहोस्...')}
          placeholderTextColor={colors.textPlaceholder}
          value={searchQuery}
          onChangeText={setSearchQuery}
          accessibilityLabel={tx('Search challenges', 'चुनौती खोज्नुहोस्')}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {searchQuery ? (
          <IconButton
            icon="close-circle"
            size="sm"
            accessibilityLabel={tx('Clear search', 'खोज मेटाउनुहोस्')}
            onPress={() => setSearchQuery('')}
          />
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectRow} contentContainerStyle={styles.selectRowContent}>
        <Select
          label={tx('Scope', 'दायरा')}
          style={styles.selectScope}
          value={forMyTeam ? 'mine' : 'all'}
          options={[
            { value: 'all', label: tx('All open', 'सबै खुला') },
            { value: 'mine', label: tx('For your team', 'तपाईंको टोलीको लागि') },
          ]}
          onChange={(v) => setForMyTeam(v === 'mine')}
        />
        {sports.length > 0 ? (
          <Select
            label={tx('Sport', 'खेल')}
            placeholder={tx('All Sports', 'सबै खेल')}
            searchable
            style={styles.selectSport}
            value={String(selectedSport)}
            options={[
              { value: 'all', label: tx('All Sports', 'सबै खेल') },
              ...sports.map((sp) => ({ value: String(sp.id), label: sp.name })),
            ]}
            onChange={(v) => setSelectedSport(v === 'all' ? 'all' : Number(v))}
          />
        ) : null}
      </ScrollView>
      <Button
        label={tx('Manage my challenges', 'मेरा चुनौती व्यवस्थापन')}
        variant="outline"
        size="sm"
        onPress={manageChallenges}
      />
    </>
  ), [isOnline, styles, colors, tx, searchQuery, sports, selectedSport, forMyTeam, manageChallenges]);

  const listEmpty = useMemo(() => (
    errorMsg ? (
      <View style={styles.errorWrap}>
        <ErrorState message={errorMsg} retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')} onRetry={retry} />
      </View>
    ) : (
      <EmptyState
        emoji="⚔️"
        title={searchQuery ? tx('No matching challenges', 'मिल्दो चुनौती भेटिएन') : tx('No open challenges', 'कुनै खुला चुनौती छैन')}
        subtitle={searchQuery ? tx('Try adjusting your search or sport filter.', 'खोज वा खेल फिल्टर परिवर्तन गर्नुहोस्।') : tx('Be the first to issue a challenge!', 'पहिलो चुनौती दिनुहोस्!')}
        actions={<Button label={tx('Post Challenge', 'चुनौती पोस्ट गर्नुहोस्')} variant="primary" size="sm" onPress={newChallenge} />}
      />
    )
  ), [errorMsg, styles, tx, retry, searchQuery, newChallenge]);

  return (
    <Screen header={
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
          onPress={navigation.goBack}
        />
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{tx('Open Challenges', 'खुला चुनौतीहरू')}</Text>
        <IconButton
          icon="add-circle-outline"
          accessibilityLabel={tx('New challenge', 'नयाँ चुनौती')}
          onPress={newChallenge}
        />
      </View>
    } scroll={false}>
      <VirtualizedList<OpenChallenge>
        data={filtered}
        loading={loading}
        keyOf={(item) => item.id}
        renderItem={renderChallenge}
        numColumns={columns}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={styles.listContent}
        refreshing={refreshing}
        onRefresh={onRefresh}
        refreshTintColor={colors.accent}
        skeleton={4}
        skeletonVariant="card"
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
      />
    </Screen>
  );
}
