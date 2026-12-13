import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { sportName, useSports } from '@/lib/sports';
import { canManageTeam, hasTeamAdminRole, teamRoleLabel } from '@/lib/team-roles';
import { buildTeamShareMessage } from '@/lib/share-links';
import { isValidCoordinates, useLiveUserLocation } from '@/lib/ground-location';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ProfileSkeleton } from '@/components/shimmer';
import { CachedImage } from '@/components/ui';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { cleanTeamAbout, getCategoryLabel, parseTeamGender } from '@/lib/team-category';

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
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: commonStyles.header,
        headerTitle: commonStyles.headerTitle,
        content: commonStyles.content,
        teamCard: {
          backgroundColor: colors.surface,
          borderRadius: 12,
          padding: 16,
          alignItems: 'center',
          marginBottom: 16,
        },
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
        categoryPill: {
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 12,
          marginBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
        },
        categoryPillText: { fontSize: 11, fontWeight: '700' },
        ratingBadge: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: colors.surfaceAlt,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 16,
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
        aboutCard: { backgroundColor: colors.surface, padding: 14, borderRadius: 10, marginBottom: 12 },
        aboutTitle: { color: colors.text, fontWeight: 'bold', marginBottom: 6 },
        btn: {
          backgroundColor: colors.surface,
          paddingVertical: 14,
          borderRadius: 8,
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.accent,
        },
        btnText: { color: colors.accent, fontWeight: 'bold', fontSize: 14 },
        chatBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          backgroundColor: colors.accent,
          paddingVertical: 14,
          borderRadius: 8,
          marginBottom: 12,
        },
        chatBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 14 },
        btnRequested: { backgroundColor: colors.surfaceAlt, borderColor: colors.accentGreen },
        btnRequestedText: { color: colors.accentGreen },
        chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
        chip: { backgroundColor: colors.surfaceAlt, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
        chipText: { color: colors.accent, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
        squadMeta: { color: colors.textMuted, fontSize: 11, marginBottom: 10 },
        memberRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 7,
          borderTopWidth: 1,
          borderTopColor: colors.surfaceAlt,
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
        memberChatBtn: {
          width: 32,
          height: 32,
          marginLeft: 6,
          borderRadius: 16,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        },
        squadEmpty: { color: colors.textMuted, fontSize: 11, paddingTop: 4 },
        postHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        postTime: { color: colors.textMuted, fontSize: 10 },
        postAuthor: { color: colors.accent, fontSize: 11, fontWeight: '600', marginTop: 2 },
        postBody: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 6, textAlign: 'left' },
        postsBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.accentDeep,
          borderRadius: 8,
          paddingVertical: 12,
          marginBottom: 12,
        },
        postsBtnText: { color: colors.accent, fontSize: 13, fontWeight: 'bold' },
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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [openingChat, setOpeningChat] = useState(false);
  const [currentUserId, setCurrentUserId] = useState('');
  const [chatFor, setChatFor] = useState<string | null>(null);

  const fetchProfile = useCallback(
    async (isActive: () => boolean) => {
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
        const [profileResult, squadResult, { data: auth }, coordsRes] = await Promise.all([
          supabase.rpc('get_team_profile', { p_team_id: id }),
          supabase.rpc('get_team_squad', { p_team_id: id }),
          supabase.auth.getUser(),
          supabase.from('teams').select('home_lat, home_lng').eq('id', id).maybeSingle(),
        ]);
        if (profileResult.error) throw profileResult.error;
        if (squadResult.error) throw squadResult.error;
        const profile = profileResult.data as TeamProfile;
        const signedLogo = profile.logo_path
          ? await getImageUrl('team-logos', profile.logo_path).catch(() => null)
          : null;
        if (isActive()) {
          setTeam({
            ...profile,
            home_lat: coordsRes.data?.home_lat != null ? Number(coordsRes.data.home_lat) : null,
            home_lng: coordsRes.data?.home_lng != null ? Number(coordsRes.data.home_lng) : null,
          });
          setSquad((squadResult.data ?? []) as SquadMember[]);
          setLogoUrl(signedLogo);
          setCurrentUserId(auth.user?.id ?? '');
        }
      } catch (error) {
        if (isActive()) {
          setTeam(null);
          setSquad([]);
          Alert.alert('Could not load team', friendlyError(error));
        }
      } finally {
        if (isActive()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [id],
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
    void fetchProfile(() => true);
  }, [fetchProfile]);

  const requestJoin = async () => {
    if (!team) return;
    setRequesting(true);
    const { error } = await supabase.rpc('request_to_join_team', { p_team_id: team.id, p_message: null });
    setRequesting(false);
    if (error) {
      Alert.alert('Could not send request', friendlyError(error));
      return;
    }
    setTeam({ ...team, my_join_request: 'pending' });
    Alert.alert('Request sent', `Your request to join ${team.name} is pending.`);
  };

  const openTeamChat = async () => {
    if (!team || openingChat) return;
    if (!isSupabaseConfigured) {
      Alert.alert('Chat unavailable', 'Messaging is temporarily unavailable. Please try again later.');
      return;
    }
    setOpeningChat(true);
    try {
      if (!team.my_role) {
        const captain = squad.find((member) => (member.role === 'admin' || member.role === 'captain') && member.user_id);
        if (!captain?.user_id) throw new Error('The team admin is not available for chat.');
        const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id: captain.user_id });
        if (error) throw error;
        if (!data) throw new Error('Please try again.');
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
      if (!data?.id) throw new Error('The team chat is not available yet.');
      navigation.navigate('MatchChat', { conversationId: data.id, title: team.name });
    } catch (error) {
      Alert.alert('Could not open team chat', friendlyError(error));
    } finally {
      setOpeningChat(false);
    }
  };

  const openMemberChat = async (member: SquadMember) => {
    if (!member.user_id || member.user_id === currentUserId || chatFor) return;
    if (!isSupabaseConfigured) {
      Alert.alert('Chat unavailable', 'Messaging is temporarily unavailable. Please try again later.');
      return;
    }
    setChatFor(member.user_id);
    try {
      const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id: member.user_id });
      if (error) throw error;
      if (!data) throw new Error('Please try again.');
      navigation.navigate('MatchChat', { conversationId: data, title: member.display_name });
    } catch (error) {
      Alert.alert(`Could not chat with ${member.display_name}`, friendlyError(error));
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
      Alert.alert('Could not open link', clean);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{team?.entity_type === 'club' ? 'Sports Club' : 'Team details'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share team" onPress={() => void shareTeam()} disabled={!team}>
          <Ionicons name="share-social-outline" size={22} color={team ? colors.accent : colors.textMuted} />
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {loading ? (
          <ProfileSkeleton />
        ) : !team ? (
          <Text style={styles.subText}>This team is unavailable. Open it from the team directory.</Text>
        ) : (
          <>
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
                <View style={[styles.categoryPill, { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.accent }]}>
                  <Ionicons name="shield-checkmark" size={13} color={colors.accent} />
                  <Text style={[styles.categoryPillText, { color: colors.accent }]}>
                    Official Sports Club{team.founded_year ? ` · Est. ${team.founded_year}` : ''}
                  </Text>
                </View>
              ) : null}
              {parseTeamGender(team.about) ? (
                <View
                  style={[
                    styles.categoryPill,
                    {
                      backgroundColor:
                        parseTeamGender(team.about) === 'women'
                          ? '#ec489922'
                          : parseTeamGender(team.about) === 'men'
                            ? '#3b82f622'
                            : colors.surfaceAlt,
                    },
                  ]}
                >
                  <Ionicons
                    name={parseTeamGender(team.about) === 'women' ? 'female' : 'male'}
                    size={13}
                    color={parseTeamGender(team.about) === 'women' ? '#ec4899' : '#3b82f6'}
                  />
                  <Text
                    style={[
                      styles.categoryPillText,
                      {
                        color:
                          parseTeamGender(team.about) === 'women'
                            ? '#ec4899'
                            : parseTeamGender(team.about) === 'men'
                              ? '#3b82f6'
                              : colors.accent,
                      },
                    ]}
                  >
                    {getCategoryLabel(parseTeamGender(team.about))}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.subText}>
                {sportName(sports, team.sport_id)} · {team.skill}
                {team.home_area ? ` · ${team.home_area}` : ''}
              </Text>
              <View style={styles.ratingBadge}>
                <Ionicons name="star" size={16} color={colors.warningAccent} />
                <Text style={styles.ratingText}>
                  {team.stats?.rating_avg == null
                    ? 'New team'
                    : `${Number(team.stats.rating_avg).toFixed(1)} (${team.stats.r_count ?? 0} ratings)`}
                </Text>
              </View>
              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{team.stats?.played ?? 0}</Text>
                  <Text style={styles.statLabel}>Played</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{team.stats?.won ?? 0}</Text>
                  <Text style={styles.statLabel}>Won</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>
                    {team.stats?.reliability_pct == null ? '—' : `${Math.round(Number(team.stats.reliability_pct))}%`}
                  </Text>
                  <Text style={styles.statLabel}>Reliable</Text>
                </View>
              </View>
            </View>

            {cleanTeamAbout(team.about) || team.website || team.home_ground || isValidCoordinates(team.home_lat, team.home_lng) ? (
              <View style={styles.aboutCard}>
                <Text style={styles.aboutTitle}>{team.entity_type === 'club' ? 'Club & Home Ground Info' : 'About & Home Ground'}</Text>
                {cleanTeamAbout(team.about) ? (
                  <Text style={[styles.subText, { textAlign: 'left', marginBottom: 4 }]}>{cleanTeamAbout(team.about)}</Text>
                ) : null}
                {team.website ? (
                  <TouchableOpacity onPress={() => void openWebsite(team.website as string)}>
                    <Text style={[styles.subText, { textAlign: 'left', marginBottom: 4, color: colors.accent }]}>{team.website}</Text>
                  </TouchableOpacity>
                ) : null}
                {team.home_ground || isValidCoordinates(team.home_lat, team.home_lng) ? (
                  <GroundLocationActions
                    groundName={team.home_ground || `${team.name} Home Ground`}
                    areaLabel={team.home_area}
                    lat={team.home_lat}
                    lng={team.home_lng}
                    userLocation={userLocation}
                  />
                ) : null}
              </View>
            ) : null}

            {canManageTeam(team.my_role) ? (
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.btn, { flex: 1, paddingVertical: 10 }]}
                  onPress={() => navigation.navigate('ManageTeamDetails', { id: team.id })}
                >
                  <Text style={[styles.btnText, { fontSize: 13 }]}>Manage Team</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.btn, { flex: 1, paddingVertical: 10 }]}
                  onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}
                >
                  <Text style={[styles.btnText, { fontSize: 13 }]}>Invite Squad</Text>
                </TouchableOpacity>
              </View>
            ) : hasTeamAdminRole(team.my_role) ? (
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.btn, { flex: 1, paddingVertical: 10 }]}
                  onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}
                >
                  <Text style={[styles.btnText, { fontSize: 13 }]}>Invite Squad</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.btn, { flex: 1, paddingVertical: 10 }]}
                  onPress={() => navigation.navigate('PostOpenSpots', { teamId: team.id, mode: 'recruitment' })}
                >
                  <Text style={[styles.btnText, { fontSize: 13 }]}>Post Recruitment</Text>
                </TouchableOpacity>
              </View>
            ) : !team.my_role ? (
              <View style={{ marginBottom: 12 }}>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.btn, { paddingVertical: 10 }]}
                  onPress={() => navigation.navigate('NewChallenge')}
                >
                  <Text style={[styles.btnText, { fontSize: 13 }]}>Challenge This Team</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {team.looking_for?.length ? (
              <View style={styles.aboutCard}>
                <Text style={styles.aboutTitle}>Looking for</Text>
                <View style={styles.chipRow}>
                  {team.looking_for.map((position) => (
                    <View key={position} style={styles.chip}>
                      <Text style={styles.chipText}>{position}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.aboutCard}>
              <Text style={styles.aboutTitle}>Squad</Text>
              <Text style={styles.squadMeta}>
                {team.members} of {team.team_size} members{team.admin_name ? ` · Admin ${team.admin_name}` : ''}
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
                  <TouchableOpacity
                    key={`${member.user_id ?? 'private'}-${index}`}
                    disabled={!member.user_id}
                    onPress={() => {
                      if (member.user_id) navigation.navigate('SinglePlayerProfile', { id: member.user_id });
                    }}
                    style={styles.memberRow}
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
                    <Text style={styles.memberStat}>
                      {member.rating_avg == null ? `${member.matches_played ?? 0} played` : `★ ${Number(member.rating_avg).toFixed(1)}`}
                    </Text>
                    {member.user_id && member.user_id !== currentUserId ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Message ${member.display_name}`}
                        hitSlop={8}
                        style={styles.memberChatBtn}
                        disabled={chatFor !== null}
                        onPress={() => void openMemberChat(member)}
                      >
                        {chatFor === member.user_id ? (
                          <ActivityIndicator size="small" color={colors.accent} />
                        ) : (
                          <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.accent} />
                        )}
                      </TouchableOpacity>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
              {!squad.length ? <Text style={styles.squadEmpty}>Squad details are unavailable.</Text> : null}
            </View>

            {latestPost ? (
              <View style={styles.aboutCard}>
                <View style={styles.postHeader}>
                  <Text style={styles.aboutTitle}>Latest update</Text>
                  <Text style={styles.postTime}>{new Date(latestPost.created_at).toLocaleDateString()}</Text>
                </View>
                <Text style={styles.postAuthor}>{latestPost.author_name}</Text>
                <Text style={styles.postBody}>{latestPost.body || `${latestPost.kind} post`}</Text>
              </View>
            ) : null}
            {team.posts?.length || hasTeamAdminRole(team.my_role) ? (
              <TouchableOpacity
                style={styles.postsBtn}
                onPress={() => navigation.navigate('TeamPostsFeed', { teamId: team.id })}
              >
                <Ionicons name="megaphone-outline" size={17} color={colors.accent} />
                <Text style={styles.postsBtnText}>
                  {team.posts?.length ? `View all team posts (${team.posts.length})` : 'Open team posts feed'}
                </Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.aboutCard}>
              <Text style={styles.aboutTitle}>Team tools</Text>
              {(
                [
                  { key: 'TeamPlayers', icon: 'people-outline', label: 'Squad directory' },
                  { key: 'TeamStats', icon: 'stats-chart-outline', label: 'Team statistics' },
                  { key: 'MatchHistory', icon: 'time-outline', label: 'Match history' },
                  { key: 'JoinRequests', icon: 'people-circle-outline', label: 'Join requests' },
                  { key: 'PlayersNeeded', icon: 'person-add-outline', label: 'Players needed' },
                  { key: 'ShareTeamSheet', icon: 'share-social-outline', label: 'Share team sheet' },
                  { key: 'TeamDetailedRating', icon: 'star-outline', label: 'Team ratings' },
                  { key: 'TeamMatches', icon: 'football-outline', label: 'Team matches' },
                ] as const
              )
                .filter((tool) => tool.key !== 'JoinRequests' || hasTeamAdminRole(team.my_role))
                .map((tool) => (
                  <TouchableOpacity
                    key={tool.key}
                    accessibilityRole="button"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingVertical: 11,
                      borderTopWidth: 1,
                      borderTopColor: colors.surfaceAlt,
                    }}
                    onPress={() => navigation.navigate(tool.key as Parameters<typeof navigation.navigate>[0], { teamId: team.id })}
                  >
                    <Ionicons name={tool.icon} size={17} color={colors.accent} />
                    <Text style={[styles.subText, { flex: 1, textAlign: 'left', marginBottom: 0 }]}>{tool.label}</Text>
                    <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
                  </TouchableOpacity>
                ))}
              <TouchableOpacity
                accessibilityRole="button"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 11,
                  borderTopWidth: 1,
                  borderTopColor: colors.surfaceAlt,
                }}
                onPress={() =>
                  navigation.navigate('ReportContent', { type: 'team', targetId: team.id, targetName: team.name })
                }
              >
                <Ionicons name="flag-outline" size={17} color={colors.danger} />
                <Text style={[styles.subText, { flex: 1, textAlign: 'left', marginBottom: 0, color: colors.danger }]}>
                  Report this team
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: openingChat }}
              style={styles.chatBtn}
              disabled={openingChat}
              onPress={() => void openTeamChat()}
            >
              <Ionicons name="chatbubbles-outline" size={18} color={colors.onPrimary} />
              <Text style={styles.chatBtnText}>
                {openingChat ? 'Opening chat…' : team.my_role ? 'Open team chat' : 'Message team admin'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, (!!team.my_join_request || !!team.my_role || team.is_full || requesting) && styles.btnRequested]}
              onPress={() => void requestJoin()}
              disabled={!!team.my_join_request || !!team.my_role || team.is_full || requesting}
            >
              <Text
                style={[
                  styles.btnText,
                  (!!team.my_join_request || !!team.my_role || team.is_full || requesting) && styles.btnRequestedText,
                ]}
              >
                {requesting
                  ? 'Sending…'
                  : team.my_role
                    ? 'You are a team member'
                    : team.my_join_request
                      ? 'Join request pending'
                      : team.is_full
                        ? 'Team is full'
                        : `Request to join ${team.name}`}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
