import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, Modal, Platform, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { useSports, sportName } from '@/lib/sports';
import { teamRoleLabel } from '@/lib/team-roles';
import { buildPlayerShareMessage } from '@/lib/share-links';
import { friendlyError } from '@/lib/errors';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ProfileSkeleton } from '@/components/shimmer';
import { Button, CachedImage, ErrorState, useToast } from '@/components/ui';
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
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, loader: { marginTop: 30 }, empty: commonStyles.empty, content: { padding: 16, paddingBottom: 32 }, profileHeader: { alignItems: 'center', marginBottom: 16 }, avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.surface, justifyContent: 'center', alignItems: 'center', marginBottom: 8, overflow: 'hidden' }, avatarImage: { width: 64, height: 64 }, avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 20 }, userName: commonStyles.headerTitle, userRole: { color: colors.textSecondary, fontSize: 12, marginTop: 4, textAlign: 'center' }, userLoc: { color: colors.textMuted, fontSize: 11, marginTop: 4 }, bio: { color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 8 }, statsRow: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 10, padding: 12, marginBottom: 16 }, messageBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.accent, paddingVertical: 13, borderRadius: 9, marginBottom: 16, minHeight: 46 }, messageBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 14 }, messageBtnDisabled: { opacity: 0.65 }, statBox: { flex: 1, alignItems: 'center' }, statVal: { color: colors.accent, fontSize: 16, fontWeight: 'bold' }, statLabel: { color: colors.textMuted, fontSize: 11 }, breakdownCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16 }, breakdownTitle: { color: colors.text, fontWeight: 'bold', fontSize: 14, marginBottom: 8 }, row: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 }, rowLabel: { color: colors.textMuted, fontSize: 12 }, rowVal: { color: colors.text, fontSize: 12 }, sectionTitle: { color: colors.text, fontSize: 15, fontWeight: 'bold', marginVertical: 8 }, teamRow: { backgroundColor: colors.surface, borderRadius: 8, padding: 12, marginBottom: 8 }, review: { backgroundColor: colors.surface, borderRadius: 8, padding: 12, marginBottom: 8 } }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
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
    if (!refreshing) setLoading(true);
    setError(null);
    if (!isSupabaseConfigured || !id) { setProfile(null); setLoading(false); setRefreshing(false); return () => { active = false; }; }
    void (async () => {
      try {
        const [{ data, error }, followRes, voteRes] = await Promise.all([
          supabase.rpc('get_player_profile', { p_user_id: id }),
          supabase.rpc('get_follow_stats', { p_user_id: id }),
          supabase.rpc('get_favorite_vote_summary', { p_target_type: 'player', p_target_id: id }),
        ]);
        if (error) throw error;
        const value = data as PlayerProfile;
        if (!active) return;
        setProfile(value);
        if (!followRes.error && followRes.data) {
          setFollowStats(followRes.data as { followers_count: number; following_count: number; is_following: boolean });
        }
        if (!voteRes.error && voteRes.data) {
          setVoteSummary(voteRes.data as { avg_score: number | null; vote_count: number; my_score: number | null });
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
      Alert.alert(tx('Could not save vote', 'मत सुरक्षित गर्न सकिएन'), friendlyError(voteErr));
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
      Alert.alert(tx('Invalid fee', 'अमान्य शुल्क'), tx('Enter a valid NPR amount.', 'मान्य रु. रकम लेख्नुहोस्।'));
      return;
    }
    const cleanDate = hireDate.trim();
    if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      Alert.alert(tx('Invalid date', 'अमान्य मिति'), tx('Use YYYY-MM-DD format.', 'YYYY-MM-DD ढाँचा प्रयोग गर्नुहोस्।'));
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
      Alert.alert(tx('Could not send hire request', 'खेलाडी भाडा अनुरोध पठाउन सकिएन'), friendlyError(hireErr));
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
      Alert.alert(tx('Could not update follow', 'पछ्याउने अद्यावधिक गर्न सकिएन'), friendlyError(followErr));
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
    if (!isSupabaseConfigured) { Alert.alert(tx('Chats unavailable', 'च्याट अनुपलब्ध'), tx('Messaging is temporarily unavailable. Please try again later.', 'सन्देश आदानप्रदान अस्थायी रूपमा अनुपलब्ध छ। पछि फेरि प्रयास गर्नुहोस्।')); return; }
    setMessaging(true);
    try {
      const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id: profile.id });
      if (error) throw error;
      if (!data) throw new Error(tx('Please try again.', 'कृपया फेरि प्रयास गर्नुहोस्।'));
      navigation.navigate('MatchChat', { conversationId: data, title: profile.display_name });
    } catch (cause) {
      Alert.alert(tx('Could not open chat', 'च्याट खोल्न सकिएन'), friendlyError(cause));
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

  return <SafeAreaView style={styles.container}><View style={[styles.header, screenColumn]}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>{tx('Player', 'खेलाडी')}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Share athlete profile" onPress={() => void shareProfile()} disabled={!profile}><Ionicons name="share-social-outline" size={22} color={profile ? colors.accent : colors.textMuted} /></TouchableOpacity></View>
    {loading ? <ProfileSkeleton /> : !profile ? (
      <View style={{ padding: 16 }}>
        <ErrorState
          title={tx('Player profile unavailable', 'खेलाडी प्रोफाइल अनुपलब्ध')}
          message={error || tx('This player profile is private or could not be found.', 'यो खेलाडी प्रोफाइल निजी छ वा फेला परेन।')}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
        <Button label={tx('Go Back', 'पछाडि जानुहोस्')} variant="outline" size="sm" onPress={navigation.goBack} style={{ marginTop: 12 }} />
      </View>
    ) : <ScrollView contentContainerStyle={[styles.content, screenColumn]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setReloadNonce((n) => n + 1); }} tintColor={colors.accent} />}>
      <View style={styles.profileHeader}><View style={styles.avatar}>{avatarUrl ? <CachedImage source={avatarUrl} style={styles.avatarImage} /> : <Text style={styles.avatarText}>{profile.display_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</Text>}</View><Text style={styles.userName}>{profile.display_name}</Text><Text style={styles.userRole}>{profile.sports.map((item) => `${sportName(sports, item.sport_id)} · ${item.position ?? 'Player'} · ${item.skill}`).join('\n') || tx('Sports not added', 'खेलहरू थपिएका छैनन्')}</Text><Text style={styles.userLoc}>{profile.area ?? tx('Location not shared', 'स्थान साझा गरिएको छैन')}</Text>{profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}</View>
      <View style={styles.statsRow}><View style={styles.statBox}><Text style={styles.statVal}>{stats?.rating_avg == null ? '—' : Number(stats.rating_avg).toFixed(1)}</Text><Text style={styles.statLabel}>{tx('Rating', 'मूल्याङ्कन')}</Text></View><View style={styles.statBox}><Text style={styles.statVal}>{stats?.matches_played ?? 0}</Text><Text style={styles.statLabel}>{tx('Matches', 'खेलहरू')}</Text></View><View style={styles.statBox}><Text style={styles.statVal}>{followStats.followers_count}</Text><Text style={styles.statLabel}>{tx('Followers', 'अनुयायीहरू')}</Text></View><View style={styles.statBox}><Text style={styles.statVal}>{followStats.following_count}</Text><Text style={styles.statLabel}>{tx('Following', 'पछ्याइरहनुभएको')}</Text></View></View>
      {profile.is_me ? null : (
        <View style={{ gap: 8, marginBottom: 16 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              accessibilityRole="button"
              style={[
                styles.messageBtn,
                { flex: 1, marginBottom: 0 },
                followStats.is_following ? { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.accent } : null,
                followWorking && styles.messageBtnDisabled,
              ]}
              disabled={followWorking}
              onPress={() => void toggleFollow()}
            >
              <Ionicons
                name={followStats.is_following ? 'checkmark-outline' : 'person-add-outline'}
                size={18}
                color={followStats.is_following ? colors.accent : colors.onPrimary}
              />
              <Text style={[styles.messageBtnText, followStats.is_following ? { color: colors.accent } : null]}>
                {followStats.is_following ? tx('Following', 'पछ्याइरहनुभएको') : tx('Follow', 'पछ्याउनुहोस्')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.messageBtn, { flex: 1, marginBottom: 0 }, messaging && styles.messageBtnDisabled]}
              disabled={messaging}
              onPress={() => void openChat()}
            >
              {messaging ? <ActivityIndicator color={colors.onPrimary} /> : <><Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.onPrimary} /><Text style={styles.messageBtnText}>{tx('Message', 'सन्देश')}</Text></>}
            </TouchableOpacity>
          </View>
          {profile.can_rate ? (
            <TouchableOpacity accessibilityRole="button" style={[styles.messageBtn, { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.accent }]} onPress={() => navigation.navigate('MyMatches')}>
              <Ionicons name="star-outline" size={18} color={colors.accent} />
              <Text style={[styles.messageBtnText, { color: colors.accent }]}>{tx('Rate player from recent match', 'भर्खरको खेलबाट खेलाडी मूल्याङ्कन')}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.messageBtn, { marginBottom: 0, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.accent }]}
            onPress={() => void openHireModal()}
          >
            <Ionicons name="briefcase-outline" size={18} color={colors.accent} />
            <Text style={[styles.messageBtnText, { color: colors.accent }]}>{tx('Hire Player', 'खेलाडी भाडामा लिनुहोस्')}</Text>
          </TouchableOpacity>
          <View style={styles.breakdownCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <Text style={[styles.breakdownTitle, { marginBottom: 0 }]}>
                {tx('Rank your favorite player', 'मनपर्ने खेलाडीलाई श्रेणी दिनुहोस्')}
              </Text>
              <Text style={styles.rowLabel}>
                {voteSummary.avg_score != null
                  ? `${Number(voteSummary.avg_score).toFixed(1)}/5 (${voteSummary.vote_count})`
                  : tx('No votes yet', 'मत छैन')}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = (voteSummary.my_score ?? 0) >= star;
                return (
                  <TouchableOpacity
                    key={star}
                    accessibilityRole="button"
                    accessibilityLabel={tx(`Vote ${star} stars`, `${star} तारा मत दिनुहोस्`)}
                    disabled={voting}
                    onPress={() => void votePlayerFavorite(star)}
                    style={{ padding: 6, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Ionicons
                      name={filled ? 'star' : 'star-outline'}
                      size={28}
                      color={filled ? colors.warningAccent : colors.textMuted}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.messageBtn, { flex: 1, marginBottom: 0, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }]}
              onPress={() => navigation.navigate('ReportContent', { type: 'user', targetId: profile.id, targetName: profile.display_name })}
            >
              <Ionicons name="flag-outline" size={16} color={colors.textSecondary} />
              <Text style={[styles.messageBtnText, { color: colors.textSecondary, fontSize: 13 }]}>{tx('Report', 'रिपोर्ट')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.messageBtn, { flex: 1, marginBottom: 0, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.dangerBorder }]}
              onPress={() => {
                Alert.alert(
                  language === 'ne' ? `${profile.display_name} लाई ब्लक गर्ने?` : `Block ${profile.display_name}?`,
                  tx('Blocked users cannot message you, challenge your teams, or view your profile.', 'ब्लक गरिएका प्रयोगकर्ताहरूले तपाईंलाई सन्देश पठाउन, तपाईंको टोलीलाई चुनौती दिन वा प्रोफाइल हेर्न सक्दैनन्।'),
                  [
                    { text: tx('Cancel', 'रद्द गर्नुहोस्'), style: 'cancel' },
                    {
                      text: tx('Block', 'ब्लक'),
                      style: 'destructive',
                      onPress: () => {
                        void (async () => {
                          const { error: blockErr } = await supabase.rpc('block_user', { p_user_id: profile.id });
                          if (blockErr) {
                            Alert.alert(tx('Could not block user', 'प्रयोगकर्ता ब्लक गर्न सकिएन'), friendlyError(blockErr));
                            return;
                          }
                          Alert.alert(tx('User blocked', 'प्रयोगकर्ता ब्लक भयो'), language === 'ne' ? `${profile.display_name} लाई ब्लक गरिएको छ।` : `${profile.display_name} has been blocked.`);
                          navigation.goBack();
                        })();
                      },
                    },
                  ],
                );
              }}
            >
              <Ionicons name="ban-outline" size={16} color={colors.dangerSoft} />
              <Text style={[styles.messageBtnText, { color: colors.dangerSoft, fontSize: 13 }]}>{tx('Block', 'ब्लक')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      <View style={styles.breakdownCard}><Text style={styles.breakdownTitle}>{tx('Rating Breakdown', 'मूल्याङ्कन विवरण')}</Text>{[[tx('Skill', 'सीप'), stats?.skill_avg], [tx('Teamwork', 'टाेलीभाव'), stats?.teamwork_avg], [tx('Punctuality', 'समयपालन'), stats?.punctuality_avg], [tx('Sportsmanship', 'खेलमर्मता'), stats?.sportsmanship_avg]].map(([label, value]) => <View key={String(label)} style={styles.row}><Text style={styles.rowLabel}>{label}</Text><Text style={styles.rowVal}>{value == null ? '—' : Number(value).toFixed(1)}</Text></View>)}</View>
      {profile.teams.length ? <><Text style={styles.sectionTitle}>{tx('Teams', 'टोलीहरू')}</Text>{profile.teams.map((team) => <TouchableOpacity key={team.team_id} style={styles.teamRow} onPress={() => navigation.navigate('TeamProfileDetail', { id: team.team_id })}><Text style={styles.rowVal}>{team.name}</Text><Text style={styles.rowLabel}>{sportName(sports, team.sport_id)} · {teamRoleLabel(team.role)}</Text></TouchableOpacity>)}</> : null}
      {profile.reviews.length ? <><Text style={styles.sectionTitle}>{tx('Recent reviews', 'भर्खरका समीक्षाहरू')}</Text>{profile.reviews.map((review, index) => <View key={`${review.created_at}-${index}`} style={styles.review}><Text style={styles.rowVal}>{review.rater} · {review.stars}/5</Text>{review.comment ? <Text style={styles.rowLabel}>{review.comment}</Text> : null}</View>)}</> : null}
    </ScrollView>}
    <Modal visible={hireOpen} transparent animationType="slide" onRequestClose={() => setHireOpen(false)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
              {tx('Hire Player', 'खेलाडी अनुरोध')}
            </Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => setHireOpen(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          {myAdminTeams.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>{tx('Select team (optional)', 'टोली छान्नुहोस् (ऐच्छिक)')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {myAdminTeams.map((t) => {
                  const selected = hireTeamId === t.id;
                  return (
                    <TouchableOpacity
                      key={t.id}
                      onPress={() => setHireTeamId(t.id)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 16,
                        backgroundColor: selected ? colors.accent : colors.surfaceMuted,
                        borderWidth: 1,
                        borderColor: selected ? colors.accent : colors.border,
                      }}
                    >
                      <Text style={{ color: selected ? colors.onPrimary : colors.text, fontSize: 12, fontWeight: '700' }}>
                        {t.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
          <TextInput
            value={hireDate}
            onChangeText={setHireDate}
            placeholder={tx('Match date (YYYY-MM-DD, optional)', 'खेल मिति (YYYY-MM-DD, ऐच्छिक)')}
            placeholderTextColor={colors.textPlaceholder}
            style={{ backgroundColor: colors.surfaceMuted, color: colors.text, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }}
          />
          <TextInput
            value={hireFee}
            onChangeText={setHireFee}
            keyboardType="numeric"
            placeholder={tx('Offered fee in NPR (optional)', 'प्रस्तावित शुल्क रु. (ऐच्छिक)')}
            placeholderTextColor={colors.textPlaceholder}
            style={{ backgroundColor: colors.surfaceMuted, color: colors.text, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }}
          />
          <TextInput
            value={hireMessage}
            onChangeText={setHireMessage}
            multiline
            numberOfLines={3}
            placeholder={tx('Message, position needed, venue...', 'सन्देश, आवश्यक स्थान, मैदान...')}
            placeholderTextColor={colors.textPlaceholder}
            style={{ backgroundColor: colors.surfaceMuted, color: colors.text, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, minHeight: 74, textAlignVertical: 'top' }}
          />
          <Button
            block
            label={tx('Send Hire Request', 'अनुरोध पठाउनुहोस्')}
            loading={hiring}
            onPress={() => void submitHireRequest()}
          />
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}

