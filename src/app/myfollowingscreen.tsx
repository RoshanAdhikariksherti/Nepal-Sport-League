import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { getImageUrl } from '@/lib/storage';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { screenColumn } from '@/lib/responsive';
import { listPerfProps } from '@/lib/list-perf';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Screen,
  ScreenHeader,
  Segmented,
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

export default function MyFollowingScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (en: string, ne: string) => (language === 'ne' ? ne : en);
  const navigation = useAppNavigation();
  const toast = useToast();
  const { sports } = useSports();

  const [tab, setTab] = useState<'players' | 'teams'>('players');
  const [search, setSearch] = useState('');
  const [players, setPlayers] = useState<FollowedPlayer[]>([]);
  const [teams, setTeams] = useState<FollowedTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        list: { padding: 16, paddingBottom: 32 },
        cardGap: { marginBottom: 10 },
        row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        info: { flex: 1 },
        name: { color: colors.text, fontSize: 15, fontWeight: '800' },
        sub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
      }),
    [colors],
  );

  const loadFollowing = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    if (!isSupabaseConfigured) {
      setError(tx('Service temporarily unavailable.', 'सेवा अस्थायी रूपमा अनुपलब्ध छ।'));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const { data, error: rpcErr } = await supabase.rpc('list_my_following');
      if (rpcErr) throw rpcErr;
      const payload = (data ?? {}) as { players?: FollowedPlayer[]; teams?: FollowedTeam[] };
      const rawPlayers = payload.players ?? [];
      const rawTeams = payload.teams ?? [];

      const [resolvedPlayers, resolvedTeams] = await Promise.all([
        Promise.all(
          rawPlayers.map(async (p) => ({
            ...p,
            avatar_url: p.avatar_path ? await getImageUrl('avatars', p.avatar_path).catch(() => null) : null,
          })),
        ),
        Promise.all(
          rawTeams.map(async (t) => ({
            ...t,
            logo_url: t.logo_path ? await getImageUrl('team-logos', t.logo_path).catch(() => null) : null,
          })),
        ),
      ]);

      setPlayers(resolvedPlayers);
      setTeams(resolvedTeams);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [language]);

  useFocusEffect(
    useCallback(() => {
      void loadFollowing(false);
      if (!isSupabaseConfigured) return;
      const scheduled = debounce(() => { void loadFollowing(true); }, 600);
      const channel = supabase
        .channel('my-following-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'user_follows' }, () => scheduled.run())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'team_follows' }, () => scheduled.run())
        .subscribe(realtimeStatusLogger('my-following-live'));
      return () => {
        scheduled.cancel();
        void supabase.removeChannel(channel);
      };
    }, [loadFollowing]),
  );

  const unfollowPlayer = (player: FollowedPlayer) => {
    if (workingId) return;
    setWorkingId(player.id);
    void (async () => {
      const { error: err } = await supabase.rpc('unfollow_user', { p_user_id: player.id });
      setWorkingId(null);
      if (err) {
        showToast.error(friendlyError(err), tx('Could not unfollow', 'अनफलो गर्न सकिएन'));
        return;
      }
      setPlayers((prev) => prev.filter((p) => p.id !== player.id));
      toast.success(tx(`Unfollowed ${player.display_name}`, `${player.display_name} लाई अनफलो गरियो`));
    })();
  };

  const unfollowTeam = (team: FollowedTeam) => {
    if (workingId) return;
    setWorkingId(team.id);
    void (async () => {
      const { error: err } = await supabase.rpc('unfollow_team', { p_team_id: team.id });
      setWorkingId(null);
      if (err) {
        showToast.error(friendlyError(err), tx('Could not unfollow', 'अनफलो गर्न सकिएन'));
        return;
      }
      setTeams((prev) => prev.filter((t) => t.id !== team.id));
      toast.success(tx(`Unfollowed ${team.name}`, `${team.name} लाई अनफलो गरियो`));
    })();
  };

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return players;
    return players.filter((p) =>
      p.display_name.toLowerCase().includes(q) || (p.area ?? '').toLowerCase().includes(q),
    );
  }, [players, search]);

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter((t) =>
      t.name.toLowerCase().includes(q) ||
      sportName(sports, t.sport_id).toLowerCase().includes(q) ||
      (t.home_area ?? '').toLowerCase().includes(q),
    );
  }, [teams, search, sports]);

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('My Following', 'मैले पछ्याएका')}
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
      }
    >
      <View style={{ paddingHorizontal: 16 }}>
        <Input
          placeholder={
            tab === 'players'
              ? tx('Search followed players...', 'पछ्याएका खेलाडी खोज्नुहोस्...')
              : tx('Search followed teams...', 'पछ्याएका टोली खोज्नुहोस्...')
          }
          value={search}
          onChangeText={setSearch}
          leftIcon="search-outline"
          rightIcon={search ? 'close-circle' : undefined}
          onRightIconPress={() => setSearch('')}
        />
        <View style={{ marginTop: 4, marginBottom: 8 }}>
          <Segmented
            options={[
              { label: `${tx('Players', 'खेलाडीहरू')} (${players.length})`, value: 'players' },
              { label: `${tx('Teams', 'टोलीहरू')} (${teams.length})`, value: 'teams' },
            ]}
            value={tab}
            onChange={(v) => setTab(v as 'players' | 'teams')}
          />
        </View>
      </View>

      {loading ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <View style={{ padding: 16 }}>
          <ErrorState
            title={tx('Could not load following list', 'सूची लोड गर्न सकिएन')}
            message={error}
            onRetry={() => void loadFollowing(false)}
          />
        </View>
      ) : tab === 'players' ? (
        <FlatList
          data={filteredPlayers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, screenColumn]}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadFollowing(true)} />}
          ListEmptyComponent={
            <EmptyState
              emoji="👥"
              title={search ? tx('No matching players', 'कुनै मिल्ने खेलाडी भेटिएन') : tx('Not following any players yet', 'अहिलेसम्म कुनै खेलाडी पछ्याउनुभएको छैन')}
              subtitle={tx(
                'Follow players to see their updates instantly in your Following feed.',
                'खेलाडीका अपडेट तुरुन्तै हेर्न तिनीहरूलाई पछ्याउनुहोस्।',
              )}
              actions={
                <Button
                  size="sm"
                  label={tx('Find Players', 'खेलाडी खोज्नुहोस्')}
                  onPress={() => navigation.navigate('PlayersDirectory')}
                />
              }
            />
          }
          renderItem={({ item }) => (
            <Card style={styles.cardGap}>
              <View style={styles.row}>
                <TouchableOpacity
                  style={[styles.row, { flex: 1 }]}
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('SinglePlayerProfile', { id: item.id })}
                >
                  <Avatar name={item.display_name} imageUrl={item.avatar_url} size="sm" />
                  <View style={styles.info}>
                    <Text style={styles.name} numberOfLines={1}>{item.display_name}</Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {item.area || tx('Nepal', 'नेपाल')}
                      {item.rating_avg != null ? ` · ★ ${Number(item.rating_avg).toFixed(1)}` : ''}
                      {item.matches_played != null ? ` · ${item.matches_played} ${tx('matches', 'खेल')}` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
                <Button
                  size="sm"
                  variant="outline"
                  loading={workingId === item.id}
                  label={tx('Unfollow', 'अनफलो')}
                  onPress={() => unfollowPlayer(item)}
                />
              </View>
            </Card>
          )}
        />
      ) : (
        <FlatList
          data={filteredTeams}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, screenColumn]}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadFollowing(true)} />}
          ListEmptyComponent={
            <EmptyState
              emoji="🛡️"
              title={search ? tx('No matching teams', 'कुनै मिल्ने टोली भेटिएन') : tx('Not following any teams yet', 'अहिलेसम्म कुनै टोली पछ्याउनुभएको छैन')}
              subtitle={tx(
                'Follow favorite teams to get their instant posts, challenges, and match updates.',
                'मनपर्ने टोलीका पोस्ट र अपडेट तुरुन्तै पाउन तिनीहरूलाई पछ्याउनुहोस्।',
              )}
              actions={
                <Button
                  size="sm"
                  label={tx('Find Teams', 'टोली खोज्नुहोस्')}
                  onPress={() => navigation.navigate('FindTeam')}
                />
              }
            />
          }
          renderItem={({ item }) => (
            <Card style={styles.cardGap}>
              <View style={styles.row}>
                <TouchableOpacity
                  style={[styles.row, { flex: 1 }]}
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('TeamProfileDetail', { id: item.id })}
                >
                  <Avatar name={item.name} imageUrl={item.logo_url} size="sm" sport />
                  <View style={styles.info}>
                    <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {sportName(sports, item.sport_id)}
                      {item.home_area ? ` · ${item.home_area}` : ''}
                      {item.rating_avg != null ? ` · ★ ${Number(item.rating_avg).toFixed(1)}` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
                <Button
                  size="sm"
                  variant="outline"
                  loading={workingId === item.id}
                  label={tx('Unfollow', 'अनफलो')}
                  onPress={() => unfollowTeam(item)}
                />
              </View>
            </Card>
          )}
        />
      )}
    </Screen>
  );
}
