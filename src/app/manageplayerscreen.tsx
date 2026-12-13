import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Avatar, Button, EmptyState } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useAppNavigation } from '@/hooks/use-app-navigation';

type Player = {
  id: string;
  display_name: string;
  status: string;
  avatar_path?: string | null;
  avatar_url?: string | null;
};

export default function ManagePlayersScreen() {
  const colors = useThemeColors();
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

  const load = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured) {
      if (isActive()) {
        setPlayers([]);
        setErrorMsg('Player management is temporarily unavailable.');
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
    setErrorMsg(null);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (players.length === 0 ? true : prev));
      void load(() => active);
      void reloadKey;
      return () => {
        active = false;
      };
    }, [load, reloadKey, players.length]),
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
      suspending ? 'Suspend player?' : 'Reactivate player?',
      suspending
        ? `${player.display_name} will lose access and their pending requests will be cancelled.`
        : `${player.display_name} will be able to use the app again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: suspending ? 'Suspend' : 'Reactivate',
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
                Alert.alert('Could not update player', friendlyError(error));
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
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backBtn}
          onPress={navigation.goBack}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.title}>Manage Players</Text>
      </View>
      <View style={{ width: 24 }} />
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>Platform admins only</Text>
          <Text style={styles.blockedText}>Managing athletes across the platform requires administrator privileges.</Text>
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
      >
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search player name..."
            placeholderTextColor={colors.textPlaceholder}
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 ? (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={17} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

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
                  {tab[0].toUpperCase() + tab.slice(1)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>{errorMsg}</Text>
            <Button
              label="Try Again"
              variant="outline"
              size="sm"
              onPress={() => setReloadKey((value) => value + 1)}
              style={styles.retry}
            />
          </View>
        ) : filteredPlayers.length > 0 ? (
          filteredPlayers.map((p) => (
            <Card key={p.id} style={styles.playerCard}>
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
                    {p.status === 'suspended' ? 'Suspended' : p.status === 'deleted' ? 'Deleted' : 'Active'}
                  </Text>
                </View>
              </TouchableOpacity>
              <View style={styles.actions}>
                {p.status === 'active' ? (
                  <Button
                    label={busyId === p.id ? '…' : 'Suspend'}
                    variant="danger"
                    size="sm"
                    disabled={busyId === p.id}
                    onPress={() => setStatus(p, 'suspended')}
                  />
                ) : p.status === 'suspended' ? (
                  <Button
                    label={busyId === p.id ? '…' : 'Reactivate'}
                    variant="soft"
                    size="sm"
                    disabled={busyId === p.id}
                    onPress={() => setStatus(p, 'active')}
                  />
                ) : null}
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="🏃" title="No players" subtitle="No player profiles match your filters." />
        )}
      </ScrollView>
    </Screen>
  );
}
