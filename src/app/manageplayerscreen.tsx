import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Avatar, Button, EmptyState, Input, ScreenHeader } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';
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

export default function ManagePlayersScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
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
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
        title: { fontSize: 18, fontWeight: 'bold', color: colors.text },
        container: { flex: 1, paddingHorizontal: 16 },
        searchBox: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          minHeight: 42,
          marginBottom: 10,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 13.5, paddingVertical: 8 },
        filterRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
        chip: {
          backgroundColor: colors.surface,
          borderRadius: 16,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderWidth: 1,
          borderColor: colors.border,
        },
        chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
        chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
        playerCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 10 },
        info: { flex: 1, minWidth: 0 },
        name: { fontSize: 14, fontWeight: 'bold' },
        email: { fontSize: 11, marginTop: 2 },
        actions: { flexDirection: 'row', gap: 6, alignItems: 'center' },
        empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 24 },
        retry: { alignSelf: 'center', marginTop: 12 },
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

  const load = useCallback(async (isActive: () => boolean) => {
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
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, status, avatar_path')
      .order('display_name')
      .limit(150);
    if (!isActive()) return;
    if (error) {
      setPlayers([]);
      hasDataRef.current = false;
      setErrorMsg(friendlyError(error));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const raw = (data ?? []) as Player[];
    const withAvatars = await Promise.all(
      raw.map(async (p) => ({
        ...p,
        avatar_url: p.avatar_path ? await getImageUrl('avatars', p.avatar_path).catch(() => null) : null,
      })),
    );
    if (!isActive()) return;
    setPlayers(withAvatars);
    hasDataRef.current = withAvatars.length > 0;
    setErrorMsg(null);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (hasDataRef.current ? prev : true));
      void load(() => active);
      void reloadKey;
      return () => {
        active = false;
      };
    }, [load, reloadKey]),
  );

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q && !p.display_name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [players, search, statusFilter]);

  const setStatus = (player: Player, status: 'active' | 'suspended') => {
    const suspending = status === 'suspended';
    Alert.alert(
      suspending ? tx('Suspend player?', 'खेलाडी निलम्बन गर्ने?') : tx('Reactivate player?', 'खेलाडी पुनःसक्रिय गर्ने?'),
      suspending
        ? `${player.display_name} ${tx('will lose access and their pending requests will be cancelled.', 'को पहुँच हट्नेछ र बाँकी अनुरोधहरू रद्द हुनेछन्।')}`
        : `${player.display_name} ${tx('will be able to use the app again.', 'फेरि एप प्रयोग गर्न सक्नेछन्।')}`,
      [
        { text: tx('Cancel', 'रद्द गर्नुहोस्'), style: 'cancel' },
        {
          text: suspending ? tx('Suspend', 'निलम्बन') : tx('Reactivate', 'पुनःसक्रिय'),
          style: suspending ? 'destructive' : 'default',
          onPress: () => {
            void (async () => {
              setBusyId(player.id);
              const { error } = await supabase.rpc('admin_set_user_status', {
                p_user_id: player.id,
                p_status: status,
                p_reason: null,
              });
              setBusyId('');
              if (error) {
                Alert.alert(tx('Could not update player', 'खेलाडी अपडेट भएन'), friendlyError(error));
                return;
              }
              setPlayers((current) => current.map((row) => (row.id === player.id ? { ...row, status } : row)));
            })();
          },
        },
      ],
    );
  };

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
    <Screen header={header}>
      <FlatList
        showsVerticalScrollIndicator={false}
        style={styles.container}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        data={filteredPlayers}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setReloadKey((v) => v + 1);
            }}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <>
            <Input
              placeholder={tx('Search player name...', 'खेलाडी नाम खोज्नुहोस्...')}
              value={search}
              onChangeText={setSearch}
              leftIcon="search"
              rightIcon={search.length > 0 ? 'close-circle' : undefined}
              onRightIconPress={() => setSearch('')}
            />
            <View style={styles.filterRow}>
              {(['all', 'active', 'suspended'] as const).map((tab) => {
                const active = statusFilter === tab;
                return (
                  <TouchableOpacity
                    key={tab}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setStatusFilter(tab)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {tab === 'all'
                        ? tx('All', 'सबै')
                        : tab === 'active'
                          ? tx('Active', 'सक्रिय')
                          : tx('Suspended', 'निलम्बित')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        }
        renderItem={({ item: p }) => (
          <Card style={styles.playerCard}>
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}
              onPress={() => navigation.navigate('SinglePlayerProfile', { id: p.id })}
            >
              <Avatar name={p.display_name} imageUrl={p.avatar_url} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                  {p.display_name}
                </Text>
                <Text
                  style={[
                    styles.email,
                    { color: p.status === 'suspended' ? colors.danger : colors.textSecondary },
                  ]}
                >
                  {p.status === 'suspended' ? tx('Suspended', 'निलम्बित') : p.status === 'deleted' ? tx('Deleted', 'मेटाइएको') : tx('Active', 'सक्रिय')}
                </Text>
              </View>
            </TouchableOpacity>
            <View style={styles.actions}>
              {p.status === 'active' ? (
                <Button
                  label={busyId === p.id ? '…' : tx('Suspend', 'निलम्बन')}
                  variant="danger"
                  size="sm"
                  disabled={busyId === p.id}
                  onPress={() => setStatus(p, 'suspended')}
                />
              ) : p.status === 'suspended' ? (
                <Button
                  label={busyId === p.id ? '…' : tx('Reactivate', 'पुनःसक्रिय')}
                  variant="soft"
                  size="sm"
                  disabled={busyId === p.id}
                  onPress={() => setStatus(p, 'active')}
                />
              ) : null}
            </View>
          </Card>
        )}
        ListEmptyComponent={
          loading ? (
            <ListSkeleton rows={4} />
          ) : errorMsg ? (
            <View>
              <Text style={styles.empty}>{errorMsg}</Text>
              <Button
                label={tx('Try Again', 'फेरि प्रयास')}
                variant="outline"
                size="sm"
                onPress={() => setReloadKey((value) => value + 1)}
                style={styles.retry}
              />
            </View>
          ) : (
            <EmptyState emoji="🏃" title={tx('No players', 'कुनै खेलाडी छैन')} subtitle={tx('No player profiles match your filters.', 'तपाईंको फिल्टरसँग मिल्ने कुनै खेलाडी प्रोफाइल छैन।')} />
          )
        }
      />
    </Screen>
  );
}
