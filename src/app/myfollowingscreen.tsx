import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useBlurOnDeactivate } from '@/hooks/use-blur-on-deactivate';
import { useLanguage } from '@/lib/i18n';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { getImageUrl } from '@/lib/storage';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { spacing } from '@/theme/colors';
import { screenColumn } from '@/lib/responsive';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { useNetworkStatus } from '@/hooks/use-network-status';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Screen,
  ScreenHeader,
  Segmented,
  VirtualizedList,
  showConfirm,
  showToast,
  useToast,
} from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

type FollowedPlayer = {
  id: string;
  display_name: string;
  avatar_path: string | null;
  avatar_url?: string | null;
  area: string | null;
  rating_avg: number | null;
  matches_played: number | null;
  followed_at: string;
};

type FollowedTeam = {
  id: string;
  name: string;
  logo_path: string | null;
  logo_url?: string | null;
  sport_id: number;
  home_area: string | null;
  skill: string | null;
  rating_avg: number | null;
  played: number | null;
  followed_at: string;
};

type FollowingPayload = { players?: FollowedPlayer[]; teams?: FollowedTeam[] };

type Follower = {
  id: string;
  display_name: string;
  avatar_path: string | null;
  avatar_url?: string | null;
  area: string | null;
  rating_avg: number | null;
  matches_played: number | null;
  followed_at: string;
  mutually_follows: boolean;
};

type FollowersPayload = { followers?: Follower[] };

