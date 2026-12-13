import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { getImageUrl } from '@/lib/storage';
import { sportName, useSports } from '@/lib/sports';
import { canManageTeam, teamRoleLabel } from '@/lib/team-roles';
import { radii } from '@/theme/colors';
import { Avatar, Button, EmptyState, Pill, Screen, useToast } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { shareGroundLocation, isValidCoordinates } from '@/lib/ground-location';

type MyTeam = {
  team_id: string;
  name: string;
  sport_id: number;
  logo_path?: string | null;
  logo_url?: string | null;
  skill: string;
  home_area: string | null;
  home_ground?: string | null;
  home_lat?: number | null;
  home_lng?: number | null;
  team_size: number;
  members: number;
  role: string;
  my_request_status: string | null;
};

export default function MyTeamsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const router = useRouter();
  const toast = useToast();
  const { sports } = useSports();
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
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        title: { fontSize: 18, fontWeight: 'bold' },
        container: { flex: 1, paddingHorizontal: 16 },
        quickRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
        quickChip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          paddingVertical: 8,
        },
        quickText: { color: colors.text, fontSize: 12, fontWeight: '600' },
        teamCard: {
          padding: 12,
          borderRadius: radii.md,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          marginBottom: 10,
          gap: 8,
        },
        teamTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        info: { flex: 1, minWidth: 0 },
        name: { fontSize: 14, fontWeight: 'bold' },
        meta: { fontSize: 11.5, marginTop: 2 },
        actionBar: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        },
        miniBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          backgroundColor: colors.surfaceAlt,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 8,
        },
        miniBtnText: { color: colors.text, fontSize: 11.5, fontWeight: '600' },
        empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 28 },
        retry: { alignSelf: 'center', marginTop: 12 },
      }),
    [colors],
  );

  const [teams, setTeams] = useState<MyTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const fetchTeams = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured) {
      if (isActive()) {
        setTeams([]);
        setErrorMsg('Team list is temporarily unavailable.');
        setLoading(false);
        setRefreshing(false);
      }
      return;
    }
    try {
      const { data, error } = await supabase.rpc('list_my_teams');
      if (error) throw error;
      const base = (data ?? []) as MyTeam[];
      const ids = base.map((t) => t.team_id).filter(Boolean);
      const coordMap = new Map<string, { home_lat: number | null; home_lng: number | null }>();
      if (ids.length > 0) {
        const { data: teamCoords } = await supabase
          .from('teams')
          .select('id, home_lat, home_lng')
          .in('id', ids);
        for (const row of (teamCoords ?? []) as { id: string; home_lat: number | null; home_lng: number | null }[]) {
          coordMap.set(row.id, {
            home_lat: row.home_lat != null ? Number(row.home_lat) : null,
            home_lng: row.home_lng != null ? Number(row.home_lng) : null,
          });
        }
      }
      const enriched = await Promise.all(
        base.map(async (team) => {
          const coords = coordMap.get(team.team_id);
          const logoUrl = team.logo_path
            ? await getImageUrl('team-logos', team.logo_path).catch(() => null)
            : null;
          return {
            ...team,
            logo_url: logoUrl,
            home_lat: coords?.home_lat ?? null,
            home_lng: coords?.home_lng ?? null,
          };
        }),
      );
      if (isActive()) {
        setTeams(enriched);
        setErrorMsg(null);
      }
    } catch (error) {
      if (isActive()) {
        setTeams([]);
        setErrorMsg(friendlyError(error));
      }
    } finally {
      if (isActive()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void reloadKey;
      setLoading(true);
      setErrorMsg(null);
      void fetchTeams(() => active);
      return () => {
        active = false;
      };
    }, [fetchTeams, reloadKey]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchTeams(() => true);
  }, [fetchTeams]);

  const handleTrackGround = (team: MyTeam) => {
    const hasCoords = isValidCoordinates(team.home_lat, team.home_lng);
    router.push({
      pathname: '/mapviewscreen',
      params: hasCoords
        ? {
            mode: 'grounds',
            track: '1',
            lat: String(team.home_lat),
            lng: String(team.home_lng),
            groundName: team.home_ground || `${team.name} Home Ground`,
            ...(team.home_area ? { areaLabel: team.home_area } : {}),
          }
        : {
            mode: 'grounds',
            track: '1',
            ...(team.home_ground ? { groundName: team.home_ground } : {}),
          },
    });
  };

  const handleShareGround = (team: MyTeam) => {
    if (!isValidCoordinates(team.home_lat, team.home_lng)) return;
    void shareGroundLocation({
      name: team.home_ground || `${team.name} Home Ground`,
      area_label: team.home_area,
      lat: team.home_lat as number,
      lng: team.home_lng as number,
    }).then((res) => {
      if (res.copied) toast.success('Home ground location copied!');
      else if (res.shared) toast.success('Home ground location shared!');
    });
  };

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={navigation.goBack}
            >
              <Ionicons name="chevron-back" size={24} color={colors.accent} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>My Teams</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Join with invite code"
              onPress={() => navigation.navigate('TeamInvite')}
            >
              <Ionicons name="ticket-outline" size={22} color={colors.accent} />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Create team"
              onPress={() => navigation.navigate('CreateTeam')}
            >
              <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
            </TouchableOpacity>
          </View>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        <View style={styles.quickRow}>
          <TouchableOpacity style={styles.quickChip} onPress={() => navigation.navigate('CreateTeam')}>
            <Ionicons name="add-outline" size={16} color={colors.accent} />
            <Text style={styles.quickText}>Create Team</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickChip} onPress={() => navigation.navigate('TeamInvite')}>
            <Ionicons name="key-outline" size={15} color={colors.accent} />
            <Text style={styles.quickText}>Join via Code</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickChip} onPress={() => navigation.navigate('TeamsDirectory')}>
            <Ionicons name="search-outline" size={15} color={colors.accent} />
            <Text style={styles.quickText}>Browse Directory</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <ListSkeleton rows={3} />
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
        ) : teams.length > 0 ? (
          teams.map((team) => {
            const hasCoords = isValidCoordinates(team.home_lat, team.home_lng);
            return (
              <View key={team.team_id} style={styles.teamCard}>
                <TouchableOpacity
                  style={styles.teamTop}
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('TeamProfileDetail', { id: team.team_id })}
                >
                  <Avatar name={team.name} size="md" imageUrl={team.logo_url} />
                  <View style={styles.info}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                        {team.name}
                      </Text>
                      {team.my_request_status === 'pending' ? (
                        <Pill label="Request pending" variant="warn" />
                      ) : null}
                    </View>
                    <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>
                      {sportName(sports, team.sport_id)} · {teamRoleLabel(team.role)} · {team.members}/{team.team_size} players
                    </Text>
                    {team.home_ground || team.home_area ? (
                      <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
                        {[team.home_ground, team.home_area].filter(Boolean).join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                </TouchableOpacity>

                <View style={styles.actionBar}>
                  {canManageTeam(team.role) ? (
                    <TouchableOpacity
                      style={styles.miniBtn}
                      onPress={() => navigation.navigate('ManageTeamDetails', { id: team.team_id })}
                    >
                      <Ionicons name="settings-outline" size={14} color={colors.accent} />
                      <Text style={[styles.miniBtnText, { color: colors.accent }]}>Manage</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={styles.miniBtn}
                    onPress={() => navigation.navigate('TeamPlayers', { teamId: team.team_id })}
                  >
                    <Ionicons name="people-outline" size={14} color={colors.text} />
                    <Text style={styles.miniBtnText}>Squad</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.miniBtn}
                    onPress={() => navigation.navigate('TeamMatches', { teamId: team.team_id })}
                  >
                    <Ionicons name="football-outline" size={14} color={colors.text} />
                    <Text style={styles.miniBtnText}>Matches</Text>
                  </TouchableOpacity>
                  {team.home_ground || hasCoords ? (
                    <TouchableOpacity style={styles.miniBtn} onPress={() => handleTrackGround(team)}>
                      <Ionicons name="navigate-outline" size={14} color={colors.primary} />
                      <Text style={[styles.miniBtnText, { color: colors.primary }]}>Track Ground</Text>
                    </TouchableOpacity>
                  ) : null}
                  {hasCoords ? (
                    <TouchableOpacity style={styles.miniBtn} onPress={() => handleShareGround(team)}>
                      <Ionicons name="share-social-outline" size={14} color={colors.text} />
                      <Text style={styles.miniBtnText}>Share</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          })
        ) : (
          <EmptyState
            emoji="🛡️"
            title="No teams yet"
            subtitle="Join an existing team with an invite code or create your own."
            actions={
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  label="Create a Team"
                  variant="primary"
                  size="sm"
                  onPress={() => navigation.navigate('CreateTeam')}
                />
                <Button
                  label="Browse Teams"
                  variant="outline"
                  size="sm"
                  onPress={() => navigation.navigate('TeamsDirectory')}
                />
              </View>
            }
          />
        )}
      </ScrollView>
    </Screen>
  );
}
