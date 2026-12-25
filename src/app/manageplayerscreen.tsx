import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { queryWithCache, invalidateCache } from '@/lib/query-cache';
import { useThemeColors } from '@/theme/theme-context';
import {
  Screen,
  Card,
  Avatar,
  Button,
  EmptyState,
  Input,
  ScreenHeader,
  VirtualizedList,
  Chip,
  ChipGroup,
  StatusPill,
  showConfirm,
  showToast,
} from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';

type Player = {
  id: string;
  display_name: string;
  status: string;
  avatar_path?: string | null;
  avatar_url?: string | null;
};

const PLAYERS_CACHE_KEY = 'browse:manage-players';

export default function ManagePlayersScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const styles = useMemo(
    () =>
      StyleSheet.create({
        list: { flex: 1 },
        filterRow: { marginBottom: 12 },
        playerCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 10 },
        rowInner: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
        info: { flex: 1, minWidth: 0 },
        name: { fontSize: 14, fontWeight: 'bold' },
        statusRow: { marginTop: 4 },
        actions: { flexDirection: 'row', gap: 6, alignItems: 'center' },
        blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, marginTop: 40 },
        blockedTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
        blockedText: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const adminState = usePlatformAdmin();
  const [players, setPlayers] = useState<Player[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const hasDataRef = useRef(false);
  const forceFreshRef = useRef(false);

  const load = useCallback(
    async (isActive: () => boolean, forceFresh = false) => {
      if (!isSupabaseConfigured) {
        if (isActive()) {
          setPlayers([]);
          hasDataRef.current = false;
          setErrorMsg(tx('Player management is temporarily unavailable.', 'खेलाडी व्यवस्थापन अस्थायी रूपमा अनुपलब्ध छ।'));
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      if (forceFresh) invalidateCache(PLAYERS_CACHE_KEY);
      try {
        const withAvatars = await queryWithCache<Player[]>(PLAYERS_CACHE_KEY, async () => {
          const { data, error } = await supabase
            .from('profiles')
            .select('id, display_name, status, avatar_path')
            .order('display_name')
            .limit(150);
          if (error) throw error;
          const raw = (data ?? []) as Player[];
          return Promise.all(
            raw.map(async (p) => ({
              ...p,
              avatar_url: p.avatar_path ? await getImageUrl('avatars', p.avatar_path).catch(() => null) : null,
            })),
          );
        });
        if (!isActive()) return;
        setPlayers(withAvatars);
        hasDataRef.current = withAvatars.length > 0;
        setErrorMsg(null);
        setLoading(false);
        setRefreshing(false);
      } catch (e) {
        if (!isActive()) return;
        setPlayers([]);
        hasDataRef.current = false;
        setErrorMsg(friendlyError(e));
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tx],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (hasDataRef.current ? prev : true));
      const forceFresh = forceFreshRef.current;
      forceFreshRef.current = false;
      void reloadKey;
      void load(() => active, forceFresh);
      return () => {
        active = false;
      };
    }, [load, reloadKey]),
  );

  const requestReload = useCallback(() => {
    forceFreshRef.current = true;
    setRefreshing(true);
    setReloadKey((v) => v + 1);
  }, []);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q && !p.display_name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [players, search, statusFilter]);

  const setStatus = useCallback(
    (player: Player, status: 'active' | 'suspended') => {
      const suspending = status === 'suspended';
      void (async () => {
        const ok = await showConfirm({
          title: suspending ? tx('Suspend player?', 'खेलाडी निलम्बन गर्ने?') : tx('Reactivate player?', 'खेलाडी पुनःसक्रिय गर्ने?'),
          message: suspending
            ? `${player.display_name} ${tx('will lose access and their pending requests will be cancelled.', 'को पहुँच हट्नेछ र बाँकी अनुरोधहरू रद्द हुनेछन्।')}`
            : `${player.display_name} ${tx('will be able to use the app again.', 'फेरि एप प्रयोग गर्न सक्नेछन्।')}`,
          confirmText: suspending ? tx('Suspend', 'निलम्बन') : tx('Reactivate', 'पुनःसक्रिय'),
          cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
          destructive: suspending,
        });
        if (!ok) return;
        setBusyId(player.id);
        const { error } = await supabase.rpc('admin_set_user_status', {
          p_user_id: player.id,
          p_status: status,
          p_reason: null,
        });
        setBusyId('');
        if (error) {
          showToast.error(friendlyError(error), tx('Could not update player', 'खेलाडी अपडेट भएन'));
          return;
        }
        invalidateCache(PLAYERS_CACHE_KEY);
        setPlayers((current) => current.map((row) => (row.id === player.id ? { ...row, status } : row)));
      })();
    },
    [tx],
  );

  const keyOf = useCallback((p: Player) => p.id, []);

  const openProfile = useCallback(
    (p: Player) => navigation.navigate('SinglePlayerProfile', { id: p.id }),
    [navigation],
  );

  const rowLabel = useCallback(
    (p: Player) =>
      `${p.display_name}, ${
        p.status === 'suspended'
          ? tx('Suspended', 'निलम्बित')
          : p.status === 'deleted'
            ? tx('Deleted', 'मेटाइएको')
            : tx('Active', 'सक्रिय')
      }`,
    [tx],
  );

  const renderItem = useCallback(
    (p: Player) => (
      <Card style={styles.playerCard}>
        <TouchableOpacity
          style={styles.rowInner}
          onPress={() => openProfile(p)}
          accessibilityRole="button"
          accessibilityLabel={rowLabel(p)}
        >
          <Avatar name={p.display_name} imageUrl={p.avatar_url} size="md" />
          <View style={styles.info}>
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
              {p.display_name}
            </Text>
            <View style={styles.statusRow}>
              <StatusPill
                label={
                  p.status === 'suspended'
                    ? tx('Suspended', 'निलम्बित')
                    : p.status === 'deleted'
                      ? tx('Deleted', 'मेटाइएको')
                      : tx('Active', 'सक्रिय')
                }
                tone={p.status === 'suspended' ? 'danger' : p.status === 'deleted' ? 'muted' : 'success'}
              />
            </View>
          </View>
        </TouchableOpacity>
        <View style={styles.actions}>
          {p.status === 'active' ? (
            <Button
              label={busyId === p.id ? '…' : tx('Suspend', 'निलम्बन')}
              variant="danger"
              size="sm"
              disabled={busyId === p.id}
              accessibilityLabel={tx(`Suspend ${p.display_name}`, `${p.display_name} निलम्बन`)}
              onPress={() => setStatus(p, 'suspended')}
            />
          ) : p.status === 'suspended' ? (
            <Button
              label={busyId === p.id ? '…' : tx('Reactivate', 'पुनःसक्रिय')}
              variant="soft"
              size="sm"
              disabled={busyId === p.id}
              accessibilityLabel={tx(`Reactivate ${p.display_name}`, `${p.display_name} पुनःसक्रिय`)}
              onPress={() => setStatus(p, 'active')}
            />
          ) : null}
        </View>
      </Card>
    ),
    [styles, colors.text, tx, busyId, openProfile, rowLabel, setStatus],
  );

  const listHeader = useMemo(
    () => (
      <>
        <Input
          placeholder={tx('Search player name...', 'खेलाडी नाम खोज्नुहोस्...')}
          value={search}
          onChangeText={setSearch}
          leftIcon="search"
          rightIcon={search.length > 0 ? 'close-circle' : undefined}
          onRightIconPress={() => setSearch('')}
          rightIconAccessibilityLabel="Clear search"
        />
        <ChipGroup style={styles.filterRow}>
          {(['all', 'active', 'suspended'] as const).map((tab) => (
            <Chip
              key={tab}
              label={
                tab === 'all'
                  ? tx('All', 'सबै')
                  : tab === 'active'
                    ? tx('Active', 'सक्रिय')
                    : tx('Suspended', 'निलम्बित')
              }
              selected={statusFilter === tab}
              onPress={() => setStatusFilter(tab)}
            />
          ))}
        </ChipGroup>
      </>
    ),
    [tx, search, statusFilter, styles.filterRow],
  );

  const header = (
    <ScreenHeader
      title={tx('Manage Players', 'खेलाडी व्यवस्थापन')}
      left={
        <Button
          iconOnly
          variant="ghost"
          icon="chevron-back"
          accessibilityLabel={tx('Go back', 'पछाडि')}
          onPress={navigation.goBack}
        />
      }
    />
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>{tx('Platform admins only', 'केवल प्लेटफर्म प्रशासक')}</Text>
          <Text style={styles.blockedText}>{tx('Managing athletes across the platform requires administrator privileges.', 'प्लेटफर्मभर खेलाडी व्यवस्थापन गर्न प्रशासक अधिकार चाहिन्छ।')}</Text>
          <Button label={tx('Go Back', 'पछाडि')} variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      <VirtualizedList<Player>
        style={styles.list}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        data={filteredPlayers}
        loading={loading}
        error={errorMsg}
        keyOf={keyOf}
        renderItem={renderItem}
        extraData={busyId}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={<EmptyState emoji="🏃" title={tx('No players', 'कुनै खेलाडी छैन')} subtitle={tx('No player profiles match your filters.', 'तपाईंको फिल्टरसँग मिल्ने कुनै खेलाडी प्रोफाइल छैन।')} />}
        onRetry={requestReload}
        refreshing={refreshing}
        onRefresh={requestReload}
        refreshTintColor={colors.accent}
        skeleton={4}
        skeletonVariant="card"
        rowAccessibilityLabel={rowLabel}
      />
    </Screen>
  );
}
