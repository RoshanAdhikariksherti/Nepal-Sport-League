import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { useRealtimeOpenSpots, type StoredOpenSpot } from '@/lib/realtime-service';
import { useSports, sportName } from '@/lib/sports';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { invalidateCache, queryWithCache } from '@/lib/query-cache';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { invalidateRpc } from '@/lib/queries';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { Button, EmptyState, ErrorState, IconButton, Select, Skeleton, StatusPill, showConfirm, useToast, VirtualizedList } from '@/components/ui';
import { commonStyles } from '@/theme/styles';
import { useTheme } from '@/theme/theme-context';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useLanguage } from '@/lib/i18n';

type RecruitmentItem = {
  id: string;
  team_id: string;
  teamName: string;
  sport: string;
  title: string;
  positions: string[];
  min_skill: string;
  area: string | null;
  homeGround: string | null;
  homeLat: number | null;
  homeLng: number | null;
  description: string | null;
};

type RawRecruitment = {
  id: string;
  team_id: string;
  sport_id: number;
  title: string;
  positions: string[] | null;
  min_skill: string | null;
  area: string | null;
  description: string | null;
  team: { name?: string; home_ground?: string; home_lat?: number; home_lng?: number; home_area?: string } | null;
};

type MySpotRequestItem = {
  request_id: string;
  spot_post_id: string;
  match_id: string;
  team_id: string;
  team_name: string;
  sport_id: number;
  starts_at: string;
  ground_name: string;
  positions: string[];
  spots: number;
  spot_status: string;
  position: string | null;
  message: string | null;
  status: string;
  created_at: string;
};

type TabKey = 'Team recruitment' | 'Match spots' | 'My requests';
type RowItem = StoredOpenSpot | RecruitmentItem | MySpotRequestItem;

const RECRUITMENTS_CACHE_KEY = 'team_recruitments:open:50';

