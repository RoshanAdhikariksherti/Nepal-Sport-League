import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  RefreshControl,
  TextInput,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { hasTeamAdminRole, teamRoleLabel } from '@/lib/team-roles';
import { getImageUrl } from '@/lib/storage';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { control, radii } from '@/theme/colors';
import { Screen, Avatar, EmptyState, Button, Pill, IconButton, MemoListRow } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { useLanguage } from '@/lib/i18n';

/** Row shape of `public.get_team_squad(p_team_id)`. */
type SquadMember = {
  user_id: string | null;
  display_name: string;
  avatar_path: string | null;
  avatar_url?: string | null;
  role: string;
  position: string | null;
  matches_played: number | null;
  rating_avg: number | null;
};

export default function TeamPlayersScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const { language } = useLanguage();
  const { isOnline } = useNetworkStatus();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 12,
          gap: 10,
        },
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
        title: { fontSize: 18, fontWeight: 'bold', color: colors.text },
        subtitle: { fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
        container: { flex: 1, paddingHorizontal: 16 },
        offlineBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 16,
          paddingVertical: 8,
          backgroundColor: colors.warningSoft,
        },
        offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
        searchWrap: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface,
          borderRadius: radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          minHeight: control.touchTargetMin,
          marginBottom: 12,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 13.5, paddingVertical: 8 },
        playerRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          marginBottom: 10,
          borderWidth: 1,
          borderColor: colors.border,
        },
        info: { flex: 1, minWidth: 0 },
        nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
        name: { fontSize: 14, fontWeight: 'bold', flexShrink: 1 },
        role: { fontSize: 11.5, marginTop: 3 },
        rating: { fontSize: 11.5, fontWeight: 'bold' },
        errorText: { color: colors.danger, textAlign: 'center', paddingVertical: 16 },
        retry: { alignSelf: 'center', marginTop: 12 },
      }),
    [colors],
  );

  const params = useLocalSearchParams<{ teamId?: string; id?: string }>();
  const teamId = params.teamId ?? params.id ?? '';
  const [teamName, setTeamName] = useState(tx('Team Players', 'टोलीका खेलाडीहरू'));
  const [canManage, setCanManage] = useState(false);
  const [players, setPlayers] = useState<SquadMember[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const hasDataRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (hasDataRef.current ? prev : true));
      void reloadKey;
      setErrorMsg(null);
      if (!teamId || !isSupabaseConfigured) {
        setPlayers([]);
        hasDataRef.current = false;
        if (!teamId)
          setErrorMsg(tx('Open the squad from one of your teams.', 'आफ्नो कुनै टोलीबाट खेलाडी सूची खोल्नुहोस्।'));
        setLoading(false);
        setRefreshing(false);
        return () => {
          active = false;
        };
      }
      void (async () => {
        try {
          const [squadRes, profileRes] = await Promise.all([
            cachedRpc<SquadMember[]>('get_team_squad', { p_team_id: teamId }),
            supabase.rpc('get_team_profile', { p_team_id: teamId }),
          ]);
          if (squadRes.error) throw squadRes.error;
          const rows = (squadRes.data ?? []) as SquadMember[];
          const withAvatars = await Promise.all(
            rows.map(async (member) => ({
              ...member,
              avatar_url: member.avatar_path
                ? await getImageUrl('avatars', member.avatar_path).catch(() => null)
                : null,
            })),
          );
          if (!active) return;
          if (!profileRes.error && profileRes.data) {
            const profile = profileRes.data as { name?: string; my_role?: string | null };
            if (profile.name) setTeamName(tx(`${profile.name} Squad`, `${profile.name} खेलाडीहरू`));
            setCanManage(hasTeamAdminRole(profile.my_role ?? null));
          }
          setPlayers(withAvatars);
          hasDataRef.current = withAvatars.length > 0;
        } catch (error) {
          if (active) {
            setPlayers([]);
            hasDataRef.current = false;
            setErrorMsg(friendlyError(error));
          }
        } finally {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      })();
      return () => {
        active = false;
      };
    }, [teamId, reloadKey, tx]),
  );

  // Role / membership changes (invite accepted, role updated) mutate team_members
  // while this screen is focused → drop the cached squad so the refetch is fresh.
  useRealtimeChannel({
    name: 'team-squad',
    table: 'team_members',
    event: '*',
    filter: teamId ? `team_id=eq.${teamId}` : undefined,
    enabled: isSupabaseConfigured && Boolean(teamId),
    debounceMs: 700,
    onEvent: () => {
      invalidateRpc('get_team_squad');
      setReloadKey((value) => value + 1);
    },
  });

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) =>
        p.display_name.toLowerCase().includes(q) ||
        teamRoleLabel(p.role).toLowerCase().includes(q) ||
        Boolean(p.position && p.position.toLowerCase().includes(q)),
    );
  }, [players, search]);

  const onRefresh = useCallback(() => {
    invalidateRpc('get_team_squad');
    setRefreshing(true);
    setReloadKey((value) => value + 1);
  }, []);

  const onRetry = useCallback(() => {
    invalidateRpc('get_team_squad');
    setReloadKey((value) => value + 1);
  }, []);

  const onInvite = useCallback(() => {
    // Returning from the invite flow must show the updated squad, so drop the
    // cache before leaving (the focus refetch then runs against a cold cache).
    invalidateRpc('get_team_squad');
    navigation.navigate('TeamInvite', { teamId });
  }, [navigation, teamId]);

  const keyExtractor = useCallback(
    (player: SquadMember, index: number) =>
      player.user_id ?? `invite:${player.display_name}:${player.role}:${player.position ?? ''}:${index}`,
    [],
  );

  const renderPlayer = useCallback(
    (player: SquadMember) => {
      const isLeader = hasTeamAdminRole(player.role);
      return (
        <>
          <Avatar name={player.display_name} imageUrl={player.avatar_url} size="md" />
          <View style={styles.info}>
            <View style={styles.nameRow}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
                {player.display_name}
              </Text>
              {isLeader ? <Pill label={teamRoleLabel(player.role)} variant="info" /> : null}
            </View>
            <Text style={[styles.role, { color: colors.textSecondary }]}>
              {[
                !isLeader ? teamRoleLabel(player.role) : null,
                player.position,
                tx(
                  `${player.matches_played ?? 0} match${(player.matches_played ?? 0) === 1 ? '' : 'es'}`,
                  `${player.matches_played ?? 0} खेल`,
                ),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <Text style={[styles.rating, { color: colors.accent }]}>
            {player.rating_avg == null ? tx('New', 'नयाँ') : `★ ${Number(player.rating_avg).toFixed(1)}`}
          </Text>
          {player.user_id ? <Ionicons name="chevron-forward" size={16} color={colors.textMuted} /> : null}
        </>
      );
    },
    [tx, styles, colors],
  );

  const openProfile = useCallback(
    (player: SquadMember) => {
      if (player.user_id) navigation.navigate('SinglePlayerProfile', { id: player.user_id });
    },
    [navigation],
  );

  const rowAccessibilityLabel = useCallback(
    (player: SquadMember) => tx(`Open ${player.display_name}'s profile`, `${player.display_name}को प्रोफाइल खोल्नुहोस्`),
    [tx],
  );

  const renderItem = useCallback(
    ({ item }: { item: SquadMember }) => (
      <MemoListRow
        item={item}
        renderItem={renderPlayer}
        style={styles.playerRow}
        onPress={item.user_id ? openProfile : undefined}
        accessibilityLabel={item.user_id ? rowAccessibilityLabel : undefined}
      />
    ),
    [renderPlayer, styles.playerRow, openProfile, rowAccessibilityLabel],
  );

  const searchHeader = useMemo(
    () =>
      players.length > 0 ? (
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={control.iconSm} color={colors.textMuted} />
          <TextInput
            accessibilityLabel={tx(
              'Filter squad members',
              'टोली सदस्यहरू फिल्टर गर्नुहोस्',
            )}
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={tx('Filter by player name, role, or position...', 'नाम, भूमिका वा स्थानबाट फिल्टर गर्नुहोस्...')}
            placeholderTextColor={colors.textPlaceholder}
            autoCapitalize="none"
          />
          {search.length > 0 ? (
            <IconButton
              icon="close-circle"
              size="sm"
              accessibilityLabel={tx('Clear search', 'खोजी खाली गर्नुहोस्')}
              onPress={() => setSearch('')}
            />
          ) : null}
        </View>
      ) : null,
    [players.length, search, styles, colors, tx],
  );

  const emptyComponent = useMemo(
    () => (
      <View>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.errorText}>{errorMsg}</Text>
            {teamId ? (
              <Button
                label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
                variant="outline"
                size="sm"
                onPress={onRetry}
                style={styles.retry}
              />
            ) : (
              <Button
                label={tx('View My Teams', 'मेरा टोलीहरू हेर्नुहोस्')}
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('MyTeams')}
                style={styles.retry}
              />
            )}
          </View>
        ) : players.length > 0 ? (
          <EmptyState
            emoji="🔍"
            title={tx('No matches', 'कुनै मिल्ने भेटिएन')}
            subtitle={tx('No squad members match your search.', 'तपाईंको खोजीसँग मिल्ने कुनै सदस्य छैन।')}
          />
        ) : (
          <EmptyState
            emoji="👥"
            title={tx('No players', 'खेलाडी छैन')}
            subtitle={tx('Invite players to your team.', 'आफ्नो टोलीमा खेलाडीलाई निमन्त्रणा गर्नुहोस्।')}
          />
        )}
      </View>
    ),
    [loading, errorMsg, players.length, teamId, styles, tx, onRetry, navigation],
  );

  return (
    <Screen
      scroll={false}
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <IconButton
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{teamName}</Text>
              <Text style={styles.subtitle}>
                {tx(
                  `${players.length} squad member${players.length === 1 ? '' : 's'}`,
                  `${players.length} टोली सदस्य`,
                )}
              </Text>
            </View>
          </View>
          {canManage && teamId ? (
            <Button
              size="sm"
              variant="primary"
              icon="person-add-outline"
              label={tx('Invite', 'निमन्त्रणा')}
              accessibilityLabel={tx('Invite players', 'खेलाडीलाई निमन्त्रणा गर्नुहोस्')}
              onPress={onInvite}
            />
          ) : null}
        </View>
      }
    >
      {!isOnline && players.length > 0 ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached squad.', 'अफलाइन — भण्डारित टोली देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      <FlatList
        showsVerticalScrollIndicator={false}
        style={styles.container}
        data={filteredPlayers}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        ListHeaderComponent={searchHeader}
        {...listPerfProps}
        ListEmptyComponent={emptyComponent}
      />
    </Screen>
  );
}
