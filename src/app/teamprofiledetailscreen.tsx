import { friendlyError } from '@/lib/errors';
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  Linking,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { sportName, useSports } from '@/lib/sports';
import { canManageTeam, hasTeamAdminRole, teamRoleLabel } from '@/lib/team-roles';
import { buildTeamShareMessage } from '@/lib/share-links';
import { isValidCoordinates, useLiveUserLocation } from '@/lib/ground-location';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { cancelJoinRequestRpc } from '@/lib/rpc';
import { commonStyles } from '@/theme/styles';
import { control, radii, spacing } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { ProfileSkeleton } from '@/components/shimmer';
import { Button, CachedImage, Card, IconButton, ListRow, Screen, ScreenHeader, StatusPill, showConfirm, showToast } from '@/components/ui';
import { DivisionPill } from '@/components/teams/TeamSharedUI';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { cleanTeamAbout, parseTeamGender } from '@/lib/team-category';
import { useLanguage } from '@/lib/i18n';
import { skillLabel } from '@/lib/skill-label';

type TeamPost = {
  id: string;
  kind: string;
  body: string | null;
  image_path: string | null;
  like_count: number;
  created_at: string;
  author_name: string;
  liked: boolean;
};

type TeamProfile = {
  id: string;
  name: string;
  sport_id: number;
  skill: string;
  logo_path: string | null;
  cover_path?: string | null;
  home_area: string | null;
  home_ground?: string | null;
  home_lat?: number | null;
  home_lng?: number | null;
  about: string | null;
  team_size: number;
  members: number;
  is_full: boolean;
  entity_type?: 'team' | 'club';
  is_official?: boolean;
  founded_year?: number | null;
  website?: string | null;
  admin_name?: string | null;
  looking_for?: string[] | null;
  posts?: TeamPost[] | null;
  my_role: string | null;
  my_join_request: string | null;
  stats?: {
    played?: number;
    won?: number;
    rating_avg?: number | null;
    r_count?: number;
    reliability_pct?: number | null;
  } | null;
};

type SquadMember = {
  user_id: string | null;
  display_name: string;
  avatar_path: string | null;
  role: string;
  position: string | null;
  matches_played: number | null;
  rating_avg: number | null;
};

