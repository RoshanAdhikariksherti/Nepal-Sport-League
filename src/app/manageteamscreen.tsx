import React, { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { queryWithCache, invalidateCache } from '@/lib/query-cache';
import { isMissingRpcError } from '@/lib/admin-helpers';
import { invalidateRpc } from '@/lib/queries';
import { listPerfProps } from '@/lib/list-perf';
import { sportName, useSports, type Sport } from '@/lib/sports';
import { isValidCoordinates } from '@/lib/ground-location';
import { useLanguage, type Language } from '@/lib/i18n';
import { skillLabel } from '@/lib/skill-label';
import { useThemeColors } from '@/theme/theme-context';
import { control, type ThemeColors } from '@/theme/colors';
import { Avatar, Button, Card, EmptyState, IconButton, Screen, Select, showConfirm, showToast } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { ListSkeleton } from '@/components/shimmer';

type Team = {
  id: string;
  name: string;
  home_area: string | null;
  home_ground: string | null;
  home_lat: number | null;
  home_lng: number | null;
  sport_id: number;
  status: string;
  skill: string;
};

/** Short freshness window for the admin teams read — balances 2G data saving with freshness. */
const MANAGE_TTL_MS = 20_000;
/** Cache-key prefix for the manage-teams read; invalidate (by prefix) after a delete or manual refresh. */
const MANAGE_TEAMS_CACHE_PREFIX = 'manage:teams';

function buildStyles(colors: ThemeColors) {
  return StyleSheet.create({
    header: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { fontSize: 18, fontWeight: 'bold' },
    listContent: { paddingHorizontal: 16, paddingBottom: 24 },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surface,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      marginBottom: 10,
      minHeight: control.touchTargetMin,
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 13.5, paddingVertical: 8 },
    sportRow: { flexDirection: 'row', gap: 12, paddingVertical: 2, paddingRight: 4, paddingBottom: 10 },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    offlineBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: colors.warningSoft,
    },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
    teamCard: { padding: 12, marginBottom: 10, gap: 10 },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    info: { flex: 1 },
    name: { fontSize: 14, fontWeight: 'bold' },
    district: { fontSize: 11.5, marginTop: 2 },
    rowName: { color: colors.text },
    rowMeta: { color: colors.textSecondary },
    rowGround: { color: colors.textMuted },
    actions: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 24 },
    retry: { alignSelf: 'center', marginTop: 12 },
    blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, marginTop: 40 },
    blockedTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
    blockedText: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  });
}

type ManageStyles = ReturnType<typeof buildStyles>;

type TeamRowProps = {
  team: Team;
  deletable: boolean;
  busy: boolean;
  styles: ManageStyles;
  colors: ThemeColors;
  sports: Sport[];
  language: Language;
  onView: (id: string) => void;
  onEdit: (id: string) => void;
  onTrack: (team: Team) => void;
  onDelete: (team: Team) => void;
};