export default function MyFollowingScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = useCallback(
    (en: string, ne: string) => (language === 'ne' ? ne : en),
    [language],
  );
  const navigation = useAppNavigation();
  const toast = useToast();
  const { sports } = useSports();
  const { isOnline } = useNetworkStatus();

  useBlurOnDeactivate();

  const [tab, setTab] = useState<'players' | 'teams' | 'followers'>('players');
  const [search, setSearch] = useState('');
  const [players, setPlayers] = useState<FollowedPlayer[]>([]);
  const [teams, setTeams] = useState<FollowedTeam[]>([]);
  const [followers, setFollowers] = useState<Follower[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followersError, setFollowersError] = useState<string | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        list: { padding: spacing.base, paddingBottom: spacing.xxl },
        cardGap: { marginBottom: spacing.md },
        row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
        info: { flex: 1 },
        name: { color: colors.text, fontSize: 15, fontWeight: '800' },
        sub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
        toolbar: { paddingHorizontal: spacing.base },
        segmentedWrap: { marginTop: spacing.xs, marginBottom: spacing.sm },
        stateWrap: { padding: spacing.base },
      }),
    [colors],
  );

  const loadFollowing = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      setFollowersError(null);
      if (!isSupabaseConfigured) {
        setError(tx('Service temporarily unavailable.', 'सेवा अस्थायी रूपमा अनुपलब्ध छ।'));
        setLoading(false);
        setRefreshing(false);
        return;
      }
      try {
        // list_my_followers is a DRAFT RPC (supabase/drafts/) — until it is
        // deployed its error is surfaced in the Followers tab, not swallowed.
        const [followingRes, followersRes] = await Promise.all([
          cachedRpc<FollowingPayload>('list_my_following', undefined, undefined, undefined, isRefresh),
          cachedRpc<FollowersPayload>('list_my_followers', undefined, undefined, undefined, isRefresh).catch((cause) => ({ data: null, error: cause })),
        ]);
        const { data, error: rpcErr } = followingRes;
        if (rpcErr) throw rpcErr;
        const payload = (data ?? {}) as FollowingPayload;
        const rawPlayers = payload.players ?? [];
        const rawTeams = payload.teams ?? [];

        const [resolvedPlayers, resolvedTeams] = await Promise.all([
          Promise.all(
            rawPlayers.map(async (p) => ({
              ...p,
              avatar_url: p.avatar_path
                ? await getImageUrl('avatars', p.avatar_path).catch(() => null)
                : null,
            })),
          ),
          Promise.all(
            rawTeams.map(async (t) => ({
              ...t,
              logo_url: t.logo_path
                ? await getImageUrl('team-logos', t.logo_path).catch(() => null)
                : null,
            })),
          ),
        ]);

        setPlayers(resolvedPlayers);
        setTeams(resolvedTeams);

        const followersErr = (followersRes as { error?: unknown }).error;
        if (followersErr) {
          setFollowersError(friendlyError(followersErr));
          setFollowers([]);
        } else {
          const rawFollowers = ((followersRes as { data?: FollowersPayload }).data ?? {}).followers ?? [];
          const resolvedFollowers = await Promise.all(
            rawFollowers.map(async (f) => ({
              ...f,
              avatar_url: f.avatar_path
                ? await getImageUrl('avatars', f.avatar_path).catch(() => null)
                : null,
            })),
          );
          setFollowers(resolvedFollowers);
        }
      } catch (err) {
        setError(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tx],
  );

  useFocusEffect(
    useCallback(() => {
      void loadFollowing(false);
    }, [loadFollowing]),
  );

  const onRealtimeChange = useCallback(() => {
    void loadFollowing(true);
  }, [loadFollowing]);

  useRealtimeChannel({
    name: 'my-following-players',
    table: 'user_follows',
    event: '*',
    onEvent: onRealtimeChange,
    enabled: isSupabaseConfigured,
  });
  useRealtimeChannel({
    name: 'my-following-teams',
    table: 'team_follows',
    event: '*',
    onEvent: onRealtimeChange,
    enabled: isSupabaseConfigured,
  });

  const unfollowPlayer = useCallback(
    (player: FollowedPlayer) => {
      if (workingId) return;
      void (async () => {
        const ok = await showConfirm({
          title: tx('Unfollow this player?', 'यो खेलाडीलाई अनफलो गर्ने?'),
          message: tx(
            `You will stop seeing ${player.display_name}'s updates.`,
            `${player.display_name} का अपडेट अब देखिने छैन।`,
          ),
          confirmText: tx('Unfollow', 'अनफलो'),
          cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
          destructive: true,
        });
        if (!ok || workingId) return;
        setWorkingId(player.id);
        const { error: err } = await supabase.rpc('unfollow_user', { p_user_id: player.id });
        setWorkingId(null);
        if (err) {
          showToast.error(friendlyError(err), tx('Could not unfollow', 'अनफलो गर्न सकिएन'));
          return;
        }
        invalidateRpc('list_my_following');
        setPlayers((prev) => prev.filter((p) => p.id !== player.id));
        toast.success(tx(`Unfollowed ${player.display_name}`, `${player.display_name} लाई अनफलो गरियो`));
      })();
    },
    [workingId, tx, toast],
  );

  const unfollowTeam = useCallback(
    (team: FollowedTeam) => {
      if (workingId) return;
      void (async () => {
        const ok = await showConfirm({
          title: tx('Unfollow this team?', 'यो टोलीलाई अनफलो गर्ने?'),
          message: tx(
            `You will stop seeing ${team.name}'s updates.`,
            `${team.name} का अपडेट अब देखिने छैन।`,
          ),
          confirmText: tx('Unfollow', 'अनफलो'),
          cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
          destructive: true,
        });
        if (!ok || workingId) return;
        setWorkingId(team.id);
        const { error: err } = await supabase.rpc('unfollow_team', { p_team_id: team.id });
        setWorkingId(null);
        if (err) {
          showToast.error(friendlyError(err), tx('Could not unfollow', 'अनफलो गर्न सकिएन'));
          return;
        }
        invalidateRpc('list_my_following');
        setTeams((prev) => prev.filter((t) => t.id !== team.id));
        toast.success(tx(`Unfollowed ${team.name}`, `${team.name} लाई अनफलो गरियो`));
      })();
    },
    [workingId, tx, toast],
  );

  const toggleFollowBack = useCallback(
    (follower: Follower) => {
      if (workingId) return;
      void (async () => {
        setWorkingId(follower.id);
        const next = !follower.mutually_follows;
        const { error: err } = await supabase.rpc(next ? 'follow_user' : 'unfollow_user', { p_user_id: follower.id });
        setWorkingId(null);
        if (err) {
          showToast.error(friendlyError(err), tx('Could not update follow', 'पछ्याउने अद्यावधिक गर्न सकिएन'));
          return;
        }
        invalidateRpc('list_my_followers');
        invalidateRpc('list_my_following');
        setFollowers((prev) =>
          prev.map((f) => (f.id === follower.id ? { ...f, mutually_follows: next } : f)),
        );
        toast.success(
          next
            ? tx(`Following ${follower.display_name}`, `${follower.display_name} लाई पछ्याइयो`)
            : tx(`Unfollowed ${follower.display_name}`, `${follower.display_name} लाई अनफलो गरियो`),
        );
      })();
    },
    [workingId, tx, toast],
  );

  const openPlayer = useCallback(
    (item: FollowedPlayer) => navigation.navigate('SinglePlayerProfile', { id: item.id }),
    [navigation],
  );
  const openTeam = useCallback(
    (item: FollowedTeam) => navigation.navigate('TeamProfileDetail', { id: item.id }),
    [navigation],
  );

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) =>
        p.display_name.toLowerCase().includes(q) || (p.area ?? '').toLowerCase().includes(q),
    );
  }, [players, search]);

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        sportName(sports, t.sport_id).toLowerCase().includes(q) ||
        (t.home_area ?? '').toLowerCase().includes(q),
    );
  }, [teams, search, sports]);

  const filteredFollowers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return followers;
    return followers.filter(
      (f) =>
        f.display_name.toLowerCase().includes(q) || (f.area ?? '').toLowerCase().includes(q),
    );
  }, [followers, search]);

  const keyOfPlayer = useCallback((item: FollowedPlayer) => item.id, []);
  const keyOfTeam = useCallback((item: FollowedTeam) => item.id, []);
  const keyOfFollower = useCallback((item: Follower) => item.id, []);

  const renderPlayerRow = useCallback(
    (item: FollowedPlayer) => (
      <Card style={styles.cardGap}>
        <View style={styles.row}>
          <Pressable
            style={[styles.row, { flex: 1 }]}
            accessibilityRole="button"
            accessibilityLabel={tx(
              `View ${item.display_name}`,
              `${item.display_name} हेर्नुहोस्`,
            )}
            onPress={() => openPlayer(item)}
          >
            <Avatar name={item.display_name} imageUrl={item.avatar_url} size="sm" />
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={2}>
                {item.display_name}
              </Text>
              <Text style={styles.sub} numberOfLines={2}>
                {item.area || tx('Nepal', 'नेपाल')}
                {item.rating_avg != null ? ` · ★ ${Number(item.rating_avg).toFixed(1)}` : ''}
                {item.matches_played != null
                  ? ` · ${item.matches_played} ${tx('matches', 'खेल')}`
                  : ''}
              </Text>
            </View>
          </Pressable>
          <Button
            size="sm"
            variant="outline"
            loading={workingId === item.id}
            label={tx('Unfollow', 'अनफलो')}
            accessibilityLabel={tx(
              `Unfollow ${item.display_name}`,
              `${item.display_name} लाई अनफलो गर्नुहोस्`,
            )}
            onPress={() => unfollowPlayer(item)}
          />
        </View>
      </Card>
    ),
    [styles, tx, workingId, openPlayer, unfollowPlayer],
  );

  const renderTeamRow = useCallback(
    (item: FollowedTeam) => (
      <Card style={styles.cardGap}>
        <View style={styles.row}>
          <Pressable
            style={[styles.row, { flex: 1 }]}
            accessibilityRole="button"
            accessibilityLabel={tx(`View ${item.name}`, `${item.name} हेर्नुहोस्`)}
            onPress={() => openTeam(item)}
          >
            <Avatar name={item.name} imageUrl={item.logo_url} size="sm" sport />
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={2}>
                {item.name}
              </Text>
              <Text style={styles.sub} numberOfLines={2}>
                {sportName(sports, item.sport_id)}
                {item.home_area ? ` · ${item.home_area}` : ''}
                {item.rating_avg != null ? ` · ★ ${Number(item.rating_avg).toFixed(1)}` : ''}
              </Text>
            </View>
          </Pressable>
          <Button
            size="sm"
            variant="outline"
            loading={workingId === item.id}
            label={tx('Unfollow', 'अनफलो')}
            accessibilityLabel={tx(
              `Unfollow ${item.name}`,
              `${item.name} लाई अनफलो गर्नुहोस्`,
            )}
            onPress={() => unfollowTeam(item)}
          />
        </View>
      </Card>
    ),
    [styles, tx, workingId, sports, openTeam, unfollowTeam],
  );

  const openFollower = useCallback(
    (item: Follower) => navigation.navigate('SinglePlayerProfile', { id: item.id }),
    [navigation],
  );

  const renderFollowerRow = useCallback(
    (item: Follower) => (
      <Card style={styles.cardGap}>
        <View style={styles.row}>
          <Pressable
            style={[styles.row, { flex: 1 }]}
            accessibilityRole="button"
            accessibilityLabel={tx(
              `View ${item.display_name}`,
              `${item.display_name} हेर्नुहोस्`,
            )}
            onPress={() => openFollower(item)}
          >
            <Avatar name={item.display_name} imageUrl={item.avatar_url} size="sm" />
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={2}>
                {item.display_name}
              </Text>
              <Text style={styles.sub} numberOfLines={2}>
                {item.area || tx('Nepal', 'नेपाल')}
                {item.rating_avg != null ? ` · ★ ${Number(item.rating_avg).toFixed(1)}` : ''}
                {item.matches_played != null
                  ? ` · ${item.matches_played} ${tx('matches', 'खेल')}`
                  : ''}
              </Text>
            </View>
          </Pressable>
          <Button
            size="sm"
            variant={item.mutually_follows ? 'primary' : 'outline'}
            loading={workingId === item.id}
            label={item.mutually_follows ? tx('Following', 'पछ्याइरहेको') : tx('Follow back', 'फिर्ता पछ्याउनुहोस्')}
            accessibilityLabel={
              item.mutually_follows
                ? tx(`Unfollow ${item.display_name}`, `${item.display_name} लाई अनफलो गर्नुहोस्`)
                : tx(`Follow back ${item.display_name}`, `${item.display_name} लाई फिर्ता पछ्याउनुहोस्`)
            }
            onPress={() => toggleFollowBack(item)}
          />
        </View>
      </Card>
    ),
    [styles, tx, workingId, openFollower, toggleFollowBack],
  );

  const onRefresh = useCallback(() => void loadFollowing(true), [loadFollowing]);

  const playersEmpty = useMemo(
    () => (
      <EmptyState
        emoji="👥"
        title={
          !isOnline
            ? tx('You appear to be offline', 'तपाईं अफलाइन देखिनुहुन्छ')
            : search
              ? tx('No matching players', 'कुनै मिल्ने खेलाडी भेटिएन')
              : tx('Not following any players yet', 'अहिलेसम्म कुनै खेलाडी पछ्याउनुभएको छैन')
        }
        subtitle={
          !isOnline
            ? tx('Reconnect to refresh your following list.', 'सूची ताजा गर्न इन्टरनेटसँग जोडिनुहोस्।')
            : tx(
                'Follow players to see their updates instantly in your Following feed.',
                'खेलाडीका अपडेट तुरुन्तै हेर्न तिनीहरूलाई पछ्याउनुहोस्।',
              )
        }
        actions={
          isOnline ? (
            <Button
              size="sm"
              label={tx('Find Players', 'खेलाडी खोज्नुहोस्')}
              onPress={() => navigation.navigate('PlayersDirectory')}
            />
          ) : (
            <Button size="sm" label={tx('Retry', 'पुनःप्रयास')} onPress={onRefresh} />
          )
        }
      />
    ),
    [isOnline, search, tx, navigation, onRefresh],
  );

  const teamsEmpty = useMemo(
    () => (
      <EmptyState
        emoji="🛡️"
        title={
          !isOnline
            ? tx('You appear to be offline', 'तपाईं अफलाइन देखिनुहुन्छ')
            : search
              ? tx('No matching teams', 'कुनै मिल्ने टोली भेटिएन')
              : tx('Not following any teams yet', 'अहिलेसम्म कुनै टोली पछ्याउनुभएको छैन')
        }
        subtitle={
          !isOnline
            ? tx('Reconnect to refresh your following list.', 'सूची ताजा गर्न इन्टरनेटसँग जोडिनुहोस्।')
            : tx(
                'Follow favorite teams to get their instant posts, challenges, and match updates.',
                'मनपर्ने टोलीका पोस्ट र अपडेट तुरुन्तै पाउन तिनीहरूलाई पछ्याउनुहोस्।',
              )
        }
        actions={
          isOnline ? (
            <Button
              size="sm"
              label={tx('Find Teams', 'टोली खोज्नुहोस्')}
              onPress={() => navigation.navigate('FindTeam')}
            />
          ) : (
            <Button size="sm" label={tx('Retry', 'पुनःप्रयास')} onPress={onRefresh} />
          )
        }
      />
    ),
    [isOnline, search, tx, navigation, onRefresh],
  );

  const followersEmpty = useMemo(
    () => (
      <EmptyState
        emoji="❤️"
        title={
          !isOnline
            ? tx('You appear to be offline', 'तपाईं अफलाइन देखिनुहुन्छ')
            : search
              ? tx('No matching followers', 'कुनै मिल्ने अनुयायी भेटिएन')
              : tx('No followers yet', 'अहिलेसम्म कुनै अनुयायी छैन')
        }
        subtitle={
          !isOnline
            ? tx('Reconnect to refresh your followers list.', 'अनुयायी सूची ताजा गर्न इन्टरनेटसँग जोडिनुहोस्।')
            : tx(
                'When players follow you, they appear here.',
                'खेलाडीहरूले तपाईंलाई पछ्याएपछि यहाँ देखिनेछन्।',
              )
        }
        actions={
          isOnline ? (
            <Button
              size="sm"
              label={tx('Find Players', 'खेलाडी खोज्नुहोस्')}
              onPress={() => navigation.navigate('PlayersDirectory')}
            />
          ) : (
            <Button size="sm" label={tx('Retry', 'पुनःप्रयास')} onPress={onRefresh} />
          )
        }
      />
    ),
    [isOnline, search, tx, navigation, onRefresh],
  );

  const followersUnavailable = useMemo(
    () => (
      <EmptyState
        emoji="⏳"
        title={tx('Followers list unavailable', 'अनुयायी सूची उपलब्ध छैन')}
        subtitle={
          followersError
            ? `${followersError} ${tx('(needs the list_my_followers backend update)', '(list_my_followers ब्याकएन्ड अपडेट चाहिन्छ)')}`
            : tx('The followers list needs a backend update that has not been deployed yet.', 'अनुयायी सूचीका लागि ब्याकएन्ड अपडेट अझै डिप्लोय भएको छैन।')
        }
        actions={<Button size="sm" label={tx('Retry', 'पुनःप्रयास')} onPress={onRefresh} />}
      />
    ),
    [followersError, tx, onRefresh],
  );

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Following & Followers', 'पछ्याएका र अनुयायीहरू')}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि')}
              onPress={navigation.goBack}
            />
          }
        />
      }
    >
      <View style={styles.toolbar}>
        <Input
          placeholder={
            tab === 'players'
              ? tx('Search followed players...', 'पछ्याएका खेलाडी खोज्नुहोस्...')
              : tab === 'teams'
                ? tx('Search followed teams...', 'पछ्याएका टोली खोज्नुहोस्...')
                : tx('Search followers...', 'अनुयायीहरू खोज्नुहोस्...')
          }
          value={search}
          onChangeText={setSearch}
          leftIcon="search-outline"
          rightIcon={search ? 'close-circle' : undefined}
          onRightIconPress={() => setSearch('')}
          rightIconAccessibilityLabel="Clear search"
        />
        <View style={styles.segmentedWrap}>
          <Segmented
            options={[
              { label: `${tx('Players', 'खेलाडीहरू')} (${players.length})`, value: 'players' },
              { label: `${tx('Teams', 'टोलीहरू')} (${teams.length})`, value: 'teams' },
              { label: `${tx('Followers', 'अनुयायीहरू')} (${followers.length})`, value: 'followers' },
            ]}
            value={tab}
            onChange={(v) => setTab(v as 'players' | 'teams' | 'followers')}
          />
        </View>
      </View>

      {loading ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <View style={styles.stateWrap}>
          <ErrorState
            title={tx('Could not load following list', 'सूची लोड गर्न सकिएन')}
            message={error}
            onRetry={() => void loadFollowing(false)}
          />
        </View>
      ) : tab === 'players' ? (
        <VirtualizedList
          data={filteredPlayers}
          loading={false}
          keyOf={keyOfPlayer}
          renderItem={renderPlayerRow}
          extraData={workingId}
          contentContainerStyle={[styles.list, screenColumn]}
          refreshing={refreshing}
          onRefresh={onRefresh}
          refreshTintColor={colors.primary}
          ListEmptyComponent={playersEmpty}
        />
      ) : tab === 'teams' ? (
        <VirtualizedList
          data={filteredTeams}
          loading={false}
          keyOf={keyOfTeam}
          renderItem={renderTeamRow}
          extraData={workingId}
          contentContainerStyle={[styles.list, screenColumn]}
          refreshing={refreshing}
          onRefresh={onRefresh}
          refreshTintColor={colors.primary}
          ListEmptyComponent={teamsEmpty}
        />
      ) : followersError ? (
        <View style={styles.stateWrap}>{followersUnavailable}</View>
      ) : (
        <VirtualizedList
          data={filteredFollowers}
          loading={false}
          keyOf={keyOfFollower}
          renderItem={renderFollowerRow}
          extraData={workingId}
          contentContainerStyle={[styles.list, screenColumn]}
          refreshing={refreshing}
          onRefresh={onRefresh}
          refreshTintColor={colors.primary}
          ListEmptyComponent={followersEmpty}
        />
      )}
    </Screen>
  );
}
