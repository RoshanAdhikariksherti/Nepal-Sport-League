import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { getImageUrl } from '@/lib/storage';
import { useSports, sportName } from '@/lib/sports';
import { teamRoleLabel } from '@/lib/team-roles';
import { buildPlayerShareMessage } from '@/lib/share-links';
import { friendlyError } from '@/lib/errors';
import { control, fontSize, fontWeight, radii, spacing } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { ProfileSkeleton } from '@/components/shimmer';
import {
  Avatar,
  Button,
  Card,
  Chip,
  ErrorState,
  IconButton,
  Input,
  KeyValue,
  ListRow,
  Screen,
  ScreenHeader,
  SectionTitle,
  StatInline,
  StatusPill,
  TextArea,
  showConfirm,
  showToast,
  useToast,
} from '@/components/ui';
import { useLanguage } from '@/lib/i18n';

type PlayerProfile = {
  id: string; display_name: string; avatar_path: string | null; bio: string | null; is_me: boolean; area: string | null; can_rate: boolean;
  sports: { sport_id: number; skill: string; position: string | null }[];
  stats: { matches_played: number; wins: number; losses: number; draws: number; rating_avg: number | null; reliability_pct: number | null; skill_avg: number | null; teamwork_avg: number | null; punctuality_avg: number | null; sportsmanship_avg: number | null } | null;
  teams: { team_id: string; name: string; sport_id: number; role: string; rating_avg: number | null }[];
  reviews: { rater: string; stars: number; comment: string; created_at: string }[];
};