const TeamRow = memo(function TeamRow({
  team: t,
  deletable,
  busy,
  styles,
  colors,
  sports,
  language,
  onView,
  onEdit,
  onTrack,
  onDelete,
}: TeamRowProps) {
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const hasCoords = isValidCoordinates(
    t.home_lat != null ? Number(t.home_lat) : null,
    t.home_lng != null ? Number(t.home_lng) : null,
  );
  return (
    <Card style={styles.teamCard}>
      <View style={styles.topRow}>
        <Avatar name={t.name} size="md" />
        <View style={styles.info}>
          <Text style={[styles.name, styles.rowName]} numberOfLines={2}>
            {t.name}
          </Text>
          <Text style={[styles.district, styles.rowMeta]} numberOfLines={2}>
            {[sportName(sports, t.sport_id), skillLabel(t.skill, language), t.home_area].filter(Boolean).join(' · ')}
          </Text>
          {t.home_ground ? (
            <Text style={[styles.district, styles.rowGround]} numberOfLines={2}>
              {tx('Ground', 'मैदान')}: {t.home_ground}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        <Button
          label={tx('View', 'हेर्नुहोस्')}
          variant="outline"
          size="sm"
          onPress={() => onView(t.id)}
        />
        <Button
          label={tx('Edit', 'सम्पादन')}
          variant="soft"
          size="sm"
          onPress={() => onEdit(t.id)}
        />
        {t.home_ground || hasCoords ? (
          <Button
            label={tx('Track Ground', 'मैदान ट्र्याक')}
            variant="outline"
            size="sm"
            onPress={() => onTrack(t)}
          />
        ) : null}
        {deletable ? (
          <Button
            label={busy ? '…' : tx('Delete', 'मेटाउनुहोस्')}
            variant="danger"
            size="sm"
            disabled={busy}
            onPress={() => onDelete(t)}
          />
        ) : null}
      </View>
    </Card>
  );
});

export default function ManageTeamsScreen() {
  const navigation = useAppNavigation();
  const router = useRouter();
  const colors = useThemeColors();
  const { sports } = useSports();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const styles = useMemo(() => buildStyles(colors), [colors]);

  const adminState = usePlatformAdmin();
  const { isOnline } = useNetworkStatus();
  const [teams, setTeams] = useState<Team[]>([]);
  const [deletableIds, setDeletableIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [selectedSport, setSelectedSport] = useState<number | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const fetchAll = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured) {
      if (isActive()) {
        setTeams([]);
        setDeletableIds(new Set());
        setErrorMsg('Team management is temporarily unavailable.');
        setLoading(false);
        setRefreshing(false);
      }
      return;
    }
    try {
      const { data: auth } = await supabase.auth.getUser();
      const cacheKey = `${MANAGE_TEAMS_CACHE_PREFIX}:${auth.user?.id ?? 'anon'}`;
      const result = await queryWithCache(
        cacheKey,
        async () => {
          const [teamsRes, ownedRes] = await Promise.all([
            supabase
              .from('teams')
              .select('id, name, home_area, home_ground, home_lat, home_lng, sport_id, status, skill')
              .eq('status', 'active')
              .order('name')
              .limit(150),
            auth.user
              ? supabase
                  .from('team_members')
                  .select('team_id')
                  .eq('user_id', auth.user.id)
                  .in('role', ['admin', 'captain'])
              : Promise.resolve({ data: [] as { team_id: string }[], error: null }),
          ]);
          if (teamsRes.error) throw teamsRes.error;
          if (ownedRes.error) throw ownedRes.error;
          return {
            teams: (teamsRes.data ?? []) as Team[],
            owned: (ownedRes.data ?? []) as { team_id: string }[],
          };
        },
        { ttlMs: MANAGE_TTL_MS },
      );
      if (isActive()) {
        setTeams(result.teams);
        setDeletableIds(new Set(result.owned.map((row) => row.team_id)));
        setErrorMsg(null);
      }
    } catch (error) {
      if (isActive()) {
        setTeams([]);
        setDeletableIds(new Set());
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
      setLoading(true);
      void reloadKey;
      void fetchAll(() => active);
      return () => {
        active = false;
      };
    }, [fetchAll, reloadKey]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    invalidateCache(MANAGE_TEAMS_CACHE_PREFIX);
    void fetchAll(() => true);
  }, [fetchAll]);

  const filteredTeams = useMemo(() => {
    const q = query.trim().toLowerCase();
    return teams.filter((t) => {
      if (selectedSport !== 'all' && t.sport_id !== selectedSport) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        Boolean(t.home_area?.toLowerCase().includes(q)) ||
        Boolean(t.home_ground?.toLowerCase().includes(q))
      );
    });
  }, [query, selectedSport, teams]);

  const handleDelete = useCallback(
    async (team: Team) => {
      const ok = await showConfirm({
        title: tx('Delete team?', 'टोली मेटाउने?'),
        message: tx(
          `"${team.name}" will be removed permanently. Teams with active matches cannot be deleted.`,
          `"${team.name}" स्थायी रूपमा हटाइनेछ। सक्रिय खेल भएका टोलीहरू मेटाउन मिल्दैन।`,
        ),
        confirmText: tx('Delete', 'मेटाउनुहोस्'),
        cancelText: tx('Cancel', 'रद्द'),
        destructive: true,
      });
      if (!ok) return;
      setBusyId(team.id);
      const asAdmin = adminState === 'yes';
      let { error } = await supabase.rpc(asAdmin ? 'admin_delete_team' : 'delete_team', { p_team_id: team.id });
      // Admin-only RPC not deployed yet → fall back to the owner-scoped delete.
      if (asAdmin && error && isMissingRpcError(error)) {
        ({ error } = await supabase.rpc('delete_team', { p_team_id: team.id }));
      }
      setBusyId('');
      if (error) {
        showToast.error(friendlyError(error), tx('Could not delete team', 'टोली मेटाउन सकिएन'));
        return;
      }
      // A team was removed globally: drop this screen's cached read and the shared teams cache.
      invalidateCache(MANAGE_TEAMS_CACHE_PREFIX);
      invalidateRpc('search_teams');
      setTeams((prev) => prev.filter((row) => row.id !== team.id));
    },
    [tx, adminState],
  );

  const handleView = useCallback(
    (id: string) => navigation.navigate('TeamProfileDetail', { id }),
    [navigation],
  );

  const handleEdit = useCallback(
    (id: string) => navigation.navigate('ManageTeamDetails', { id }),
    [navigation],
  );

  const handleTrack = useCallback(
    (team: Team) => {
      const hasCoords = isValidCoordinates(
        team.home_lat != null ? Number(team.home_lat) : null,
        team.home_lng != null ? Number(team.home_lng) : null,
      );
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
          : { mode: 'grounds', track: '1', ...(team.home_ground ? { groundName: team.home_ground } : {}) },
      });
    },
    [router, tx],
  );

  const keyExtractor = useCallback((item: Team) => item.id, []);

  const renderItem = useCallback(
    ({ item }: { item: Team }) => (
      <TeamRow
        team={item}
        deletable={adminState === 'yes' || deletableIds.has(item.id)}
        busy={busyId === item.id}
        styles={styles}
        colors={colors}
        sports={sports}
        language={language}
        onView={handleView}
        onEdit={handleEdit}
        onTrack={handleTrack}
        onDelete={handleDelete}
      />
    ),
    [adminState, deletableIds, busyId, styles, colors, sports, language, handleView, handleEdit, handleTrack, handleDelete],
  );

  const header = (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
          onPress={navigation.goBack}
        />
        <Text style={[styles.title, { color: colors.text }]}>{tx('Manage Teams', 'टोली व्यवस्थापन')}</Text>
      </View>
      <Text style={[styles.district, { color: colors.textMuted, marginTop: 0 }]}>
        {filteredTeams.length} {tx('active', 'सक्रिय')}
      </Text>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>{tx('Platform admins only', 'केवल प्लेटफर्म व्यवस्थापक')}</Text>
          <Text style={styles.blockedText}>
            {tx(
              'Managing teams across the platform requires administrator privileges.',
              'प्लेटफर्मभर टोली व्यवस्थापन गर्न व्यवस्थापक अधिकार आवश्यक छ।',
            )}
          </Text>
          <Button label={tx('Go Back', 'पछाडि')} variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      {!isOnline && teams.length > 0 ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached teams.', 'अफलाइन — भण्डारित टोलीहरू देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      <FlatList
        data={filteredTeams}
        keyExtractor={keyExtractor}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        ListHeaderComponent={
          <>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={16} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder={tx('Search team name, area, or ground...', 'टोली नाम, क्षेत्र वा मैदान खोज्नुहोस्...')}
                placeholderTextColor={colors.textPlaceholder}
                value={query}
                onChangeText={setQuery}
              />
              {query ? (
                <IconButton
                  icon="close-circle"
                  size="sm"
                  accessibilityLabel={tx('Clear search', 'खोजी खाली गर्नुहोस्')}
                  onPress={() => setQuery('')}
                />
              ) : null}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportRow}>
              <Select
                label={tx('Sport', 'खेल')}
                style={styles.dropdownItem}
                value={String(selectedSport)}
                options={[
                  { value: 'all', label: tx('All Sports', 'सबै खेलहरू') },
                  ...sports.map((s) => ({ value: String(s.id), label: s.name })),
                ]}
                onChange={(v) => setSelectedSport(v === 'all' ? 'all' : Number(v))}
                placeholder={tx('All Sports', 'सबै खेलहरू')}
                searchable
              />
            </ScrollView>

            {adminState === 'yes' ? (
              <Text style={[styles.district, { color: colors.textMuted, marginBottom: 10 }]}>
                {tx(
                  'As a platform admin you can remove any team. Teams with scheduled or awaiting-result matches are protected.',
                  'प्लेटफर्म प्रशासकको रूपमा तपाईं कुनै पनि टोली हटाउन सक्नुहुन्छ। तालिकाबद्ध वा नतिजा बाँकी खेल भएका टोलीहरू सुरक्षित छन्।',
                )}
              </Text>
            ) : filteredTeams.some((team) => !deletableIds.has(team.id)) ? (
              <Text style={[styles.district, { color: colors.textMuted, marginBottom: 10 }]}>
                {tx(
                  'Deleting is limited to teams you run; other teams can still be edited.',
                  'मेटाउने तपाईंले चलाउने टोलीमा मात्र सीमित छ; अन्य टोलीहरू सम्पादन गर्न अझै मिल्छ।',
                )}
              </Text>
            ) : null}
          </>
        }
        renderItem={renderItem}
        {...listPerfProps}
        ListEmptyComponent={loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>
              {errorMsg === 'Team management is temporarily unavailable.'
                ? tx('Team management is temporarily unavailable.', 'टोली व्यवस्थापन अस्थायी रूपमा अनुपलब्ध छ।')
                : errorMsg}
            </Text>
            <Button
              label={tx('Try Again', 'फेरि प्रयास')}
              variant="outline"
              size="sm"
              onPress={() => setReloadKey((value) => value + 1)}
              style={styles.retry}
            />
          </View>
        ) : (
          <EmptyState
            emoji="🛡️"
            title={tx('No matching teams', 'कुनै मिल्ने टोली छैन')}
            subtitle={tx('Adjust your search or sport filter.', 'आफ्नो खोज वा खेल फिल्टर समायोजन गर्नुहोस्।')}
          />
        )}
      />
    </Screen>
  );
}