export default function TeamProfileDetailScreen() {
  const colors = useThemeColors();
  const { language, tx } = useLanguage();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        teamCard: { alignItems: 'center' },
        coverWrap: { marginHorizontal: -12, marginTop: -12, marginBottom: 12, borderRadius: radii.md, overflow: 'hidden' },
        coverImage: { width: '100%', height: 140 },
        badge: {
          width: 54,
          height: 54,
          borderRadius: 27,
          backgroundColor: colors.surfaceAlt,
          justifyContent: 'center',
          alignItems: 'center',
          marginBottom: 8,
        },
        badgeImage: { width: 54, height: 54, borderRadius: 27, marginBottom: 8 },
        badgeText: { color: colors.accent, fontWeight: 'bold', fontSize: 20 },
        teamName: commonStyles.headerTitle,
        subText: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginBottom: 12 },
        ratingBadge: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: colors.surfaceAlt,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: radii.lg,
          marginBottom: 14,
        },
        ratingText: { color: colors.text, fontSize: 13, fontWeight: 'bold' },
        statsRow: {
          flexDirection: 'row',
          width: '100%',
          borderTopWidth: 1,
          borderTopColor: colors.surfaceAlt,
          paddingTop: 12,
        },
        statBox: { flex: 1, alignItems: 'center' },
        statNum: { color: colors.accent, fontWeight: 'bold', fontSize: 18 },
        statLabel: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
        aboutTitle: { color: colors.text, fontWeight: 'bold', marginBottom: 6 },
        chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
        chip: { backgroundColor: colors.surfaceAlt, borderRadius: radii.md, paddingHorizontal: 10, paddingVertical: 5 },
        chipText: { color: colors.accent, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
        squadMeta: { color: colors.textMuted, fontSize: 11, marginBottom: 10 },
        memberRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 7,
          borderTopWidth: 1,
          borderTopColor: colors.surfaceAlt,
        },
        memberInner: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
        pressedRow: { opacity: 0.85 },
        starBtn: {
          padding: spacing.xs,
          minWidth: control.touchTargetMin,
          minHeight: control.touchTargetMin,
          alignItems: 'center',
          justifyContent: 'center',
        },
        memberAvatar: {
          width: 30,
          height: 30,
          borderRadius: 15,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        },
        memberAvatarText: { color: colors.accent, fontSize: 10, fontWeight: 'bold' },
        memberCopy: { flex: 1, marginLeft: 9 },
        memberName: { color: colors.text, fontSize: 12, fontWeight: '600' },
        memberMeta: { color: colors.textMuted, fontSize: 10, marginTop: 2, textTransform: 'capitalize' },
        memberStat: { color: colors.accent, fontSize: 11, fontWeight: '600' },
        memberChatBtn: { marginLeft: 6 },
        squadEmpty: { color: colors.textMuted, fontSize: 11, paddingTop: 4 },
        postHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        postTime: { color: colors.textMuted, fontSize: 10 },
        postAuthor: { color: colors.accent, fontSize: 11, fontWeight: '600', marginTop: 2 },
        postBody: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 6, textAlign: 'left' },
        gapRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
        cardGap: { marginBottom: 12 },
        unavailable: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xl },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const params = useLocalSearchParams<{ id?: string; teamId?: string }>();
  const id = params.id ?? params.teamId;
  const { location: userLocation } = useLiveUserLocation(true);
  const [team, setTeam] = useState<TeamProfile | null>(null);
  const [squad, setSquad] = useState<SquadMember[]>([]);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [cancellingRequest, setCancellingRequest] = useState(false);
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null);
  const [openingChat, setOpeningChat] = useState(false);
  const [currentUserId, setCurrentUserId] = useState('');
  const [chatFor, setChatFor] = useState<string | null>(null);
  const [followStats, setFollowStats] = useState<{ followers_count: number; is_following: boolean }>({
    followers_count: 0,
    is_following: false,
  });
  const [followWorking, setFollowWorking] = useState(false);
  const [voteSummary, setVoteSummary] = useState<{ avg_score: number | null; vote_count: number; my_score: number | null }>({
    avg_score: null,
    vote_count: 0,
    my_score: null,
  });
  const [voting, setVoting] = useState(false);

  const fetchProfile = useCallback(
    async (isActive: () => boolean, forceFresh = false) => {
      if (!isSupabaseConfigured || !id) {
        if (isActive()) {
          setTeam(null);
          setSquad([]);
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      try {
        const [profileResult, squadResult, { data: auth }, coordsRes, followRes, voteRes] = await Promise.all([
          cachedRpc<TeamProfile>('get_team_profile', { p_team_id: id }, undefined, undefined, forceFresh),
          cachedRpc('get_team_squad', { p_team_id: id }, undefined, undefined, forceFresh),
          supabase.auth.getUser(),
          supabase.from('teams').select('home_lat, home_lng').eq('id', id).maybeSingle(),
          supabase.rpc('get_team_follow_stats', { p_team_id: id }),
          supabase.rpc('get_favorite_vote_summary', { p_target_type: 'team', p_target_id: id }),
        ]);
        if (profileResult.error) throw profileResult.error;
        if (squadResult.error) throw squadResult.error;
        const profile = profileResult.data as TeamProfile;
        const signedLogo = profile.logo_path
          ? await getImageUrl('team-logos', profile.logo_path).catch(() => null)
          : null;
        const signedCover = profile.cover_path
          ? await getImageUrl('team-covers', profile.cover_path).catch(() => null)
          : null;
        const pendingReqRes =
          profile.my_join_request === 'pending' && auth.user?.id
            ? await supabase
                .from('team_join_requests')
                .select('id')
                .eq('team_id', id)
                .eq('user_id', auth.user.id)
                .eq('status', 'pending')
                .maybeSingle()
            : { data: null, error: null };
        if (isActive()) {
          setTeam({
            ...profile,
            home_lat: coordsRes.data?.home_lat != null ? Number(coordsRes.data.home_lat) : null,
            home_lng: coordsRes.data?.home_lng != null ? Number(coordsRes.data.home_lng) : null,
          });
          setPendingRequestId(
            profile.my_join_request === 'pending' && pendingReqRes.data?.id ? String(pendingReqRes.data.id) : null,
          );
          setSquad((squadResult.data ?? []) as SquadMember[]);
          setLogoUrl(signedLogo);
          setCoverUrl(signedCover);
          setCurrentUserId(auth.user?.id ?? '');
          if (!followRes.error && followRes.data) {
            setFollowStats(followRes.data as { followers_count: number; is_following: boolean });
          }
          if (!voteRes.error && voteRes.data) {
            setVoteSummary(voteRes.data as { avg_score: number | null; vote_count: number; my_score: number | null });
          }
        }
      } catch (error) {
        if (isActive()) {
          setTeam(null);
          setSquad([]);
          showToast.error(friendlyError(error), tx('Could not load team', 'टोली लोड गर्न सकिएन'));
        }
      } finally {
        if (isActive()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [id, tx],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void fetchProfile(() => active);
      return () => {
        active = false;
      };
    }, [fetchProfile]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchProfile(() => true, true);
  }, [fetchProfile]);

  const toggleFollowTeam = async () => {
    if (!team || followWorking) return;
    setFollowWorking(true);
    const nextFollowing = !followStats.is_following;
    const { error } = await supabase.rpc(nextFollowing ? 'follow_team' : 'unfollow_team', {
      p_team_id: team.id,
    });
    setFollowWorking(false);
    if (error) {
      showToast.error(friendlyError(error), tx('Could not update follow', 'पछ्याउने अद्यावधिक गर्न सकिएन'));
      return;
    }
    setFollowStats((prev) => ({
      is_following: nextFollowing,
      followers_count: Math.max(0, prev.followers_count + (nextFollowing ? 1 : -1)),
    }));
  };

  const voteTeamFavorite = async (score: number) => {
    if (!team || voting) return;
    setVoting(true);
    const isSame = voteSummary.my_score === score;
    const { data, error } = isSame
      ? await supabase.rpc('remove_favorite_vote', { p_target_type: 'team', p_target_id: team.id })
      : await supabase.rpc('vote_favorite', { p_target_type: 'team', p_target_id: team.id, p_score: score });
    setVoting(false);
    if (error) {
      showToast.error(friendlyError(error), tx('Could not save vote', 'मत सुरक्षित गर्न सकिएन'));
      return;
    }
    if (data) {
      setVoteSummary(data as { avg_score: number | null; vote_count: number; my_score: number | null });
    }
  };

  const requestJoin = async () => {
    if (!team || requesting || cancellingRequest) return;
    setRequesting(true);
    const { data, error } = await supabase.rpc('request_to_join_team', { p_team_id: team.id, p_message: null });
    setRequesting(false);
    if (error) {
      showToast.error(friendlyError(error), tx('Could not send request', 'अनुरोध पठाउन सकिएन'));
      return;
    }
    invalidateRpc('get_team_profile');
    invalidateRpc('get_team_squad');
    setPendingRequestId(typeof data === 'string' ? data : null);
    setTeam({ ...team, my_join_request: 'pending' });
    showToast.success(
      tx(`Your request to join ${team.name} is pending.`, `${team.name} मा जोडिने तपाईंको अनुरोध बाँकी छ।`),
      tx('Request sent', 'अनुरोध पठाइयो'),
    );
  };

  const cancelJoinRequest = async () => {
    if (!team || team.my_join_request !== 'pending' || cancellingRequest || requesting) return;
    const confirmed = await showConfirm({
      title: tx('Cancel join request?', 'जोडिने अनुरोध रद्द गर्ने?'),
      message: tx(
        `Withdraw your pending request to join ${team.name}?`,
        `${team.name} मा जोडिने तपाईंको बाँकी अनुरोध फिर्ता लिने?`,
      ),
      confirmText: tx('Cancel request', 'अनुरोध रद्द'),
      cancelText: tx('Keep pending', 'बाँकी राख्नुहोस्'),
      destructive: true,
    });
    if (!confirmed) return;

    setCancellingRequest(true);
    try {
      let requestId = pendingRequestId;
      if (!requestId) {
        const uid = currentUserId || (await supabase.auth.getUser()).data.user?.id || '';
        if (uid) {
          const { data: pendingRow } = await supabase
            .from('team_join_requests')
            .select('id')
            .eq('team_id', team.id)
            .eq('user_id', uid)
            .eq('status', 'pending')
            .maybeSingle();
          if (pendingRow?.id) requestId = String(pendingRow.id);
        }
      }
      if (!requestId) {
        invalidateRpc('get_team_profile');
        void fetchProfile(() => true, true);
        showToast.error(
          tx('No pending join request was found.', 'कुनै बाँकी जोडिने अनुरोध भेटिएन।'),
          tx('Could not cancel request', 'अनुरोध रद्द गर्न सकिएन'),
        );
        return;
      }

      const { error } = await cancelJoinRequestRpc(requestId);
      if (error) {
        showToast.error(friendlyError(error), tx('Could not cancel request', 'अनुरोध रद्द गर्न सकिएन'));
        return;
      }
      invalidateRpc('get_team_profile');
      invalidateRpc('get_team_squad');
      setPendingRequestId(null);
      setTeam((prev) => (prev ? { ...prev, my_join_request: null } : prev));
      showToast.success(
        tx(`Your request to join ${team.name} was cancelled.`, `${team.name} मा जोडिने तपाईंको अनुरोध रद्द गरियो।`),
        tx('Request cancelled', 'अनुरोध रद्द भयो'),
      );
    } finally {
      setCancellingRequest(false);
    }
  };

  const openTeamChat = async () => {
    if (!team || openingChat) return;
    if (!isSupabaseConfigured) {
      showToast.info(tx('Messaging is temporarily unavailable. Please try again later.', 'सन्देश प्रवाह अहिले उपलब्ध छैन। पछि फेरि प्रयास गर्नुहोस्।'), tx('Chat unavailable', 'च्याट उपलब्ध छैन'));
      return;
    }
    setOpeningChat(true);
    try {
      if (!team.my_role) {
        const captain = squad.find((member) => (member.role === 'admin' || member.role === 'captain') && member.user_id);
        if (!captain?.user_id) throw new Error(tx('The team admin is not available for chat.', 'कुराकानीका लागि टोली प्रशासक उपलब्ध छैन।'));
        const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id: captain.user_id });
        if (error) throw error;
        if (!data) throw new Error(tx('Please try again.', 'फेरि प्रयास गर्नुहोस्।'));
        navigation.navigate('MatchChat', { conversationId: data, title: `${team.name} · ${captain.display_name}` });
        return;
      }
      const { data, error } = await supabase
        .from('conversations')
        .select('id')
        .eq('kind', 'team')
        .eq('team_id', team.id)
        .maybeSingle();
      if (error) throw error;
      if (!data?.id) throw new Error(tx('The team chat is not available yet.', 'टोलीको च्याट अझै उपलब्ध छैन।'));
      navigation.navigate('MatchChat', { conversationId: data.id, title: team.name });
    } catch (error) {
      showToast.error(friendlyError(error), tx('Could not open team chat', 'टोली च्याट खोल्न सकिएन'));
    } finally {
      setOpeningChat(false);
    }
  };

  const openMemberChat = async (member: SquadMember) => {
    if (!member.user_id || member.user_id === currentUserId || chatFor) return;
    if (!isSupabaseConfigured) {
      showToast.info(tx('Messaging is temporarily unavailable. Please try again later.', 'सन्देश प्रवाह अहिले उपलब्ध छैन। पछि फेरि प्रयास गर्नुहोस्।'), tx('Chat unavailable', 'च्याट उपलब्ध छैन'));
      return;
    }
    setChatFor(member.user_id);
    try {
      const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id: member.user_id });
      if (error) throw error;
      if (!data) throw new Error(tx('Please try again.', 'फेरि प्रयास गर्नुहोस्।'));
      navigation.navigate('MatchChat', { conversationId: data, title: member.display_name });
    } catch (error) {
      showToast.error(friendlyError(error), tx(`Could not chat with ${member.display_name}`, `${member.display_name} सँग कुरा गर्न सकिएन`));
    } finally {
      setChatFor(null);
    }
  };

  const latestPost = team?.posts?.[0] ?? null;

  const shareTeam = async () => {
    if (!team) return;
    try {
      await Share.share({
        message: buildTeamShareMessage({
          teamId: team.id,
          teamName: team.name,
          sportName: sportName(sports, team.sport_id),
          area: team.home_area,
          isOfficialClub: team.entity_type === 'club' || team.is_official,
          foundedYear: team.founded_year,
        }),
      });
    } catch {
      // Share sheet cancelled
    }
  };

  const openWebsite = async (url: string) => {
    const clean = url.trim();
    const normalized = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    try {
      await Linking.openURL(normalized);
    } catch {
      showToast.error(clean, tx('Could not open link', 'लिंक खोल्न सकिएन'));
    }
  };

  return (
    <Screen
      header={
        <ScreenHeader
          title={team?.entity_type === 'club' ? tx('Sports Club', 'खेल क्लब') : tx('Team details', 'टोली विवरण')}
          left={
            <IconButton
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
          }
          right={
            <IconButton
              variant="ghost"
              icon="share-social-outline"
              accessibilityLabel={tx('Share team', 'टोली साझा गर्नुहोस्')}
              disabled={!team}
              onPress={() => void shareTeam()}
            />
          }
        />
      }
      scrollViewProps={{
        refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />,
      }}
    >
      {loading ? (
        <ProfileSkeleton />
      ) : !team ? (
        <View style={styles.unavailable}>
          <Text style={styles.subText}>{tx('This team is unavailable. Open it from the team directory.', 'यो टोली उपलब्ध छैन। टोली निर्देशिकाबाट खोल्नुहोस्।')}</Text>
          <Button
            label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
            variant="outline"
            size="sm"
            onPress={onRefresh}
          />
        </View>
      ) : (
        <>
          <Card style={styles.cardGap}>
            {coverUrl ? (
              <View style={styles.coverWrap}>
                <CachedImage source={coverUrl} style={styles.coverImage} accessibilityLabel={tx(`Cover image of ${team.name}`, `${team.name} को कभर तस्बिर`)} />
              </View>
            ) : null}
            <View style={styles.teamCard}>
              {logoUrl ? (
                <CachedImage source={logoUrl} style={styles.badgeImage} />
              ) : (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {team.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0]?.toUpperCase())
                      .join('')}
                  </Text>
                </View>
              )}
              <Text style={styles.teamName}>{team.name}</Text>
              {team.entity_type === 'club' || team.is_official ? (
                <StatusPill
                  tone="info"
                  icon="shield-checkmark"
                  style={{ marginBottom: 8 }}
                  label={`${tx('Official Sports Club', 'आधिकारिक खेल क्लब')}${team.founded_year ? ` · ${tx('Est.', 'स्थापना')} ${team.founded_year}` : ''}`}
                />
              ) : null}
              <DivisionPill category={parseTeamGender(team.about)} />
              <Text style={styles.subText}>
                {sportName(sports, team.sport_id)} · {skillLabel(team.skill, language)}
                {team.home_area ? ` · ${team.home_area}` : ''}
              </Text>
              <View style={styles.ratingBadge}>
                <Ionicons name="star" size={16} color={colors.warningAccent} />
                <Text style={styles.ratingText}>
                  {team.stats?.rating_avg == null
                    ? tx('New team', 'नयाँ टोली')
                    : tx(
                        `${Number(team.stats.rating_avg).toFixed(1)} (${team.stats.r_count ?? 0} ratings)`,
                        `${Number(team.stats.rating_avg).toFixed(1)} (${team.stats.r_count ?? 0} मूल्याङ्कन)`,
                      )}
                </Text>
              </View>
              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{team.stats?.played ?? 0}</Text>
                  <Text style={styles.statLabel}>{tx('Played', 'खेलेका')}</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{team.stats?.won ?? 0}</Text>
                  <Text style={styles.statLabel}>{tx('Won', 'जितेका')}</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{followStats.followers_count}</Text>
                  <Text style={styles.statLabel}>{tx('Followers', 'अनुयायी')}</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>
                    {team.stats?.reliability_pct == null ? '—' : `${Math.round(Number(team.stats.reliability_pct))}%`}
                  </Text>
                  <Text style={styles.statLabel}>{tx('Reliable', 'विश्वसनीय')}</Text>
                </View>
              </View>
              <View style={[styles.gapRow, { width: '100%', marginTop: 12, marginBottom: 0 }]}>
                <Button
                  block
                  variant={followStats.is_following ? 'outline' : 'primary'}
                  icon={followStats.is_following ? 'checkmark-outline' : 'heart-outline'}
                  label={followStats.is_following ? tx('Following', 'पछ्याइरहनुभएको') : tx('Follow Team', 'टोली पछ्याउनुहोस्')}
                  loading={followWorking}
                  onPress={() => void toggleFollowTeam()}
                />
              </View>
            </View>
          </Card>

          <Card style={styles.cardGap}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={[styles.aboutTitle, { marginBottom: 0 }]}>
                {tx('Rank your favorite team', 'आफ्नो मनपर्ने टोलीलाई श्रेणी दिनुहोस्')}
              </Text>
              <Text style={[styles.subText, { marginBottom: 0 }]}>
                {voteSummary.avg_score != null
                  ? `${Number(voteSummary.avg_score).toFixed(1)}/5 (${voteSummary.vote_count})`
                  : tx('No votes yet', 'अहिलेसम्म मत छैन')}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = (voteSummary.my_score ?? 0) >= star;
                return (
                  <Pressable
                    key={star}
                    accessibilityRole="button"
                    accessibilityLabel={tx(`Vote ${star} stars`, `${star} तारा मत दिनुहोस्`)}
                    accessibilityState={{ selected: filled, busy: voting }}
                    disabled={voting}
                    onPress={() => void voteTeamFavorite(star)}
                    hitSlop={4}
                    style={({ pressed }) => [
                      styles.starBtn,
                      pressed && styles.pressedRow,
                    ]}
                  >
                    <Ionicons
                      name={filled ? 'star' : 'star-outline'}
                      size={28}
                      color={filled ? colors.warningAccent : colors.textMuted}
                    />
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {cleanTeamAbout(team.about) || team.website || team.home_ground || isValidCoordinates(team.home_lat, team.home_lng) ? (
            <Card style={styles.cardGap}>
              <Text style={styles.aboutTitle}>{team.entity_type === 'club' ? tx('Club & Home Ground Info', 'क्लब र घर मैदान जानकारी') : tx('About & Home Ground', 'परिचय र घर मैदान')}</Text>
              {cleanTeamAbout(team.about) ? (
                <Text style={[styles.subText, { textAlign: 'left', marginBottom: 4 }]}>{cleanTeamAbout(team.about)}</Text>
              ) : null}
              {team.website ? (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={tx(`Open website ${team.website}`, `वेबसाइट खोल्नुहोस् ${team.website}`)}
                  onPress={() => void openWebsite(team.website as string)}
                  hitSlop={4}
                  style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
                >
                  <Text style={[styles.subText, { textAlign: 'left', marginBottom: 4, color: colors.accent }]}>{team.website}</Text>
                </Pressable>
              ) : null}
              {team.home_ground || isValidCoordinates(team.home_lat, team.home_lng) ? (
                <GroundLocationActions
                  groundName={team.home_ground || tx(`${team.name} Home Ground`, `${team.name} घर मैदान`)}
                  areaLabel={team.home_area}
                  lat={team.home_lat}
                  lng={team.home_lng}
                  userLocation={userLocation}
                />
              ) : null}
            </Card>
          ) : null}

          {canManageTeam(team.my_role) ? (
            <View style={styles.gapRow}>
              <Button
                block
                variant="outline"
                label={tx('Manage Team', 'टोली व्यवस्थापन')}
                onPress={() => navigation.navigate('ManageTeamDetails', { id: team.id })}
              />
              <Button
                block
                variant="outline"
                label={tx('Invite Squad', 'खेलाडी निमन्त्रणा')}
                onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}
              />
            </View>
          ) : hasTeamAdminRole(team.my_role) ? (
            <View style={styles.gapRow}>
              <Button
                block
                variant="outline"
                label={tx('Invite Squad', 'खेलाडी निमन्त्रणा')}
                onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}
              />
              <Button
                block
                variant="outline"
                label={tx('Post Recruitment', 'भर्ना पोस्ट गर्नुहोस्')}
                onPress={() => navigation.navigate('PostOpenSpots', { teamId: team.id, mode: 'recruitment' })}
              />
            </View>
          ) : !team.my_role ? (
            <View style={styles.gapRow}>
              <Button
                block
                variant="outline"
                label={tx('Challenge This Team', 'यो टोलीलाई चुनौती दिनुहोस्')}
                onPress={() => navigation.navigate('NewChallenge', { targetTeamId: team.id, targetTeamName: team.name, sportId: String(team.sport_id) })}
              />
            </View>
          ) : null}

          {team.looking_for?.length ? (
            <Card style={styles.cardGap}>
              <Text style={styles.aboutTitle}>{tx('Looking for', 'खोजी गरिएको')}</Text>
              <View style={styles.chipRow}>
                {team.looking_for.map((position) => (
                  <View key={position} style={styles.chip}>
                    <Text style={styles.chipText}>{position}</Text>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          <Card style={styles.cardGap}>
            <Text style={styles.aboutTitle}>{tx('Squad', 'खेलाडीहरू')}</Text>
            <Text style={styles.squadMeta}>
              {team.members} {tx('of', 'मध्येबाट')} {team.team_size} {tx('members', 'सदस्य')}{team.admin_name ? ` · ${tx('Admin', 'प्रशासक')} ${team.admin_name}` : ''}
            </Text>
            {squad.map((member, index) => {
              const memberInitials =
                member.display_name
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0]?.toUpperCase())
                  .join('') || '?';
              return (
                <View
                  key={member.user_id ?? `private:${member.display_name}:${member.role}:${member.position ?? ''}:${index}`}
                  style={styles.memberRow}
                >
                  <Pressable
                    disabled={!member.user_id}
                    accessibilityRole={member.user_id ? 'button' : undefined}
                    accessibilityLabel={member.user_id ? tx(`View ${member.display_name}`, `${member.display_name} हेर्नुहोस्`) : undefined}
                    onPress={() => {
                      if (member.user_id) navigation.navigate('SinglePlayerProfile', { id: member.user_id });
                    }}
                    style={({ pressed }) => [styles.memberInner, pressed && member.user_id ? styles.pressedRow : null]}
                  >
                    <View style={styles.memberAvatar}>
                      <Text style={styles.memberAvatarText}>{memberInitials}</Text>
                    </View>
                    <View style={styles.memberCopy}>
                      <Text style={styles.memberName}>{member.display_name}</Text>
                      <Text style={styles.memberMeta}>
                        {[teamRoleLabel(member.role), member.position].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  </Pressable>
                  <Text style={styles.memberStat}>
                    {member.rating_avg == null ? tx(`${member.matches_played ?? 0} played`, `${member.matches_played ?? 0} खेलेका`) : `★ ${Number(member.rating_avg).toFixed(1)}`}
                  </Text>
                  {member.user_id && member.user_id !== currentUserId ? (
                    <Button
                      iconOnly
                      variant="ghost"
                      icon="chatbubble-ellipses-outline"
                      accessibilityLabel={tx(`Message ${member.display_name}`, `${member.display_name} सन्देश पठाउनुहोस्`)}
                      style={styles.memberChatBtn}
                      disabled={chatFor !== null}
                      loading={chatFor === member.user_id}
                      onPress={() => void openMemberChat(member)}
                    />
                  ) : null}
                </View>
              );
            })}
            {!squad.length ? <Text style={styles.squadEmpty}>{tx('Squad details are unavailable.', 'खेलाडी विवरण उपलब्ध छैन।')}</Text> : null}
          </Card>

          {latestPost ? (
            <Card style={styles.cardGap}>
              <View style={styles.postHeader}>
                <Text style={styles.aboutTitle}>{tx('Latest update', 'पछिल्लो अपडेट')}</Text>
                <Text style={styles.postTime}>{new Date(latestPost.created_at).toLocaleDateString()}</Text>
              </View>
              <Text style={styles.postAuthor}>{latestPost.author_name}</Text>
              <Text style={styles.postBody}>{latestPost.body || tx(`${latestPost.kind} post`, `${latestPost.kind} पोस्ट`)}</Text>
            </Card>
          ) : null}
          {team.posts?.length || hasTeamAdminRole(team.my_role) ? (
            <Button
              block
              variant="soft"
              icon="megaphone-outline"
              label={team.posts?.length ? tx(`View all team posts (${team.posts.length})`, `सबै टोली पोस्ट हेर्नुहोस् (${team.posts.length})`) : tx('Open team posts feed', 'टोली पोस्ट फिड खोल्नुहोस्')}
              style={styles.cardGap}
              onPress={() => navigation.navigate('TeamPostsFeed', { teamId: team.id })}
            />
          ) : null}

          <Card style={styles.cardGap}>
            <Text style={styles.aboutTitle}>{tx('Team tools', 'टोली उपकरणहरू')}</Text>
            {(
              [
                { key: 'TeamPlayers', icon: 'people-outline', label: tx('Squad directory', 'खेलाडी सूची') },
                { key: 'TeamStatistics', icon: 'stats-chart-outline', label: tx('Team statistics', 'टोली तथ्याङ्क') },
                { key: 'MatchHistory', icon: 'time-outline', label: tx('Match history', 'म्याच इतिहास') },
                { key: 'JoinRequests', icon: 'people-circle-outline', label: tx('Join requests', 'जोडिने अनुरोधहरू') },
                { key: 'PlayersNeeded', icon: 'person-add-outline', label: tx('Players needed', 'खेलाडी चाहिने') },
                { key: 'ShareTeamSheet', icon: 'share-social-outline', label: tx('Share team sheet', 'टोली सूची साझा गर्नुहोस्') },
                { key: 'TeamDetailedRating', icon: 'star-outline', label: tx('Team ratings', 'टोली मूल्याङ्कन') },
                { key: 'TeamMatches', icon: 'football-outline', label: tx('Team matches', 'टोली म्याचहरू') },
              ] as const
            )
              .filter((tool) => tool.key !== 'JoinRequests' || hasTeamAdminRole(team.my_role))
              .map((tool) => (
                <ListRow
                  key={tool.key}
                  title={tool.label}
                  avatar={<Ionicons name={tool.icon} size={17} color={colors.accent} />}
                  onPress={() => navigation.navigate(tool.key, { teamId: team.id })}
                />
              ))}
            <ListRow
              title={tx('Report this team', 'यो टोलीलाई रिपोर्ट गर्नुहोस्')}
              avatar={<Ionicons name="flag-outline" size={17} color={colors.danger} />}
              style={{ marginTop: 4 }}
              onPress={() =>
                navigation.navigate('ReportContent', { type: 'team', targetId: team.id, targetName: team.name })
              }
            />
          </Card>

          <Button
            block
            icon="chatbubbles-outline"
            loading={openingChat}
            label={team.my_role ? tx('Open team chat', 'टोली च्याट खोल्नुहोस्') : tx('Message team admin', 'टोली प्रशासकलाई सन्देश पठाउनुहोस्')}
            style={{ marginBottom: 12 }}
            onPress={() => void openTeamChat()}
          />
          <Button
            block
            variant={
              team.my_join_request === 'pending' && !team.my_role
                ? 'outline'
                : team.my_role || team.my_join_request || team.is_full
                  ? 'soft'
                  : 'primary'
            }
            loading={requesting || cancellingRequest}
            disabled={
              !!team.my_role ||
              (team.my_join_request !== 'pending' && (!!team.my_join_request || team.is_full)) ||
              requesting ||
              cancellingRequest
            }
            label={
              cancellingRequest
                ? tx('Cancelling…', 'रद्द गर्दै…')
                : requesting
                  ? tx('Sending…', 'पठाउँदै…')
                  : team.my_role
                    ? tx('You are a team member', 'तपाईं टोलीका सदस्य हुनुहुन्छ')
                    : team.my_join_request === 'pending'
                      ? tx('Cancel join request', 'जोडिने अनुरोध रद्द गर्नुहोस्')
                      : team.my_join_request
                        ? tx('Join request pending', 'जोडिने अनुरोध बाँकी')
                        : team.is_full
                          ? tx('Team is full', 'टोली भरियो')
                          : tx(`Request to join ${team.name}`, `${team.name} मा जोडिन अनुरोध`)
            }
            onPress={() => void (team.my_join_request === 'pending' ? cancelJoinRequest() : requestJoin())}
          />
        </>
      )}
    </Screen>
  );
}
