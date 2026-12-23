import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { getImageUrl } from '@/lib/storage';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { sportName, useSports, type Sport } from '@/lib/sports';
import { canManageTeam, teamRoleLabel } from '@/lib/team-roles';
import { control, radii, type ThemeColors } from '@/theme/colors';
import { Avatar, Button, EmptyState, IconButton, Pill, Screen, useToast } from '@/components/ui';
import { useAppNavigation, type RouteKey } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { shareGroundLocation, isValidCoordinates } from '@/lib/ground-location';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useResponsive } from '@/lib/responsive';
import { useLanguage } from '@/lib/i18n';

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

/** Short freshness window for the hot my-teams read — balances 2G data saving with freshness. */
const MY_TEAMS_TTL_MS = 20_000;

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    header: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    title: { fontSize: 18, fontWeight: 'bold' },
    quickRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
    quickChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderRadius: radii.md2,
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
    listContent: { paddingHorizontal: 16, paddingBottom: 24 },
    columnWrapper: { gap: 10 },
    teamTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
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
      borderRadius: radii.sm2,
    },
    miniBtnText: { color: colors.text, fontSize: 11.5, fontWeight: '600' },
    offlineBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: colors.warningSoft,
    },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 28 },
    retry: { alignSelf: 'center', marginTop: 12 },
  });
}

type RowStyles = ReturnType<typeof makeStyles>;

type TeamRowProps = {
  team: MyTeam;
  styles: RowStyles;
  colors: ThemeColors;
  sports: Sport[];
  tx: (english: string, nepali: string) => string;
  onOpen: (team: MyTeam) => void;
  onManage: (team: MyTeam) => void;
  onSquad: (team: MyTeam) => void;
  onMatches: (team: MyTeam) => void;
  onTrack: (team: MyTeam) => void;
  onShare: (team: MyTeam) => void;
};

/**
 * Memoized team card. Stable props (theme colors, styles, tx, sport catalog and the
 * navigation handlers are all useCallback/useMemo'd) let React.memo skip re-rendering
 * rows on unrelated parent re-renders. Keys come from `team_id`, never the index.
 */
