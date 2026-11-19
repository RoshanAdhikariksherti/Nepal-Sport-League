import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Avatar, Button, EmptyState } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useAppNavigation } from '@/hooks/use-app-navigation';

/**
 * Admin player list.
 *
 * The screen previously wrote `profiles.status` directly, which RLS denies (the
 * authenticated grant covers display_name/avatar_path/bio/is_public/discoverable
 * only) and sent "Edit" to the *viewer's own* profile — the edit screen never read
 * the id. Both actions now use supported paths: `admin_set_user_status` for
 * suspend/reactivate (audited server-side, refuses other platform admins) and no
 * edit shortcut, because editing another player's profile is not a shipped
 * capability.
 */
type Player = { id: string; display_name: string; status: string; home_area?: string | null };

export default function ManagePlayersScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12 },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    playerCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 10 },
    info: { flex: 1 },
    name: { fontSize: 14, fontWeight: 'bold' },
    email: { fontSize: 11, marginTop: 2 },
    actions: { flexDirection: 'row', gap: 6 },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 24 },
    retry: { alignSelf: 'center', marginTop: 12 },
    blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, marginTop: 40 },
    blockedTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
    blockedText: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  }), [colors]);

  const navigation = useAppNavigation();
  const adminState = usePlatformAdmin();
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured) {
      if (isActive()) { setPlayers([]); setErrorMsg('Player management is temporarily unavailable.'); setLoading(false); }
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, status')
      .order('display_name')
      .limit(100);
    if (!isActive()) return;
    if (error) { setPlayers([]); setErrorMsg(friendlyError(error)); }
    else { setPlayers((data ?? []) as Player[]); setErrorMsg(null); }
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void load(() => active);
    void reloadKey; // nonce: incrementing forces this effect to re-run on retry
    return () => { active = false; };
  }, [load, reloadKey]));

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
              if (error) { Alert.alert('Could not update player', friendlyError(error)); return; }
              setPlayers((current) => current.map((row) => row.id === player.id ? { ...row, status } : row));
            })();
          },
        },
      ],
    );
  };

  const header = (
    <View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Players</Text>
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
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>{errorMsg}</Text>
            <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} />
          </View>
        ) : players.length > 0 ? (
          players.map((p) => (
            <Card key={p.id} style={styles.playerCard}>
              <Avatar name={p.display_name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{p.display_name}</Text>
                <Text style={[styles.email, { color: p.status === 'suspended' ? colors.danger : colors.textSecondary }]}>
                  {p.status === 'suspended' ? 'Suspended' : p.status === 'deleted' ? 'Deleted' : 'Active'}
                </Text>
              </View>
              <View style={styles.actions}>
                {p.status === 'active' ? (
                  <Button label={busyId === p.id ? '…' : 'Suspend'} variant="danger" size="sm" disabled={busyId === p.id} onPress={() => setStatus(p, 'suspended')} />
                ) : p.status === 'suspended' ? (
                  <Button label={busyId === p.id ? '…' : 'Reactivate'} variant="soft" size="sm" disabled={busyId === p.id} onPress={() => setStatus(p, 'active')} />
                ) : null}
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="🏃" title="No players" subtitle="No player profiles are visible to you." />
        )}
      </ScrollView>
    </Screen>
  );
}