export default function SinglePlayerProfileScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => (language === 'ne' ? nepali : english), [language]);
  const styles = useMemo(() => StyleSheet.create({
    profileHeader: { alignItems: 'center', marginBottom: spacing.base },
    profileName: { color: colors.text, fontSize: fontSize.h2, fontWeight: fontWeight.bold, textAlign: 'center', marginTop: spacing.sm },
    userRole: { color: colors.textSecondary, fontSize: fontSize.small, marginTop: spacing.xs, textAlign: 'center' },
    userLoc: { color: colors.textMuted, fontSize: fontSize.caption, marginTop: spacing.xs },
    bio: { color: colors.textSecondary, fontSize: fontSize.small, textAlign: 'center', marginTop: spacing.sm },
    errorWrap: { padding: spacing.base },
    actionsCol: { gap: spacing.sm, marginBottom: spacing.base },
    actionsRow: { flexDirection: 'row', gap: spacing.sm },
    flexBtn: { flex: 1 },
    voteHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
    voteTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: fontWeight.bold, flexShrink: 1 },
    starsRow: { flexDirection: 'row', justifyContent: 'space-between' },
    starWrap: { padding: spacing.xs, minWidth: control.touchTargetMin, minHeight: control.touchTargetMin, alignItems: 'center', justifyContent: 'center' },
    breakdownTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: fontWeight.bold },
    modalSheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg, padding: spacing.base, borderWidth: 1, borderColor: colors.border, gap: spacing.md },
    modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    modalTitle: { color: colors.text, fontSize: fontSize.h3, fontWeight: fontWeight.extrabold },
    modalLabel: { color: colors.textMuted, fontSize: fontSize.small },
    chipRow: { gap: spacing.sm },
    offlineBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.warningSoft, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.base },
    offlineText: { color: colors.warning, fontSize: fontSize.small, flex: 1 },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { sports } = useSports();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [messaging, setMessaging] = useState(false);
  const [followStats, setFollowStats] = useState<{ followers_count: number; following_count: number; is_following: boolean }>({
    followers_count: 0,
    following_count: 0,
    is_following: false,
  });
  const [followWorking, setFollowWorking] = useState(false);
  const [voteSummary, setVoteSummary] = useState<{ avg_score: number | null; vote_count: number; my_score: number | null }>({
    avg_score: null,
    vote_count: 0,
    my_score: null,
  });
  const [voting, setVoting] = useState(false);
  const [hireOpen, setHireOpen] = useState(false);
  const [myAdminTeams, setMyAdminTeams] = useState<{ id: string; name: string; sport_id: number }[]>([]);
  const [hireTeamId, setHireTeamId] = useState<string>('');
  const [hireDate, setHireDate] = useState<string>('');
  const [hireFee, setHireFee] = useState<string>('');
  const [hireMessage, setHireMessage] = useState<string>('');
  const [hiring, setHiring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    void reloadNonce;
    const forceFresh = refreshing || reloadNonce > 0;
    if (!refreshing) setLoading(true);
    setError(null);
    if (!isSupabaseConfigured || !id) { setProfile(null); setLoading(false); setRefreshing(false); return () => { active = false; }; }
    void (async () => {
      try {
        const [{ data, error }, followRes, voteRes] = await Promise.all([
          cachedRpc<PlayerProfile>('get_player_profile', { p_user_id: id }, undefined, undefined, forceFresh),
          cachedRpc<{ followers_count: number; following_count: number; is_following: boolean }>('get_follow_stats', { p_user_id: id }, undefined, undefined, forceFresh),
          cachedRpc<{ avg_score: number | null; vote_count: number; my_score: number | null }>('get_favorite_vote_summary', { p_target_type: 'player', p_target_id: id }, undefined, undefined, forceFresh),
        ]);
        if (error) throw error;
        const value = data as PlayerProfile;
        if (!active) return;
        setProfile(value);
        if (!followRes.error && followRes.data) {
          setFollowStats(followRes.data);
        }
        if (!voteRes.error && voteRes.data) {
          setVoteSummary(voteRes.data);
        }
        setAvatarUrl(value.avatar_path ? await getImageUrl('avatars', value.avatar_path).catch(() => null) : null);
      } catch (err) { if (active) { setProfile(null); setError(friendlyError(err)); } }
      finally { if (active) { setLoading(false); setRefreshing(false); } }
    })();
    return () => { active = false; };
  }, [id, reloadNonce, refreshing]));

  const votePlayerFavorite = async (score: number) => {
    if (!profile || profile.is_me || voting) return;
    setVoting(true);
    const isSame = voteSummary.my_score === score;
    const { data, error: voteErr } = isSame
      ? await supabase.rpc('remove_favorite_vote', { p_target_type: 'player', p_target_id: profile.id })
      : await supabase.rpc('vote_favorite', { p_target_type: 'player', p_target_id: profile.id, p_score: score });
    setVoting(false);
    if (voteErr) {
      showToast.error(friendlyError(voteErr), tx('Could not save vote', 'मत सुरक्षित गर्न सकिएन'));
      return;
    }
    if (data) {
      setVoteSummary(data as { avg_score: number | null; vote_count: number; my_score: number | null });
    }
  };

  const openHireModal = async () => {
    setHireOpen(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data } = await supabase
        .from('team_members')
        .select('role, team:teams(id, name, sport_id, deleted_at)')
        .eq('user_id', auth.user.id)
        .in('role', ['captain', 'vice_captain', 'admin']);
      const rows = (data ?? []) as unknown as {
        role: string;
        team: { id: string; name: string; sport_id: number; deleted_at: string | null } | { id: string; name: string; sport_id: number; deleted_at: string | null }[] | null;
      }[];
      const usable = rows
        .map((r) => (Array.isArray(r.team) ? r.team[0] ?? null : r.team))
        .filter((t): t is { id: string; name: string; sport_id: number; deleted_at: string | null } => Boolean(t && !t.deleted_at))
        .map((t) => ({ id: t.id, name: t.name, sport_id: t.sport_id }));
      setMyAdminTeams(usable);
      if (usable.length > 0 && !hireTeamId) {
        setHireTeamId(usable[0].id);
      }
    } catch {
      // Optional team picker fallback: direct hire request still works without a team
    }
  };

  const submitHireRequest = async () => {
    if (!profile || hiring) return;
    const feeVal = hireFee.trim() ? Number(hireFee.trim()) : null;
    if (feeVal !== null && (!Number.isFinite(feeVal) || feeVal < 0)) {
      showToast.error(tx('Enter a valid NPR amount.', 'मान्य रु. रकम लेख्नुहोस्।'), tx('Invalid fee', 'अमान्य शुल्क'));
      return;
    }
    const cleanDate = hireDate.trim();
    if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      showToast.error(tx('Use YYYY-MM-DD format.', 'YYYY-MM-DD ढाँचा प्रयोग गर्नुहोस्।'), tx('Invalid date', 'अमान्य मिति'));
      return;
    }
    const selectedTeam = myAdminTeams.find((t) => t.id === hireTeamId);
    setHiring(true);
    const { error: hireErr } = await supabase.rpc('create_hire_request', {
      p_player_id: profile.id,
      p_team_id: selectedTeam?.id ?? null,
      p_sport_id: selectedTeam?.sport_id ?? profile.sports[0]?.sport_id ?? null,
      p_match_date: cleanDate || null,
      p_offered_fee_npr: feeVal,
      p_message: hireMessage.trim() || null,
    });
    setHiring(false);
    if (hireErr) {
      showToast.error(friendlyError(hireErr), tx('Could not send hire request', 'खेलाडी भाडा अनुरोध पठाउन सकिएन'));
      return;
    }
    setHireOpen(false);
    setHireDate('');
    setHireFee('');
    setHireMessage('');
    toast.success(tx('Hire request sent!', 'खेलाडी अनुरोध पठाइयो!'));
  };

  const toggleFollow = async () => {
    if (!profile || profile.is_me || followWorking) return;
    setFollowWorking(true);
    const nextFollowing = !followStats.is_following;
    const { error: followErr } = await supabase.rpc(nextFollowing ? 'follow_user' : 'unfollow_user', {
      p_user_id: profile.id,
    });
    setFollowWorking(false);
    if (followErr) {
      showToast.error(friendlyError(followErr), tx('Could not update follow', 'पछ्याउने अद्यावधिक गर्न सकिएन'));
      return;
    }
    setFollowStats((prev) => ({
      ...prev,
      is_following: nextFollowing,
      followers_count: Math.max(0, prev.followers_count + (nextFollowing ? 1 : -1)),
    }));
  };

  const stats = profile?.stats;

  const openChat = async () => {
    if (!profile || messaging) return;
    if (!isSupabaseConfigured) { showToast.info(tx('Messaging is temporarily unavailable. Please try again later.', 'सन्देश आदानप्रदान अस्थायी रूपमा अनुपलब्ध छ। पछि फेरि प्रयास गर्नुहोस्।'), tx('Chats unavailable', 'च्याट अनुपलब्ध')); return; }
    setMessaging(true);
    try {
      const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id: profile.id });
      if (error) throw error;
      if (!data) throw new Error(tx('Please try again.', 'कृपया फेरि प्रयास गर्नुहोस्।'));
      navigation.navigate('MatchChat', { conversationId: data, title: profile.display_name });
    } catch (cause) {
      showToast.error(friendlyError(cause), tx('Could not open chat', 'च्याट खोल्न सकिएन'));
    } finally {
      setMessaging(false);
    }
  };
  const shareProfile = async () => {
    if (!profile) return;
    const message = buildPlayerShareMessage({
      userId: profile.id,
      displayName: profile.display_name,
      area: profile.area,
      sportsSummary: profile.sports
        .map((item) => `${sportName(sports, item.sport_id)}${item.position ? ` (${item.position})` : ''}`)
        .join(', '),
      matchesPlayed: stats?.matches_played ?? 0,
      ratingAvg: stats?.rating_avg ?? null,
      teamsSummary: profile.teams.map((t) => t.name).join(', '),
    });
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(message);
      toast.success(tx('Player profile link copied to clipboard!', 'खेलाडी प्रोफाइल लिंक क्लिपबोर्डमा प्रतिलिपि भयो!'));
      return;
    }
    try {
      await Share.share({ message });
    } catch {
      // Share sheet cancelled
    }
  };

  const openTeam = useCallback((teamId: string) => {
    navigation.navigate('TeamProfileDetail', { id: teamId });
  }, [navigation]);

  const blockPlayer = useCallback(async () => {
    if (!profile) return;
    const ok = await showConfirm({
      title: language === 'ne' ? `${profile.display_name} लाई ब्लक गर्ने?` : `Block ${profile.display_name}?`,
      message: tx('Blocked users cannot message you, challenge your teams, or view your profile.', 'ब्लक गरिएका प्रयोगकर्ताहरूले तपाईंलाई सन्देश पठाउन, तपाईंको टोलीलाई चुनौती दिन वा प्रोफाइल हेर्न सक्दैनन्।'),
      confirmText: tx('Block', 'ब्लक'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    const { error: blockErr } = await supabase.rpc('block_user', { p_user_id: profile.id });
    if (blockErr) {
      showToast.error(friendlyError(blockErr), tx('Could not block user', 'प्रयोगकर्ता ब्लक गर्न सकिएन'));
      return;
    }
    showToast.success(language === 'ne' ? `${profile.display_name} लाई ब्लक गरिएको छ।` : `${profile.display_name} has been blocked.`, tx('User blocked', 'प्रयोगकर्ता ब्लक भयो'));
    navigation.goBack();
  }, [profile, language, tx, navigation]);

  const renderTeamRow = useCallback((team: PlayerProfile['teams'][number]) => (
    <ListRow
      title={team.name}
      subtitle={`${sportName(sports, team.sport_id)} · ${teamRoleLabel(team.role)}`}
      onPress={() => openTeam(team.team_id)}
      style={{ marginBottom: spacing.sm }}
    />
  ), [sports, openTeam]);

  const renderReviewRow = useCallback((review: PlayerProfile['reviews'][number]) => (
    <ListRow
      title={`${review.rater} · ${review.stars}/5`}
      subtitle={review.comment || undefined}
      style={{ marginBottom: spacing.sm }}
    />
  ), []);

  const onRefresh = useCallback(() => { setRefreshing(true); setReloadNonce((n) => n + 1); }, []);

  return (
    <>
      <Screen
        header={
          <ScreenHeader
            title={tx('Player', 'खेलाडी')}
            style={screenColumn}
            left={<IconButton icon="chevron-back" onPress={navigation.goBack} accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} />}
            right={<IconButton icon="share-social-outline" onPress={() => void shareProfile()} disabled={!profile} accessibilityLabel={tx('Share athlete profile', 'खेलाडी प्रोफाइल साझा गर्नुहोस्')} />}
          />
        }
        scrollViewProps={{
          refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />,
        }}
      >
        {loading ? <ProfileSkeleton /> : !profile ? (
          <View style={styles.errorWrap}>
            {!isOnline ? (
              <View style={styles.offlineBanner} accessibilityRole="alert">
                <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
                <Text style={styles.offlineText}>{tx('You appear to be offline. Showing the last available profile.', 'तपाईं अफलाइन देखिनुहुन्छ। अन्तिम उपलब्ध प्रोफाइल देखाइँदैछ।')}</Text>
              </View>
            ) : null}
            <ErrorState
              title={tx('Player profile unavailable', 'खेलाडी प्रोफाइल अनुपलब्ध')}
              message={error || tx('This player profile is private or could not be found.', 'यो खेलाडी प्रोफाइल निजी छ वा फेला परेन।')}
              onRetry={() => setReloadNonce((n) => n + 1)}
            />
            <Button label={tx('Go Back', 'पछाडि जानुहोस्')} variant="outline" size="sm" onPress={navigation.goBack} style={{ marginTop: spacing.md }} />
          </View>
        ) : (
          <>
            {!isOnline ? (
              <View style={styles.offlineBanner} accessibilityRole="alert">
                <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
                <Text style={styles.offlineText}>{tx('You appear to be offline. Showing the last available profile.', 'तपाईं अफलाइन देखिनुहुन्छ। अन्तिम उपलब्ध प्रोफाइल देखाइँदैछ।')}</Text>
              </View>
            ) : null}
            <View style={styles.profileHeader}>
              <Avatar name={profile.display_name} size="lg" imageUrl={avatarUrl} />
              <Text style={styles.profileName}>{profile.display_name}</Text>
              <Text style={styles.userRole}>{profile.sports.map((item) => `${sportName(sports, item.sport_id)} · ${item.position ?? 'Player'} · ${item.skill}`).join('\n') || tx('Sports not added', 'खेलहरू थपिएका छैनन्')}</Text>
              <Text style={styles.userLoc}>{profile.area ?? tx('Location not shared', 'स्थान साझा गरिएको छैन')}</Text>
              {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
            </View>

            <Card style={{ marginBottom: spacing.base }}>
              <StatInline
                items={[
                  { label: tx('Rating', 'मूल्याङ्कन'), value: stats?.rating_avg == null ? '—' : Number(stats.rating_avg).toFixed(1) },
                  { label: tx('Matches', 'खेलहरू'), value: stats?.matches_played ?? 0 },
                  { label: tx('Followers', 'अनुयायीहरू'), value: followStats.followers_count },
                  { label: tx('Following', 'पछ्याइरहनुभएको'), value: followStats.following_count },
                ]}
              />
            </Card>

            {profile.is_me ? null : (
              <View style={styles.actionsCol}>
                <View style={styles.actionsRow}>
                  <Button
                    style={styles.flexBtn}
                    variant={followStats.is_following ? 'outline' : 'primary'}
                    icon={followStats.is_following ? 'checkmark-outline' : 'person-add-outline'}
                    label={followStats.is_following ? tx('Following', 'पछ्याइरहनुभएको') : tx('Follow', 'पछ्याउनुहोस्')}
                    loading={followWorking}
                    disabled={followWorking}
                    onPress={() => void toggleFollow()}
                    accessibilityLabel={followStats.is_following ? tx('Unfollow player', 'पछ्याउने रद्द गर्नुहोस्') : tx('Follow player', 'खेलाडी पछ्याउनुहोस्')}
                  />
                  <Button
                    style={styles.flexBtn}
                    icon="chatbubble-ellipses-outline"
                    label={tx('Message', 'सन्देश')}
                    loading={messaging}
                    disabled={messaging}
                    onPress={() => void openChat()}
                  />
                </View>
                {profile.can_rate ? (
                  <Button variant="soft" icon="star-outline" block label={tx('Rate player from recent match', 'भर्खरको खेलबाट खेलाडी मूल्याङ्कन')} onPress={() => navigation.navigate('MyMatches')} />
                ) : null}
                <Button variant="soft" icon="briefcase-outline" block label={tx('Hire Player', 'खेलाडी भाडामा लिनुहोस्')} onPress={() => void openHireModal()} />
                <Card>
                  <View style={styles.voteHeader}>
                    <Text style={styles.voteTitle}>{tx('Rank your favorite player', 'मनपर्ने खेलाडीलाई श्रेणी दिनुहोस्')}</Text>
                    <StatusPill
                      tone={voteSummary.avg_score != null ? 'info' : 'muted'}
                      icon="star"
                      label={voteSummary.avg_score != null
                        ? `${Number(voteSummary.avg_score).toFixed(1)}/5 (${voteSummary.vote_count})`
                        : tx('No votes yet', 'मत छैन')}
                    />
                  </View>
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((star) => {
                      const filled = (voteSummary.my_score ?? 0) >= star;
                      return (
                        <Pressable
                          key={star}
                          accessibilityRole="button"
                          accessibilityLabel={tx(`Vote ${star} stars`, `${star} तारा मत दिनुहोस्`)}
                          accessibilityState={{ disabled: voting, selected: filled }}
                          disabled={voting}
                          onPress={() => void votePlayerFavorite(star)}
                          style={styles.starWrap}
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
                <View style={styles.actionsRow}>
                  <Button
                    style={styles.flexBtn}
                    variant="outline"
                    size="sm"
                    icon="flag-outline"
                    label={tx('Report', 'रिपोर्ट')}
                    onPress={() => navigation.navigate('ReportContent', { type: 'user', targetId: profile.id, targetName: profile.display_name })}
                  />
                  <Button
                    style={styles.flexBtn}
                    variant="danger"
                    size="sm"
                    icon="ban-outline"
                    label={tx('Block', 'ब्लक')}
                    onPress={() => void blockPlayer()}
                  />
                </View>
              </View>
            )}

            <Card style={{ marginBottom: spacing.base }}>
              <Text style={styles.breakdownTitle}>{tx('Rating Breakdown', 'मूल्याङ्कन विवरण')}</Text>
              <View style={{ marginTop: spacing.md }}>
                <KeyValue
                  pairs={[
                    { key: tx('Skill', 'सीप'), value: stats?.skill_avg == null ? '—' : Number(stats.skill_avg).toFixed(1) },
                    { key: tx('Teamwork', 'टाेलीभाव'), value: stats?.teamwork_avg == null ? '—' : Number(stats.teamwork_avg).toFixed(1) },
                    { key: tx('Punctuality', 'समयपालन'), value: stats?.punctuality_avg == null ? '—' : Number(stats.punctuality_avg).toFixed(1) },
                    { key: tx('Sportsmanship', 'खेलमर्मता'), value: stats?.sportsmanship_avg == null ? '—' : Number(stats.sportsmanship_avg).toFixed(1) },
                  ]}
                />
              </View>
            </Card>

            {profile.teams.length ? (
              <>
                <SectionTitle title={tx('Teams', 'टोलीहरू')} />
                {profile.teams.map((team) => (
                  <View key={team.team_id}>{renderTeamRow(team)}</View>
                ))}
              </>
            ) : null}

            {profile.reviews.length ? (
              <>
                <SectionTitle title={tx('Recent reviews', 'भर्खरका समीक्षाहरू')} />
                {profile.reviews.map((review) => (
                  <View key={`${review.rater}-${review.created_at}`}>{renderReviewRow(review)}</View>
                ))}
              </>
            ) : null}
          </>
        )}
      </Screen>

      <Modal visible={hireOpen} transparent animationType="slide" onRequestClose={() => setHireOpen(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>{tx('Hire Player', 'खेलाडी अनुरोध')}</Text>
                <IconButton icon="close" onPress={() => setHireOpen(false)} accessibilityLabel={tx('Close', 'बन्द गर्नुहोस्')} />
              </View>
              {myAdminTeams.length > 0 ? (
                <View style={{ gap: spacing.sm }}>
                  <Text style={styles.modalLabel}>{tx('Select team (optional)', 'टोली छान्नुहोस् (ऐच्छिक)')}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {myAdminTeams.map((t) => (
                      <Chip key={t.id} label={t.name} selected={hireTeamId === t.id} onPress={() => setHireTeamId(t.id)} />
                    ))}
                  </ScrollView>
                </View>
              ) : null}
              <Input
                value={hireDate}
                onChangeText={setHireDate}
                placeholder={tx('Match date (YYYY-MM-DD, optional)', 'खेल मिति (YYYY-MM-DD, ऐच्छिक)')}
              />
              <Input
                value={hireFee}
                onChangeText={setHireFee}
                keyboardType="numeric"
                placeholder={tx('Offered fee in NPR (optional)', 'प्रस्तावित शुल्क रु. (ऐच्छिक)')}
              />
              <TextArea
                value={hireMessage}
                onChangeText={setHireMessage}
                placeholder={tx('Message, position needed, venue...', 'सन्देश, आवश्यक स्थान, मैदान...')}
              />
              <Button
                block
                label={tx('Send Hire Request', 'अनुरोध पठाउनुहोस्')}
                loading={hiring}
                disabled={hiring}
                onPress={() => void submitHireRequest()}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
