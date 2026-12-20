import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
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
import { radii } from '@/theme/colors';
import { Screen, Avatar, EmptyState, Button, Pill } from '@/components/ui';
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
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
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
        backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
        title: { fontSize: 18, fontWeight: 'bold', color: colors.text },
        subtitle: { fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
        inviteBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          backgroundColor: colors.accent,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: radii.pill,
        },
        inviteBtnText: { color: colors.onPrimary, fontSize: 12, fontWeight: '700' },
        container: { flex: 1, paddingHorizontal: 16 },
        searchWrap: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface,
          borderRadius: radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          minHeight: 42,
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
            supabase.rpc('get_team_squad', { p_team_id: teamId }),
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
    }, [teamId, reloadKey]),
  );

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
    setRefreshing(true);
    setReloadKey((value) => value + 1);
  }, []);

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              style={styles.backBtn}
              onPress={navigation.goBack}
            >
              <Ionicons name="chevron-back" size={24} color={colors.accent} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>
                {teamName}
              </Text>
              <Text style={styles.subtitle}>
                {tx(
                  `${players.length} squad member${players.length === 1 ? '' : 's'}`,
                  `${players.length} टोली सदस्य`,
                )}
              </Text>
            </View>
          </View>
          {canManage && teamId ? (
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.inviteBtn}
              onPress={() => navigation.navigate('TeamInvite', { teamId })}
            >
              <Ionicons name="person-add-outline" size={14} color={colors.onPrimary} />
              <Text style={styles.inviteBtnText}>{tx('Invite', 'निमन्त्रणा')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      }
    >
      <FlatList
        showsVerticalScrollIndicator={false}
        style={styles.container}
        data={filteredPlayers}
        keyExtractor={(player, index) => (player.user_id ? `${player.user_id}-${index}` : `private-${index}`)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        ListHeaderComponent={
          players.length > 0 ? (
            <View style={styles.searchWrap}>
              <Ionicons name="search" size={16} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder={tx('Filter by player name, role, or position...', 'नाम, भूमिका वा स्थानबाट फिल्टर गर्नुहोस्...')}
                placeholderTextColor={colors.textPlaceholder}
                autoCapitalize="none"
              />
              {search.length > 0 ? (
                <TouchableOpacity accessibilityRole="button" onPress={() => setSearch('')}>
                  <Ionicons name="close-circle" size={17} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null
        }
        {...listPerfProps}
        ListEmptyComponent={
          loading ? (
            <ListSkeleton rows={4} />
          ) : errorMsg ? (
            <View>
              <Text style={styles.errorText}>{errorMsg}</Text>
              {teamId ? (
                <Button
                  label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
                  variant="outline"
                  size="sm"
                  onPress={() => setReloadKey((value) => value + 1)}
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
          )
        }
        renderItem={({ item: player }) => {
          const isLeader = hasTeamAdminRole(player.role);
          const row = (
            <>
              <Avatar name={player.display_name} imageUrl={player.avatar_url} size="md" />
              <View style={styles.info}>
                <View style={styles.nameRow}>
                  <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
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
          return player.user_id ? (
            <TouchableOpacity
              style={styles.playerRow}
              accessibilityRole="button"
              accessibilityLabel={tx(`Open ${player.display_name}'s profile`, `${player.display_name}को प्रोफाइल खोल्नुहोस्`)}
              onPress={() => navigation.navigate('SinglePlayerProfile', { id: player.user_id as string })}
            >
              {row}
            </TouchableOpacity>
          ) : (
            <View style={styles.playerRow}>{row}</View>
          );
        }}
      />
    </Screen>
  );
}