const TeamRow = memo(function TeamRow({
  team,
  styles,
  colors,
  sports,
  tx,
  onOpen,
  onManage,
  onSquad,
  onMatches,
  onTrack,
  onShare,
}: TeamRowProps) {
  const hasCoords = isValidCoordinates(team.home_lat, team.home_lng);
  return (
    <View style={styles.teamCard}>
      <TouchableOpacity
        style={styles.teamTop}
        accessibilityRole="button"
        accessibilityLabel={tx(`Open ${team.name}`, `${team.name} खोल्नुहोस्`)}
        onPress={() => onOpen(team)}
      >
        <Avatar name={team.name} size="md" imageUrl={team.logo_url} />
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
              {team.name}
            </Text>
            {team.my_request_status === 'pending' ? (
              <Pill label={tx('Request pending', 'अनुरोध बाँकी')} variant="warn" />
            ) : null}
          </View>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {sportName(sports, team.sport_id)} · {teamRoleLabel(team.role)} · {team.members}/{team.team_size} {tx('players', 'खेलाडी')}
          </Text>
          {team.home_ground || team.home_area ? (
            <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
              {[team.home_ground, team.home_area].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={control.iconMd} color={colors.textMuted} />
      </TouchableOpacity>

      <View style={styles.actionBar}>
        {canManageTeam(team.role) ? (
          <TouchableOpacity
            style={styles.miniBtn}
            accessibilityRole="button"
            accessibilityLabel={tx(`Manage ${team.name}`, `${team.name} व्यवस्थापन गर्नुहोस्`)}
            onPress={() => onManage(team)}
          >
            <Ionicons name="settings-outline" size={control.iconSm} color={colors.accent} />
            <Text style={[styles.miniBtnText, { color: colors.accent }]}>{tx('Manage', 'व्यवस्थापन')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.miniBtn}
          accessibilityRole="button"
          accessibilityLabel={tx(`View ${team.name} squad`, `${team.name}का खेलाडीहरू हेर्नुहोस्`)}
          onPress={() => onSquad(team)}
        >
          <Ionicons name="people-outline" size={control.iconSm} color={colors.text} />
          <Text style={styles.miniBtnText}>{tx('Squad', 'खेलाडीहरू')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.miniBtn}
          accessibilityRole="button"
          accessibilityLabel={tx(`View ${team.name} matches`, `${team.name}का म्याचहरू हेर्नुहोस्`)}
          onPress={() => onMatches(team)}
        >
          <Ionicons name="football-outline" size={control.iconSm} color={colors.text} />
          <Text style={styles.miniBtnText}>{tx('Matches', 'म्याचहरू')}</Text>
        </TouchableOpacity>
        {team.home_ground || hasCoords ? (
          <TouchableOpacity
            style={styles.miniBtn}
            accessibilityRole="button"
            accessibilityLabel={tx(`Track ${team.name} home ground`, `${team.name}को घर मैदान पत्ता लगाउनुहोस्`)}
            onPress={() => onTrack(team)}
          >
            <Ionicons name="navigate-outline" size={control.iconSm} color={colors.primary} />
            <Text style={[styles.miniBtnText, { color: colors.primary }]}>{tx('Track Ground', 'मैदान पत्ता लगाउनुहोस्')}</Text>
          </TouchableOpacity>
        ) : null}
        {hasCoords ? (
          <TouchableOpacity
            style={styles.miniBtn}
            accessibilityRole="button"
            accessibilityLabel={tx(`Share ${team.name} home ground`, `${team.name}को घर मैदान साझा गर्नुहोस्`)}
            onPress={() => onShare(team)}
          >
            <Ionicons name="share-social-outline" size={control.iconSm} color={colors.text} />
            <Text style={styles.miniBtnText}>{tx('Share', 'साझा')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
});

export default function MyTeamsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const router = useRouter();
  const toast = useToast();
  const { sports } = useSports();
  const { language } = useLanguage();
  const { columns } = useResponsive();
  const { isOnline } = useNetworkStatus();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [teams, setTeams] = useState<MyTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const hasDataRef = useRef(false);

  const fetchTeams = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured) {
      if (isActive()) {
        setTeams([]);
        hasDataRef.current = false;
        setErrorMsg(tx('Team list is temporarily unavailable.', 'टोली सूची अहिले उपलब्ध छैन।'));
        setLoading(false);
        setRefreshing(false);
      }
      return;
    }
    try {
      const { data, error } = await cachedRpc<MyTeam[]>('list_my_teams', undefined, MY_TEAMS_TTL_MS);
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
        hasDataRef.current = enriched.length > 0;
        setErrorMsg(null);
      }
    } catch (error) {
      if (isActive()) {
        setTeams([]);
        hasDataRef.current = false;
        setErrorMsg(friendlyError(error));
      }
    } finally {
      if (isActive()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
    // NOTE: `tx` is intentionally left out of deps. Adding it (or the setters it
    // closes over) would re-trigger the focus refetch on every language toggle,
    // causing request churn. The pre-existing exhaustive-deps warning is kept as-is.
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Keep existing rows visible while refetching; only show the skeleton on first load.
      setLoading((prev) => (hasDataRef.current ? prev : true));
      void reloadKey;
      setErrorMsg(null);
      void fetchTeams(() => active);
      return () => {
        active = false;
      };
    }, [fetchTeams, reloadKey]),
  );

  const onRefresh = useCallback(() => {
    invalidateRpc('list_my_teams');
    setRefreshing(true);
    void fetchTeams(() => true);
  }, [fetchTeams]);

  const onRetry = useCallback(() => {
    invalidateRpc('list_my_teams');
    setReloadKey((value) => value + 1);
  }, []);

  // Membership can change on the screens we leave for, so drop the cached list
  // before navigating — the focus refetch then runs against a cold entry.
  const navigateInvalidating = useCallback(
    (screen: RouteKey, params?: Record<string, string>) => {
      invalidateRpc('list_my_teams');
      navigation.navigate(screen, params);
    },
    [navigation],
  );

  const handleOpen = useCallback(
    (team: MyTeam) => navigateInvalidating('TeamProfileDetail', { id: team.team_id }),
    [navigateInvalidating],
  );
  const handleManage = useCallback(
    (team: MyTeam) => navigateInvalidating('ManageTeamDetails', { id: team.team_id }),
    [navigateInvalidating],
  );
  const handleSquad = useCallback(
    (team: MyTeam) => navigation.navigate('TeamPlayers', { teamId: team.team_id }),
    [navigation],
  );
  const handleMatches = useCallback(
    (team: MyTeam) => navigation.navigate('TeamMatches', { teamId: team.team_id }),
    [navigation],
  );

  const handleTrackGround = useCallback(
    (team: MyTeam) => {
      const hasCoords = isValidCoordinates(team.home_lat, team.home_lng);
      router.push({
        pathname: '/mapviewscreen',
        params: hasCoords
          ? {
              mode: 'grounds',
              track: '1',
              lat: String(team.home_lat),
              lng: String(team.home_lng),
              groundName: team.home_ground || tx(`${team.name} Home Ground`, `${team.name} घर मैदान`),
              ...(team.home_area ? { areaLabel: team.home_area } : {}),
            }
          : {
              mode: 'grounds',
              track: '1',
              ...(team.home_ground ? { groundName: team.home_ground } : {}),
            },
      });
    },
    [router, tx],
  );

  const handleShareGround = useCallback(
    (team: MyTeam) => {
      if (!isValidCoordinates(team.home_lat, team.home_lng)) return;
      void shareGroundLocation({
        name: team.home_ground || tx(`${team.name} Home Ground`, `${team.name} घर मैदान`),
        area_label: team.home_area,
        lat: team.home_lat as number,
        lng: team.home_lng as number,
      })
        .then((res) => {
          if (res.copied) toast.success(tx('Home ground location copied!', 'घर मैदानको स्थान प्रतिलिपि भयो!'));
          else if (res.shared) toast.success(tx('Home ground location shared!', 'घर मैदानको स्थान साझा भयो!'));
        })
        .catch(() => {
          toast.error(tx('Could not share the home ground location.', 'घर मैदानको स्थान साझा गर्न सकिएन।'));
        });
    },
    [toast, tx],
  );

  const renderItem = useCallback(
    ({ item }: { item: MyTeam }) => (
      <TeamRow
        team={item}
        styles={styles}
        colors={colors}
        sports={sports}
        tx={tx}
        onOpen={handleOpen}
        onManage={handleManage}
        onSquad={handleSquad}
        onMatches={handleMatches}
        onTrack={handleTrackGround}
        onShare={handleShareGround}
      />
    ),
    [styles, colors, sports, tx, handleOpen, handleManage, handleSquad, handleMatches, handleTrackGround, handleShareGround],
  );

  const keyExtractor = useCallback((item: MyTeam) => item.team_id, []);

  const quickActions = useMemo(
    () => (
      <View style={styles.quickRow}>
        <TouchableOpacity
          style={styles.quickChip}
          accessibilityRole="button"
          accessibilityLabel={tx('Create Team', 'टोली बनाउनुहोस्')}
          onPress={() => navigateInvalidating('CreateTeam')}
        >
          <Ionicons name="add-outline" size={control.iconSm} color={colors.accent} />
          <Text style={styles.quickText}>{tx('Create Team', 'टोली बनाउनुहोस्')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickChip}
          accessibilityRole="button"
          accessibilityLabel={tx('Join via Code', 'कोडबाट जोडिनुहोस्')}
          onPress={() => navigateInvalidating('TeamInvite')}
        >
          <Ionicons name="key-outline" size={control.iconSm} color={colors.accent} />
          <Text style={styles.quickText}>{tx('Join via Code', 'कोडबाट जोडिनुहोस्')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickChip}
          accessibilityRole="button"
          accessibilityLabel={tx('Browse Directory', 'निर्देशिका हेर्नुहोस्')}
          onPress={() => navigateInvalidating('TeamDirectory')}
        >
          <Ionicons name="search-outline" size={control.iconSm} color={colors.accent} />
          <Text style={styles.quickText}>{tx('Browse Directory', 'निर्देशिका हेर्नुहोस्')}</Text>
        </TouchableOpacity>
      </View>
    ),
    [styles, colors, tx, navigateInvalidating],
  );

  const listEmpty = useMemo(
    () =>
      loading ? (
        <ListSkeleton rows={3} />
      ) : errorMsg ? (
        <View>
          <Text style={styles.empty}>{errorMsg}</Text>
          <Button
            label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
            variant="outline"
            size="sm"
            onPress={onRetry}
            style={styles.retry}
          />
        </View>
      ) : (
        <EmptyState
          emoji="🛡️"
          title={tx('No teams yet', 'अझै कुनै टोली छैन')}
          subtitle={tx(
            'Join an existing team with an invite code or create your own.',
            'निमन्त्रणा कोडबाट विद्यमान टोलीमा जोडिनुहोस् वा आफ्नै बनाउनुहोस्।',
          )}
          actions={
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                label={tx('Create a Team', 'टोली बनाउनुहोस्')}
                variant="primary"
                size="sm"
                onPress={() => navigateInvalidating('CreateTeam')}
              />
              <Button
                label={tx('Browse Teams', 'टोलीहरू हेर्नुहोस्')}
                variant="outline"
                size="sm"
                onPress={() => navigateInvalidating('TeamDirectory')}
              />
            </View>
          }
        />
      ),
    [loading, errorMsg, styles, tx, onRetry, navigateInvalidating],
  );

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <IconButton
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
            <Text style={[styles.title, { color: colors.text }]}>{tx('My Teams', 'मेरो टोलीहरू')}</Text>
          </View>
          <View style={styles.headerActions}>
            <IconButton
              icon="ticket-outline"
              accessibilityLabel={tx('Join with invite code', 'निमन्त्रणा कोडबाट जोडिनुहोस्')}
              onPress={() => navigateInvalidating('TeamInvite')}
            />
            <IconButton
              icon="add-circle-outline"
              accessibilityLabel={tx('Create team', 'टोली बनाउनुहोस्')}
              onPress={() => navigateInvalidating('CreateTeam')}
            />
          </View>
        </View>
      }
      scroll={false}
    >
      {!isOnline && teams.length > 0 ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached teams.', 'अफलाइन — भण्डारित टोलीहरू देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      <FlatList
        data={teams}
        keyExtractor={keyExtractor}
        numColumns={columns}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={columns > 1 ? styles.columnWrapper : undefined}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        ListHeaderComponent={quickActions}
        renderItem={renderItem}
        ListEmptyComponent={listEmpty}
      />
    </Screen>
  );
}