export default function PlayersNeededScreen() {
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => (language === 'ne' ? nepali : english), [language]);
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: spacing.base,
          paddingTop: spacing.xs,
          paddingBottom: spacing.xs,
          gap: spacing.sm,
        },
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
        headerTitle: commonStyles.headerTitle,
        headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
        mapBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: radii.lg,
          gap: 4,
        },
        mapBtnText: { color: colors.accent, fontWeight: '700', fontSize: 12 },
        postBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.accent,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: radii.lg,
          gap: 4,
        },
        postBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 12 },
        content: { padding: spacing.base, paddingTop: spacing.xs, paddingBottom: spacing.xxl },
        subTitle: { color: colors.textMuted, fontSize: 12, marginBottom: spacing.md },
        offlineBanner: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          backgroundColor: colors.warningSoft,
          borderRadius: radii.sm2,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
        offlineText: { color: colors.warning, fontSize: fontSize.small, fontWeight: fontWeight.medium, flex: 1 },
        searchBox: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          backgroundColor: colors.surface,
          borderRadius: radii.md2,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: spacing.md,
          minHeight: 42,
          marginBottom: spacing.md,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 13.5, paddingVertical: spacing.sm },
        tabContainer: {
          flexDirection: 'row',
          backgroundColor: colors.surface,
          borderRadius: radii.sm2,
          padding: spacing.xs,
          marginBottom: 14,
        },
        tabButton: { flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: radii.xs },
        activeTabButton: { backgroundColor: colors.accent },
        tabText: { color: colors.textMuted, fontWeight: '600', fontSize: 12 },
        activeTabText: { color: colors.onPrimary },
        selectSport: { width: 160, marginBottom: spacing.lg },
        card: {
          backgroundColor: colors.surface,
          borderRadius: radii.md2,
          padding: 14,
          marginBottom: spacing.md,
          borderWidth: 1,
          borderColor: colors.border,
        },
        cardGrid: { flex: 1 },
        columnRow: { gap: 10 },
        cardHeader: { flexDirection: 'row', alignItems: 'center' },
        cardBody: { flex: 1, marginLeft: 10 },
        avatar: {
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: colors.surfaceAlt,
          justifyContent: 'center',
          alignItems: 'center',
        },
        avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 12 },
        teamName: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
        teamSub: { color: colors.textMuted, fontSize: 11 },
        spotsBadge: { backgroundColor: colors.surfaceAlt, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radii.sm2 },
        spotsBadgeText: { color: colors.accent, fontWeight: 'bold', fontSize: 11 },
        needText: { color: colors.accent, fontSize: 12, fontWeight: '600', marginTop: spacing.md },
        matchTime: { color: colors.textSecondary, fontSize: 11.5, marginTop: spacing.xs },
        notesText: { color: colors.textMuted, fontSize: 11.5, marginTop: spacing.xs, fontStyle: 'italic' },
        applyBtn: { marginTop: spacing.md, backgroundColor: colors.accent, borderColor: colors.accent },
        actionRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
        flexBtn: { flex: 1 },
        skeletonWrap: { gap: spacing.md },
        headerSection: { paddingHorizontal: spacing.xs, paddingTop: spacing.xs },
      }),
    [colors, spacing, radii, fontSize, fontWeight],
  );

  const navigation = useAppNavigation();
  const toast = useToast();
  const { columns } = useResponsive();
  const { isOnline } = useNetworkStatus();
  const { location: userLocation } = useLiveUserLocation(true);
  const [activeTab, setActiveTab] = useState<TabKey>('Team recruitment');
  const [sport, setSport] = useState('All');
  const [search, setSearch] = useState('');
  const { sports } = useSports();

  const { spots, loading: loadingSpots, error, refresh } = useRealtimeOpenSpots();
  const [recruitments, setRecruitments] = useState<RecruitmentItem[]>([]);
  const [loadingRecruitments, setLoadingRecruitments] = useState(true);
  const [recruitError, setRecruitError] = useState<string | null>(null);
  const [myRequests, setMyRequests] = useState<MySpotRequestItem[]>([]);
  const [loadingMyRequests, setLoadingMyRequests] = useState(false);
  const [myRequestsError, setMyRequestsError] = useState<string | null>(null);
  const [adminTeamIds, setAdminTeamIds] = useState<Set<string>>(() => new Set());
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const isLoading =
    activeTab === 'Match spots'
      ? loadingSpots
      : activeTab === 'My requests'
        ? loadingMyRequests
        : isSupabaseConfigured && loadingRecruitments;

  const loadRecruitments = useCallback(
    async (forceFresh = false): Promise<RecruitmentItem[] | null> => {
      if (!isSupabaseConfigured) return null;
      if (forceFresh) invalidateCache(RECRUITMENTS_CACHE_KEY);
      try {
        const rows = await queryWithCache<RawRecruitment[]>(RECRUITMENTS_CACHE_KEY, async () => {
          const { data, error: queryError } = await supabase
            .from('team_recruitments')
            .select(
              'id, team_id, sport_id, title, positions, min_skill, area, description, team:teams(name, home_ground, home_lat, home_lng, home_area)',
            )
            .eq('status', 'open')
            .order('created_at', { ascending: false })
            .limit(50);
          if (queryError) throw new Error(friendlyError(queryError));
          return (data as RawRecruitment[]) ?? [];
        });
        return rows.map((row) => {
          const teamObj = Array.isArray(row.team) ? row.team[0] : row.team;
          return {
            id: row.id,
            team_id: row.team_id,
            teamName: teamObj?.name ?? 'Team',
            sport: sportName(sports, row.sport_id),
            title: row.title,
            positions: row.positions ?? [],
            min_skill: row.min_skill ?? 'any',
            area: row.area ?? teamObj?.home_area ?? null,
            homeGround: teamObj?.home_ground ?? null,
            homeLat: teamObj?.home_lat != null ? Number(teamObj.home_lat) : null,
            homeLng: teamObj?.home_lng != null ? Number(teamObj.home_lng) : null,
            description: row.description ?? null,
          };
        });
      } catch (err) {
        setRecruitError(friendlyError(err));
        return null;
      }
    },
    [sports],
  );

  const loadAdminTeams = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      setAdminTeamIds(new Set());
      return;
    }
    const { data } = await supabase.rpc('list_my_teams');
    const rows = (data ?? []) as { team_id: string; role: string }[];
    setAdminTeamIds(new Set(rows.filter((t) => hasTeamAdminRole(t.role)).map((t) => t.team_id)));
  }, []);

  const loadMyRequests = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData.session?.user?.id;
    if (!uid) {
      setMyRequests([]);
      setMyRequestsError(null);
      setLoadingMyRequests(false);
      return;
    }
    setLoadingMyRequests(true);
    setMyRequestsError(null);
    try {
      const rpcRes = await supabase.rpc('list_my_spot_requests');
      if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        setMyRequests(rpcRes.data as MySpotRequestItem[]);
        return;
      }
      // Graceful fallback when migration 20261223000004 is not yet deployed on live DB
      const { data: fallbackRows, error: fbErr } = await supabase
        .from('spot_requests')
        .select('id, spot_post_id, position, message, status, created_at, spot_post:spot_posts(id, match_id, team_id, sport_id, starts_at, ground_name, positions, spots, status, team:teams(name))')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(50);
      if (fbErr) throw fbErr;
      const mapped: MySpotRequestItem[] = ((fallbackRows ?? []) as unknown as {
        id: string;
        spot_post_id: string;
        position: string | null;
        message: string | null;
        status: string;
        created_at: string;
        spot_post: {
          id: string;
          match_id: string;
          team_id: string;
          sport_id: number;
          starts_at: string;
          ground_name: string;
          positions: string[] | null;
          spots: number;
          status: string;
          team: { name?: string } | { name?: string }[] | null;
        } | null;
      }[])
        .filter((r) => r.spot_post)
        .map((r) => {
          const sp = r.spot_post!;
          const team = Array.isArray(sp.team) ? sp.team[0] : sp.team;
          return {
            request_id: r.id,
            spot_post_id: sp.id,
            match_id: sp.match_id,
            team_id: sp.team_id,
            team_name: team?.name ?? 'Team',
            sport_id: sp.sport_id,
            starts_at: sp.starts_at,
            ground_name: sp.ground_name,
            positions: sp.positions ?? [],
            spots: sp.spots,
            spot_status: sp.status,
            position: r.position,
            message: r.message,
            status: r.status,
            created_at: r.created_at,
          };
        });
      setMyRequests(mapped);
    } catch (err) {
      setMyRequestsError(friendlyError(err));
    } finally {
      setLoadingMyRequests(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRecruitments()
      .then((items) => {
        if (!active) return;
        if (items) setRecruitments(items);
        setRecruitError(null);
        setLoadingRecruitments(false);
      })
      .catch((err) => {
        if (active) {
          setRecruitError(friendlyError(err));
          setLoadingRecruitments(false);
        }
      });
    void loadAdminTeams();
    void loadMyRequests();
    return () => {
      active = false;
    };
  }, [loadRecruitments, loadAdminTeams, loadMyRequests]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [, items] = await Promise.all([refresh(), loadRecruitments(true), loadAdminTeams(), loadMyRequests()]);
      if (items) setRecruitments(items);
    } finally {
      setRefreshing(false);
    }
  }, [refresh, loadRecruitments, loadAdminTeams, loadMyRequests]);

  const handleApplyRecruitment = async (item: RecruitmentItem) => {
    if (applyingId) return;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      toast.info(tx('Please log in to apply to a team.', 'टोलीमा आवेदन दिन कृपया लग इन गर्नुहोस्।'), tx('Sign in required', 'साइन इन आवश्यक'));
      navigation.navigate('Login');
      return;
    }
    setApplyingId(item.id);
    const { error: applyErr } = await supabase.rpc('apply_to_recruitment', {
      p_recruitment_id: item.id,
      p_message: null,
    });
    setApplyingId(null);
    if (applyErr) {
      toast.error(friendlyError(applyErr), tx('Could not apply', 'आवेदन गर्न सकिएन'));
      return;
    }
    toast.success(`${tx('Application sent to', 'आवेदन पठाइयो')} ${item.teamName}!`, tx('Applied', 'पठाइयो'));
  };

  const handleWithdrawSpotRequest = async (requestId: string) => {
    if (withdrawingId) return;
    const ok = await showConfirm({
      title: tx('Withdraw request?', 'अनुरोध फिर्ता लिने?'),
      message: tx('Are you sure you want to withdraw this spot request?', 'के तपाईं पक्का यो स्थान अनुरोध फिर्ता लिन चाहनुहुन्छ?'),
      confirmText: tx('Withdraw', 'फिर्ता लिनुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setWithdrawingId(requestId);
    const { error: wErr } = await supabase.rpc('withdraw_spot_request', { p_request_id: requestId });
    setWithdrawingId(null);
    if (wErr) {
      toast.error(friendlyError(wErr), tx('Could not withdraw request', 'अनुरोध फिर्ता लिन सकिएन'));
      return;
    }
    invalidateRpc('search_spots');
    setMyRequests((prev) => prev.map((r) => (r.request_id === requestId ? { ...r, status: 'withdrawn' } : r)));
    void refresh();
    toast.success(tx('Spot request withdrawn.', 'स्थान अनुरोध फिर्ता लिइयो।'), tx('Withdrawn', 'फिर्ता लिइयो'));
  };

  const handleCloseSpot = async (item: StoredOpenSpot) => {
    if (closingId) return;
    const ok = await showConfirm({
      title: tx('Close open spot?', 'खुला स्थान बन्द गर्ने?'),
      message: tx('This will stop new requests and decline pending ones for this match.', 'यसले नयाँ अनुरोध रोक्छ र बाँकी अनुरोध अस्वीकार गर्छ।'),
      confirmText: tx('Close spot', 'बन्द गर्नुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setClosingId(item.id);
    const { error: closeErr } = await supabase.rpc('close_spot_post', { p_post_id: item.id });
    setClosingId(null);
    if (closeErr) {
      toast.error(friendlyError(closeErr), tx('Could not close spot', 'स्थान बन्द गर्न सकिएन'));
      return;
    }
    invalidateRpc('search_spots');
    void refresh();
    toast.success(tx('Open spot closed.', 'खुला स्थान बन्द गरियो।'));
  };

  const handleCloseRecruitment = async (item: RecruitmentItem) => {
    if (closingId) return;
    const ok = await showConfirm({
      title: tx('Close recruitment post?', 'भर्ना पोस्ट बन्द गर्ने?'),
      message: tx('Players will no longer see or apply to this recruitment post.', 'खेलाडीहरूले अब यो भर्ना पोस्ट देख्न वा आवेदन दिन सक्दैनन्।'),
      confirmText: tx('Close post', 'बन्द गर्नुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setClosingId(item.id);
    const { error: closeErr } = await supabase.rpc('close_team_recruitment', { p_recruitment_id: item.id });
    setClosingId(null);
    if (closeErr) {
      toast.error(friendlyError(closeErr), tx('Could not close recruitment', 'भर्ना बन्द गर्न सकिएन'));
      return;
    }
    invalidateCache(RECRUITMENTS_CACHE_KEY);
    setRecruitments((prev) => prev.filter((r) => r.id !== item.id));
    toast.success(tx('Recruitment closed.', 'भर्ना बन्द गरियो।'));
  };

  const filteredSpots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return spots.filter((s) => {
      if (sport !== 'All' && s.sport.toLowerCase() !== sport.toLowerCase()) return false;
      if (q) {
        const hay = `${s.teamName} ${s.venue} ${s.positions.join(' ')} ${s.level}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [spots, sport, search]);

  const filteredRecruitments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recruitments.filter((r) => {
      if (sport !== 'All' && r.sport.toLowerCase() !== sport.toLowerCase()) return false;
      if (q) {
        const hay = `${r.teamName} ${r.title} ${r.area ?? ''} ${r.homeGround ?? ''} ${r.positions.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recruitments, sport, search]);

  const filteredMyRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myRequests.filter((r) => {
      const sName = sportName(sports, r.sport_id);
      if (sport !== 'All' && sName.toLowerCase() !== sport.toLowerCase()) return false;
      if (q) {
        const hay = `${r.team_name} ${r.ground_name} ${r.position ?? ''} ${r.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [myRequests, sports, sport, search]);

  const initials = (name: string) =>
    name
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

  const renderSpotCard = (item: StoredOpenSpot) => {
    const isAdmin = Boolean(item.teamId && adminTeamIds.has(item.teamId));
    return (
      <View style={[styles.card, columns > 1 && styles.cardGrid]}>
        <TouchableOpacity
          style={styles.cardHeader}
          disabled={!item.teamId}
          onPress={() => {
            if (item.teamId) navigation.navigate('TeamProfileDetail', { id: item.teamId });
          }}
          accessibilityRole="button"
          accessibilityLabel={`${item.teamName} ${tx('team profile', 'टोली प्रोफाइल')}`}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(item.teamName)}</Text>
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.teamName}>{item.teamName}</Text>
            <Text style={styles.teamSub}>
              {item.sport} · {item.level}
            </Text>
          </View>
          <View style={styles.spotsBadge}>
            <Text style={styles.spotsBadgeText}>
              {item.spots} {item.spots > 1 ? tx('spots', 'ठाउँहरू') : tx('spot', 'ठाउँ')}
            </Text>
          </View>
        </TouchableOpacity>

        <Text style={styles.needText}>
          {tx(`Needs ${item.spots} ${item.spots > 1 ? 'players' : 'player'}`, `${item.spots} खेलाडी चाहिन्छ`)} ·{' '}
          {item.positions.length ? item.positions.join(', ') : tx('Any position', 'कुनै पनि स्थान')}
        </Text>
        <Text style={styles.matchTime}>
          {item.date} · {item.venue}
        </Text>
        {item.notes ? <Text style={styles.notesText}>{item.notes}</Text> : null}

        <GroundLocationActions
          groundName={item.venue}
          lat={item.lat}
          lng={item.lng}
          userLocation={userLocation}
          compact
          hideTitle
        />

        {isAdmin && item.teamId ? (
          <View style={styles.actionRow}>
            <Button
              style={styles.flexBtn}
              variant="outline"
              label={tx('Manage requests', 'अनुरोध हेर्नुहोस्')}
              onPress={() => navigation.navigate('JoinRequests', { teamId: item.teamId! })}
            />
            <Button
              style={styles.flexBtn}
              variant="danger"
              label={tx('Close', 'बन्द गर्नुहोस्')}
              loading={closingId === item.id}
              disabled={closingId !== null}
              onPress={() => void handleCloseSpot(item)}
            />
          </View>
        ) : item.myRequestStatus === 'pending' && item.myRequestId ? (
          <View style={styles.actionRow}>
            <Button
              style={styles.flexBtn}
              variant="outline"
              label={tx('View request', 'अनुरोध हेर्नुहोस्')}
              onPress={() => navigation.navigate('AskToPlay', { spotId: item.id })}
            />
            <Button
              style={styles.flexBtn}
              variant="danger"
              label={tx('Withdraw', 'फिर्ता लिनुहोस्')}
              loading={withdrawingId === item.myRequestId}
              disabled={withdrawingId !== null}
              onPress={() => void handleWithdrawSpotRequest(item.myRequestId!)}
            />
          </View>
        ) : (
          <Button
            block
            label={
              item.myRequestStatus === 'pending'
                ? tx('Request pending', 'अनुरोध बाँकी छ')
                : item.myRequestStatus === 'accepted'
                  ? tx('Accepted — view', 'स्वीकृत — हेर्नुहोस्')
                  : tx('Ask to play', 'खेल्न सोध्नुहोस्')
            }
            onPress={() => navigation.navigate('AskToPlay', { spotId: item.id })}
            accessibilityLabel={`${tx('Ask to play for', 'खेल्न सोध्नुहोस्')} ${item.teamName}`}
            style={styles.applyBtn}
          />
        )}
      </View>
    );
  };

  const renderRecruitmentCard = (item: RecruitmentItem) => {
    const isAdmin = adminTeamIds.has(item.team_id);
    return (
      <View style={[styles.card, columns > 1 && styles.cardGrid]}>
        <TouchableOpacity
          style={styles.cardHeader}
          onPress={() => navigation.navigate('TeamProfileDetail', { id: item.team_id })}
          accessibilityRole="button"
          accessibilityLabel={`${item.teamName} ${tx('team profile', 'टोली प्रोफाइल')}`}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(item.teamName)}</Text>
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.teamName}>{item.teamName}</Text>
            <Text style={styles.teamSub}>
              {item.sport} · {item.min_skill === 'any' ? tx('Any level', 'कुनै पनि स्तर') : item.min_skill}
              {item.area ? ` · ${item.area}` : ''}
            </Text>
          </View>
          <View style={styles.spotsBadge}>
            <Text style={styles.spotsBadgeText}>{tx('Recruiting', 'भर्ना')}</Text>
          </View>
        </TouchableOpacity>
        <Text style={styles.needText}>{item.title}</Text>
        {item.positions.length ? (
          <Text style={styles.matchTime}>
            {tx('Positions', 'स्थानहरू')}: {item.positions.join(', ')}
          </Text>
        ) : null}
        {item.description ? <Text style={styles.notesText}>{item.description}</Text> : null}

        {item.homeGround || (item.homeLat != null && item.homeLng != null) ? (
          <GroundLocationActions
            groundName={item.homeGround || `${item.teamName} ${tx('Ground', 'मैदान')}`}
            areaLabel={item.area}
            lat={item.homeLat}
            lng={item.homeLng}
            userLocation={userLocation}
            compact
          />
        ) : null}

        {isAdmin ? (
          <View style={styles.actionRow}>
            <Button
              style={styles.flexBtn}
              variant="outline"
              label={tx('Manage requests', 'अनुरोध हेर्नुहोस्')}
              onPress={() => navigation.navigate('JoinRequests', { teamId: item.team_id })}
            />
            <Button
              style={styles.flexBtn}
              variant="danger"
              label={tx('Close', 'बन्द गर्नुहोस्')}
              loading={closingId === item.id}
              disabled={closingId !== null}
              onPress={() => void handleCloseRecruitment(item)}
            />
          </View>
        ) : (
          <Button
            block
            label={tx('Apply to join team', 'टोलीमा जोडिन आवेदन दिनुहोस्')}
            onPress={() => void handleApplyRecruitment(item)}
            loading={applyingId === item.id}
            disabled={!!applyingId}
            accessibilityLabel={`${tx('Apply to join', 'टोलीमा आवेदन')}: ${item.teamName}`}
            style={styles.applyBtn}
          />
        )}
      </View>
    );
  };

  const renderMyRequestCard = (item: MySpotRequestItem) => {
    const tone =
      item.status === 'accepted'
        ? 'success'
        : item.status === 'declined'
          ? 'danger'
          : item.status === 'withdrawn'
            ? 'muted'
            : 'warn';
    const label =
      item.status === 'accepted'
        ? tx('Accepted', 'स्वीकृत')
        : item.status === 'declined'
          ? tx('Declined', 'अस्वीकृत')
          : item.status === 'withdrawn'
            ? tx('Withdrawn', 'फिर्ता')
            : tx('Pending', 'बाँकी');
    return (
      <View style={[styles.card, columns > 1 && styles.cardGrid]}>
        <View style={styles.cardHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(item.team_name)}</Text>
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.teamName}>{item.team_name}</Text>
            <Text style={styles.teamSub}>
              {sportName(sports, item.sport_id)} · {item.position || tx('Any position', 'कुनै पनि स्थान')}
            </Text>
          </View>
          <StatusPill tone={tone} label={label} />
        </View>
        <Text style={styles.matchTime}>
          {new Date(item.starts_at).toLocaleString()} · {item.ground_name}
        </Text>
        {item.message ? <Text style={styles.notesText}>“{item.message}”</Text> : null}
        {item.status === 'pending' ? (
          <View style={styles.actionRow}>
            <Button
              style={styles.flexBtn}
              variant="outline"
              label={tx('View spot', 'स्थान हेर्नुहोस्')}
              onPress={() => navigation.navigate('AskToPlay', { spotId: item.spot_post_id })}
            />
            <Button
              style={styles.flexBtn}
              variant="danger"
              label={tx('Withdraw', 'फिर्ता लिनुहोस्')}
              loading={withdrawingId === item.request_id}
              disabled={withdrawingId !== null}
              onPress={() => void handleWithdrawSpotRequest(item.request_id)}
            />
          </View>
        ) : item.status === 'accepted' ? (
          <Button
            block
            variant="soft"
            label={tx('Open match', 'खेल खोल्नुहोस्')}
            onPress={() => navigation.navigate('MyMatches')}
            style={{ marginTop: spacing.md }}
          />
        ) : null}
      </View>
    );
  };

  const listHeaderElement = useMemo(
    () => (
      <View style={styles.headerSection}>
        <Text style={styles.subTitle}>
          {tx(
            'Find teams recruiting squad members, apply for match spots, or manage your requests.',
            'टोली भर्ना, खुला खेल स्थान, र आफ्ना अनुरोधहरू एकै ठाउँबाट व्यवस्थापन गर्नुहोस्।',
          )}
        </Text>

        {!isOnline ? (
          <View style={styles.offlineBanner} accessibilityRole="alert">
            <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
            <Text style={styles.offlineText}>
              {tx(
                'You appear to be offline. Showing cached results.',
                'तपाईं अफलाइन देखिनुहुन्छ. भण्डारित नतिजा देखाउँदै.',
              )}
            </Text>
          </View>
        ) : null}

        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={tx('Filter by team, position, area, or ground...', 'टोली, स्थान, क्षेत्र वा मैदान अनुसार छान्नुहोस्...')}
            placeholderTextColor={colors.textPlaceholder}
            accessibilityLabel={tx('Filter results', 'नतिजा छान्नुहोस्')}
          />
          {search.length > 0 ? (
            <IconButton
              icon="close-circle"
              size="sm"
              variant="ghost"
              accessibilityLabel={tx('Clear search', 'खोजी खाली गर्नुहोस्')}
              onPress={() => setSearch('')}
            />
          ) : null}
        </View>

        <View style={styles.tabContainer} accessibilityRole="tablist">
          {(['Team recruitment', 'Match spots', 'My requests'] as const).map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tabButton, activeTab === tab && styles.activeTabButton]}
              onPress={() => setActiveTab(tab)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === tab }}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]} numberOfLines={1}>
                {tab === 'Team recruitment'
                  ? tx('Recruitment', 'भर्ना')
                  : tab === 'Match spots'
                    ? tx('Match spots', 'खेल स्थान')
                    : tx(`My requests${myRequests.length ? ` (${myRequests.length})` : ''}`, `मेरा अनुरोध${myRequests.length ? ` (${myRequests.length})` : ''}`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Select
          label={tx('Sport', 'खेल')}
          placeholder={tx('All', 'सबै')}
          searchable
          style={styles.selectSport}
          value={sport}
          options={['All', ...sports.map((item) => item.name)].map((name) => ({ value: name, label: name }))}
          onChange={setSport}
        />
      </View>
    ),
    [styles, tx, isOnline, colors.warning, colors.textMuted, colors.textPlaceholder, search, activeTab, myRequests.length, sport, sports],
  );

  const listEmptyElement = (() => {
    if (isLoading) {
      return (
        <View style={styles.skeletonWrap} accessibilityRole="progressbar" accessibilityLabel={tx('Loading open spots...', 'खुला ठाउँहरू लोड हुँदै...')}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} variant="card" height={150} />
          ))}
        </View>
      );
    }

    if (error && activeTab === 'Match spots') {
      return (
        <ErrorState
          title={tx('Could not load open spots', 'खुला ठाउँ लोड गर्न सकिएन')}
          message={error}
          retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
          onRetry={() => void refresh()}
        />
      );
    }

    if (recruitError && activeTab === 'Team recruitment') {
      return (
        <ErrorState
          title={tx('Could not load recruitments', 'भर्ना लोड गर्न सकिएन')}
          message={recruitError}
          retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
          onRetry={() =>
            void loadRecruitments(true).then((items) => {
              if (items) {
                setRecruitments(items);
                setRecruitError(null);
              }
              setLoadingRecruitments(false);
            })
          }
        />
      );
    }

    if (myRequestsError && activeTab === 'My requests') {
      return (
        <ErrorState
          title={tx('Could not load your requests', 'तपाईंका अनुरोध लोड गर्न सकिएन')}
          message={myRequestsError}
          retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
          onRetry={() => void loadMyRequests()}
        />
      );
    }

    return (
      <EmptyState
        emoji={activeTab === 'My requests' ? '📋' : '🧑‍🤝‍🧑'}
        title={
          activeTab === 'My requests'
            ? tx('You have not requested any spots yet.', 'तपाईंले अहिलेसम्म कुनै स्थान अनुरोध गर्नुभएको छैन।')
            : tx('No open spots match these filters.', 'यी फिल्टरसँग मिल्ने कुनै खुला ठाउँ भेटिएन।')
        }
      />
    );
  })();

  const rows: RowItem[] =
    activeTab === 'Team recruitment'
      ? filteredRecruitments
      : activeTab === 'Match spots'
        ? filteredSpots
        : filteredMyRequests;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <View style={styles.headerLeft}>
          <IconButton
            icon="chevron-back"
            variant="ghost"
            accessibilityLabel={tx('Go back', 'पछाडि')}
            onPress={() => navigation.goBack()}
          />
          <Text style={styles.headerTitle}>{tx('Players needed', 'खेलाडी चाहिन्छ')}</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('View grounds on map', 'नक्सामा मैदानहरू हेर्नुहोस्')}
            style={styles.mapBtn}
            onPress={() => navigation.navigate('MapView', { mode: 'grounds' })}
          >
            <Ionicons name="navigate-outline" size={14} color={colors.accent} />
            <Text style={styles.mapBtnText}>{tx('Map', 'नक्सा')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Post open spots', 'खुला ठाउँ पोस्ट गर्नुहोस्')}
            style={styles.postBtn}
            onPress={() => navigation.navigate('PostOpenSpots')}
          >
            <Ionicons name="add" size={16} color={colors.onPrimary} />
            <Text style={styles.postBtnText}>{tx('Post spot', 'ठाउँ पोस्ट')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <VirtualizedList<RowItem>
        data={rows}
        loading={false}
        keyOf={(item) => ('request_id' in item ? item.request_id : item.id)}
        numColumns={columns}
        columnWrapperStyle={styles.columnRow}
        contentContainerStyle={[styles.content, screenColumn]}
        keyboardShouldPersistTaps="handled"
        renderItem={(item) =>
          activeTab === 'Team recruitment'
            ? renderRecruitmentCard(item as RecruitmentItem)
            : activeTab === 'Match spots'
              ? renderSpotCard(item as StoredOpenSpot)
              : renderMyRequestCard(item as MySpotRequestItem)
        }
        refreshing={refreshing}
        onRefresh={() => void onRefresh()}
        ListHeaderComponent={listHeaderElement}
        ListEmptyComponent={listEmptyElement}
      />
    </SafeAreaView>
  );
}
