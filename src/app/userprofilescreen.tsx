import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useMemo, useState } from 'react';
import { Share, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { screenColumn } from '@/lib/responsive';
import { supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { useSports, sportName } from '@/lib/sports';
import { friendlyError } from '@/lib/errors';
import { useTheme, useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, Avatar, IconTile, MetricCard, SectionTitle, useToast } from '@/components/ui';
import { ProfileSkeleton } from '@/components/shimmer';

type ProfileData = { display_name: string; avatar_path: string | null; bio: string | null };
type PlayerStats = { matches_played: number; wins: number; rating_avg: number | null; r_count: number; reliability_pct: number | null };
type PlayerSport = { sport: { name: string } | null; skill: string; position?: string | null };
type Team = { id: string; name: string; sport: string };

const emptyStats: PlayerStats = { matches_played: 0, wins: 0, rating_avg: null, r_count: 0, reliability_pct: null };

export default function UserProfileScreen() {
  const colors = useThemeColors();
  const { name: themeName } = useTheme();
  // More section text follows the active theme accent (orange → orange,
  // blue → blue, …). The white theme keeps its default colors as-is.
  const moreTextColor = themeName === 'white' ? undefined : colors.accent;
  const styles = useMemo(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.backgroundDeep },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
    headerTitle: { fontSize: 20, fontWeight: 'bold' },
    content: { padding: 16, paddingBottom: 40, flexGrow: 1 },
    profileHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 16, gap: 14 },
    profileInfo: { flex: 1, gap: 4 },
    profileName: { fontSize: 20, fontWeight: 'bold' },
    profileLocation: { fontSize: 13 },
    bioText: { fontSize: 13, lineHeight: 18, marginTop: 4 },
    badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
    roleBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.accentSoft,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 12,
      alignSelf: 'flex-start',
    },
    roleBadgeText: { fontSize: 11, fontWeight: '700', color: colors.accent },
    sportBadge: { backgroundColor: colors.surface, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 14, maxWidth: '100%' },
    sportBadgeText: { fontSize: 11, textTransform: 'capitalize' },
    actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
    ctaCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 14, gap: 10, marginBottom: 18 },
    actionTile: { width: '48%', minHeight: 46, backgroundColor: colors.surfaceMuted, borderRadius: 9, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
    actionPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
    actionLabel: { fontSize: 12, fontWeight: 'bold' },
    actionPrimaryLabel: { fontSize: 12, fontWeight: 'bold' },
    communityCard: { backgroundColor: colors.surface, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 18 },
    communityCardTitle: { fontSize: 14, fontWeight: 'bold' },
    communityCardDesc: { fontSize: 12, lineHeight: 18, marginTop: 4 },
    communityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
    communityTile: { width: '48%', minHeight: 44, backgroundColor: colors.surfaceMuted, borderRadius: 8, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
    communityTileText: { fontSize: 11, fontWeight: '600' },
    statsGrid: { flexDirection: 'row', gap: 8, marginBottom: 22 },
    ratingTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    ratingNumber: { fontSize: 36, fontWeight: 'bold' },
    ratingContent: { flex: 1, marginLeft: 12, gap: 4 },
    teamCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceMuted, padding: 12, borderRadius: 10, gap: 10 },
    menuList: { marginBottom: 22, gap: 8 },
    menuRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border, padding: 12, borderRadius: 10, gap: 10 },
    teamContent: { flex: 1 },
    teamName: { fontSize: 14, fontWeight: 'bold' },
    muted: { fontSize: 11, marginTop: 3 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    emptyTitle: { fontSize: 17, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 },
    emptySubtitle: { fontSize: 13, textAlign: 'center' },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const adminState = usePlatformAdmin();
  const { sports: sportCatalog } = useSports();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [stats, setStats] = useState<PlayerStats>(emptyStats);
  const [sports, setSports] = useState<PlayerSport[]>([]);
  const [area, setArea] = useState('');
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (retryCount > 0) setLoading(true);
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!active) return;
        const user = auth.user;
        setSignedIn(Boolean(user));
        if (!user) {
          setProfile(null); setStats(emptyStats); setSports([]); setArea(''); setTeam(null);
          return;
        }
        const [profileResult, statsResult, sportsResult, areaResult, teamResult] = await Promise.all([
          supabase.from('profiles').select('display_name, avatar_path, bio').eq('id', user.id).maybeSingle(),
          supabase.from('player_stats').select('matches_played, wins, rating_avg, r_count, reliability_pct').eq('user_id', user.id).maybeSingle(),
          supabase.from('player_sports').select('skill, position, sport:sports(name)').eq('user_id', user.id),
          supabase.from('profile_areas').select('area_label').eq('user_id', user.id).maybeSingle(),
          supabase.from('team_members').select('team_id, teams!inner(name, sport_id)').eq('user_id', user.id).order('joined_at').limit(1).maybeSingle(),
        ]);
        if (!active) return;
        const queryError = profileResult.error ?? statsResult.error ?? sportsResult.error ?? areaResult.error ?? teamResult.error;
        if (queryError) throw queryError;
        if (!profileResult.data) throw new Error('not_found');
        const membership = teamResult.data as { team_id: string; teams: { name: string; sport_id: number } } | null;
        setTeam(membership ? { id: membership.team_id, name: membership.teams.name, sport: sportName(sportCatalog, membership.teams.sport_id) } : null);
        setProfile(profileResult.data as ProfileData | null);
        setAvatarUrl(profileResult.data?.avatar_path ? await getImageUrl('avatars', profileResult.data.avatar_path).catch(() => null) : null);
        setStats((statsResult.data as PlayerStats | null) ?? emptyStats);
        setSports((sportsResult.data as PlayerSport[] | null) ?? []);
        setArea(areaResult.data?.area_label ?? '');
      } catch (cause) {
        if (active) { setProfile(null); setStats(emptyStats); setSports([]); setArea(''); setLoadError(friendlyError(cause)); }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [retryCount, sportCatalog]));

  const displayName = profile?.display_name || 'Your profile';
  const isPlayer = sports.length > 0;
  const ratingStars = stats.rating_avg == null ? 0 : Math.max(0, Math.min(5, Math.round(Number(stats.rating_avg))));
  
  const shareProfile = async () => {
    try {
      await Share.share({ message: `${displayName}${area ? ` · ${area}` : ''} — Nepal Sport League` });
    } catch {
      // The native share sheet can be dismissed without sharing.
    }
  };

  if (loading) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ProfileSkeleton />
        </View>
      </SafeAreaView>
    );
  }

  if (!signedIn) {
    return (
      <Screen
        header={<View style={[styles.header, { backgroundColor: colors.background }]}><Text style={[styles.headerTitle, { color: colors.text }]}>Profile</Text></View>}
      >
        <ScrollView contentContainerStyle={[styles.content, screenColumn]} showsVerticalScrollIndicator={false}>
          <View style={styles.emptyState}>
            <View style={{ width: 84, height: 84, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="person-outline" size={40} color={colors.accent} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Sign in to view your profile</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>Your player details, match record, and teams will appear here.</Text>
            <Button label="Log In" variant="primary" size="lg" block onPress={() => navigation.navigate('Login')} style={{ marginTop: 24 }} />
          </View>
        </ScrollView>
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen
        header={<View style={[styles.header, { backgroundColor: colors.background }]}><Text style={[styles.headerTitle, { color: colors.text }]}>Profile</Text></View>}
      >
        <ScrollView contentContainerStyle={[styles.content, screenColumn]} showsVerticalScrollIndicator={false}>
          <View style={styles.emptyState}>
            <Ionicons name="alert-circle-outline" size={48} color={colors.danger} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Profile unavailable</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>{loadError}</Text>
            <Button label="Try Again" variant="outline" size="lg" block onPress={() => setRetryCount((count) => count + 1)} style={{ marginTop: 24 }} />
          </View>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.divider }]}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Profile</Text>
        </View>
      }
    >
      <ScrollView contentContainerStyle={[styles.content, screenColumn]} showsVerticalScrollIndicator={false}>
        {/* Profile Header */}
        <View style={styles.profileHeader}>
          <Avatar name={displayName} size="lg" imageUrl={avatarUrl} sport={isPlayer} />
          <View style={styles.profileInfo}>
            <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={2}>{displayName}</Text>
            <Text style={[styles.profileLocation, { color: colors.textMuted }]}>{area || 'Location not added'}</Text>

            {/* Account Role Badge */}
            <View style={styles.badgeRow}>
              <View style={styles.roleBadge}>
                <Ionicons name={isPlayer ? 'shirt-outline' : 'person-circle-outline'} size={12} color={colors.accent} />
                <Text style={styles.roleBadgeText}>{isPlayer ? 'Player' : 'Community Member & Reviewer'}</Text>
              </View>
            </View>

            {/* Sports or Community description */}
            <View style={styles.badgeRow}>
              {isPlayer ? (
                sports.map((item) => (
                  <View key={item.sport?.name ?? item.skill} style={styles.sportBadge}>
                    <Text style={[styles.sportBadgeText, { color: colors.textSecondary }]}>
                      {item.sport?.name ?? 'Sport'}{item.position ? ` (${item.position})` : ''} · {item.skill}
                    </Text>
                  </View>
                ))
              ) : null}
            </View>

            {profile?.bio ? (
              <Text style={[styles.bioText, { color: colors.textSecondary }]} numberOfLines={3}>
                {profile.bio}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Player Profile CTA Card: Distinct card for Player Profile management */}
        <TouchableOpacity
          style={[styles.ctaCard, { backgroundColor: colors.accentSoft, borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel={isPlayer ? 'Manage player profile' : 'Create player profile'}
          onPress={() => navigation.navigate('PlayerProfile', isPlayer ? undefined : { mode: 'create' })}
        >
          <IconTile icon="shirt" size="md" color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.teamName, { color: colors.text }]}>
              {isPlayer ? 'Player Profile' : 'Create Player Profile'}
            </Text>
            <Text style={[styles.muted, { color: colors.textMuted }]} numberOfLines={2}>
              {isPlayer
                ? `${sports.length} sport${sports.length > 1 ? 's' : ''} configured · Tap to update skill levels or positions.`
                : 'Are you an athlete? Add your sports, positions, and skill level to join team rosters.'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.accent} />
        </TouchableOpacity>

        {/* Primary Action Buttons */}
        <View style={styles.actionGrid}>
          <TouchableOpacity style={styles.actionTile} onPress={() => navigation.navigate('EditUserProfile')}>
            <Ionicons name="create-outline" size={20} color={colors.accent} />
            <Text style={[styles.actionLabel, { color: colors.text }]}>Edit profile</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionTile}
            onPress={() => navigation.navigate('PlayerProfile', isPlayer ? undefined : { mode: 'create' })}
          >
            <Ionicons name="shirt-outline" size={20} color={colors.accent} />
            <Text style={[styles.actionLabel, { color: colors.text }]}>
              {isPlayer ? 'Player sports' : 'Become player'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionTile, styles.actionPrimary]} onPress={() => void shareProfile()}>
            <Ionicons name="share-social-outline" size={20} color={colors.onPrimary} />
            <Text style={[styles.actionPrimaryLabel, { color: colors.onPrimary }]}>Share profile</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionTile} onPress={() => navigation.navigate('AppSettings')}>
            <Ionicons name="settings-outline" size={20} color={colors.accent} />
            <Text style={[styles.actionLabel, { color: colors.text }]}>Settings</Text>
          </TouchableOpacity>
        </View>

        {/* If user is NOT a player, show Community Reviewer & Explorer Hub */}
        {!isPlayer && stats.matches_played === 0 ? (
          <View style={styles.communityCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="star-outline" size={18} color={colors.warningAccent} />
              <Text style={[styles.communityCardTitle, { color: colors.text }]}>Community & Reviews Hub</Text>
            </View>
            <Text style={[styles.communityCardDesc, { color: colors.textMuted }]}>
              As a community reviewer and sports enthusiast, you can explore clubs, follow match action, book sports grounds, and rate players, teams, and venues you experience.
            </Text>
            <View style={styles.communityGrid}>
              <TouchableOpacity style={styles.communityTile} onPress={() => navigation.navigate('FindTeam')}>
                <Ionicons name="shield-outline" size={16} color={colors.accent} />
                <Text style={[styles.communityTileText, { color: colors.text }]}>Browse Teams</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.communityTile} onPress={() => navigation.navigate('FindVenue')}>
                <Ionicons name="location-outline" size={16} color={colors.accent} />
                <Text style={[styles.communityTileText, { color: colors.text }]}>Book Grounds</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.communityTile} onPress={() => navigation.navigate('PlayersDirectory')}>
                <Ionicons name="people-outline" size={16} color={colors.accent} />
                <Text style={[styles.communityTileText, { color: colors.text }]}>Player Directory</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.communityTile} onPress={() => navigation.navigate('FindTournament')}>
                <Ionicons name="trophy-outline" size={16} color={colors.accent} />
                <Text style={[styles.communityTileText, { color: colors.text }]}>Tournaments</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* If user IS a player or has matches, show player performance and rating */}
        {isPlayer || stats.matches_played > 0 ? (
          <>
            {/* Stats */}
            <SectionTitle title="Player Record" style={{ marginBottom: 12 }} />
            <View style={styles.statsGrid}>
              <MetricCard value={String(stats.matches_played)} label="Matches" style={{ flex: 1 }} />
              <MetricCard value={String(stats.wins)} label="Wins" style={{ flex: 1 }} />
              <MetricCard value={stats.reliability_pct == null ? '—' : `${Math.round(Number(stats.reliability_pct))}%`} label="Reliability" style={{ flex: 1 }} />
            </View>

            {/* Rating */}
            <SectionTitle title="Player rating" style={{ marginBottom: 12 }} />
            <Card style={{ marginBottom: 16 }}>
              <View style={styles.ratingTop}>
                <Text style={[styles.ratingNumber, { color: colors.text }]}>
                  {stats.rating_avg == null ? '—' : Number(stats.rating_avg).toFixed(1)}
                </Text>
                <View style={styles.ratingContent}>
                  <View style={{ flexDirection: 'row', gap: 2, marginVertical: 4 }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Ionicons key={star} name={star <= ratingStars ? 'star' : 'star-outline'} size={14} color={colors.warningAccent} />
                    ))}
                  </View>
                  <Text style={[styles.muted, { color: colors.textMuted }]}>
                    {stats.rating_avg == null
                      ? 'No ratings yet'
                      : `${stats.r_count} rating${stats.r_count === 1 ? '' : 's'} · Average teammate & opponent score`}
                  </Text>
                </View>
              </View>
              <Text style={[styles.muted, { color: colors.textMuted, fontSize: 11, marginTop: 12 }]}>
                Ratings update after players submit post-match reviews.
              </Text>
            </Card>

            {/* Team */}
            <SectionTitle title="My team" style={{ marginBottom: 12 }} />
            {team ? (
              <TouchableOpacity style={styles.teamCard} onPress={() => navigation.navigate('TeamProfileDetail', { id: team.id })}>
                <IconTile icon="people" size="md" color={colors.accent} />
                <View style={styles.teamContent}>
                  <Text style={[styles.teamName, { color: colors.text }]}>{team.name}</Text>
                  <Text style={[styles.muted, { color: colors.textMuted }]}>{team.sport} · Your team</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.accent} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.teamCard} onPress={() => navigation.navigate('TeamManagement')}>
                <IconTile icon="add" size="md" color={colors.accent} />
                <View style={styles.teamContent}>
                  <Text style={[styles.teamName, { color: colors.text }]}>Find or create a team</Text>
                  <Text style={[styles.muted, { color: colors.textMuted }]}>Explore teams looking for players</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.accent} />
              </TouchableOpacity>
            )}
          </>
        ) : null}

        {/* More menu */}
        <SectionTitle title="More" titleColor={moreTextColor} style={{ marginBottom: 12 }} />
        <View style={styles.menuList}>
          {[
            { key: 'PlayerProfile', icon: 'shirt-outline', label: isPlayer ? 'Manage player profile' : 'Create player profile' },
            { key: 'EditUserProfile', icon: 'person-outline', label: 'Edit user profile' },
            { key: 'MyTeams', icon: 'albums-outline', label: 'My teams' },
            { key: 'Fixtures', icon: 'calendar-outline', label: 'My Matches' },
            { key: 'Results', icon: 'trophy-outline', label: 'Results' },
            { key: 'Bracket', icon: 'git-branch-outline', label: 'Tournament bracket', warning: 'Select a league first' },
            { key: 'Achievements', icon: 'medal-outline', label: 'Achievements', warning: 'Coming soon' },
            { key: 'Reviews', icon: 'chatbox-ellipses-outline', label: 'Reviews' },
            { key: 'Leaderboard', icon: 'podium-outline', label: 'Leaderboard' },
            { key: 'LiveScores', icon: 'radio-outline', label: 'Live scores' },
            { key: 'Calendar', icon: 'today-outline', label: 'Calendar' },
            { key: 'VerifyAccount', icon: 'shield-checkmark-outline', label: 'Verification status', warning: 'Verification is being updated' },
            { key: 'SettingsDashboard', icon: 'options-outline', label: 'Account & privacy' },
            ...(adminState === 'no' ? [] : [{ key: 'AdminDashboard', icon: 'construct-outline', label: 'Admin console' }]),
          ].map((item) => (
            <TouchableOpacity
              key={item.key}
              style={styles.menuRow}
              onPress={() => {
                if (item.warning) {
                  toast.info(item.warning);
                }
                navigation.navigate(item.key as Parameters<typeof navigation.navigate>[0]);
              }}
            >
              <Ionicons name={item.icon as any} size={18} color={colors.accent} />
              <Text style={[styles.teamName, { flex: 1, color: moreTextColor }]}>{item.label}</Text>
              {item.warning && (
                <Ionicons name="alert-circle-outline" size={16} color={colors.warning} />
              )}
              <Ionicons name="chevron-forward" size={16} color={colors.accent} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
