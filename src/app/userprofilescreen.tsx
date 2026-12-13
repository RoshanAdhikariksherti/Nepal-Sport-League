import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { screenColumn } from '@/lib/responsive';
import { supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { buildPlayerShareMessage } from '@/lib/share-links';
import { useSports, sportName } from '@/lib/sports';
import { friendlyError } from '@/lib/errors';
import { canManageTeam, hasTeamAdminRole, teamRoleLabel } from '@/lib/team-roles';
import { useTheme, useThemeColors } from '@/theme/theme-context';
import { Screen, Card, CardHead, Button, Avatar, IconTile, MetricCard, SectionTitle } from '@/components/ui';
import { ProfileSkeleton } from '@/components/shimmer';
import { normalizeNepalMobile } from '@/lib/phone';
import { useAuth } from '@/lib/auth';
import { whatsappFunctionUrl } from '@/lib/whatsapp-auth-client';
import { getMyBadgesRpc, type MyBadgesData } from '@/lib/rpc';

type ProfileData = { id?: string; display_name: string; avatar_path: string | null; bio: string | null };
type PlayerStats = { matches_played: number; wins: number; rating_avg: number | null; r_count: number; reliability_pct: number | null };
type PlayerSport = { sport: { name: string } | null; skill: string; position?: string | null };
type Team = { id: string; name: string; sport: string; role: string };
type MembershipRow = { team_id: string; role: string; teams: { name: string; sport_id: number } | { name: string; sport_id: number }[] };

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
    actionGrid: { flexDirection: 'row', gap: 8, marginBottom: 18 },
    ctaCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 14, gap: 10, marginBottom: 18 },
    actionTile: { flex: 1, minHeight: 46, backgroundColor: colors.surfaceMuted, borderRadius: 9, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
    actionPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
    actionLabel: { fontSize: 12, fontWeight: 'bold' },
    actionPrimaryLabel: { fontSize: 12, fontWeight: 'bold' },
    phoneCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
      marginBottom: 16,
      gap: 12,
    },
    phoneLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
    phoneIconWrapper: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    phoneLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
    phoneValue: { fontSize: 14, fontWeight: 'bold', marginTop: 2 },
    phoneRight: { alignItems: 'flex-end', gap: 6 },
    verifiedPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 10,
    },
    verifiedPillText: { fontSize: 11, fontWeight: '700' },
    verifyBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      alignItems: 'center',
    },
    verifyBtnText: { fontSize: 12, fontWeight: 'bold' },
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    modalBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.5)' },
    modalCard: {
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 20,
      paddingBottom: 36,
      maxHeight: '90%',
    },
    modalHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    modalTitle: { fontSize: 18, fontWeight: 'bold' },
    modalSub: { fontSize: 13, lineHeight: 18, marginBottom: 16 },
    modalFieldLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
    phoneInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 10,
      borderWidth: 1,
      paddingHorizontal: 12,
      marginBottom: 16,
      height: 48,
    },
    countryCode: { fontSize: 15, fontWeight: 'bold', marginRight: 8 },
    phoneInput: { flex: 1, fontSize: 15, height: '100%' },
    methodRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
    methodCard: {
      flex: 1,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1.5,
      alignItems: 'center',
      gap: 4,
    },
    methodCardActive: {},
    methodTitle: { fontSize: 13, fontWeight: '600' },
    methodDesc: { fontSize: 10, textAlign: 'center', lineHeight: 13 },
    otpInput: {
      height: 52,
      borderRadius: 10,
      borderWidth: 1.5,
      textAlign: 'center',
      fontSize: 24,
      letterSpacing: 8,
      fontWeight: 'bold',
      marginBottom: 16,
    },
    modalError: { fontSize: 12, marginBottom: 12, textAlign: 'center' },
    devHintBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      borderWidth: 1,
      padding: 10,
      borderRadius: 8,
      marginBottom: 12,
    },
    devHintText: { fontSize: 12, fontWeight: '600' },
    modalActionBtn: {
      height: 48,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 4,
    },
    modalActionBtnText: { fontSize: 14, fontWeight: 'bold' },
    modalBackBtn: { alignItems: 'center', paddingVertical: 12, marginTop: 4 },
    modalBackBtnText: { fontSize: 13, fontWeight: '600' },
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
    menuList: { marginBottom: 22, gap: 8 },
    menuRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border, padding: 12, borderRadius: 10, gap: 10 },
    teamName: { fontSize: 14, fontWeight: 'bold' },
    muted: { fontSize: 11, marginTop: 3 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    emptyTitle: { fontSize: 17, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 },
    emptySubtitle: { fontSize: 13, textAlign: 'center' },
  }), [colors]);

  const navigation = useAppNavigation();
  const adminState = usePlatformAdmin();
  const { sports: sportCatalog } = useSports();
  const sportCatalogRef = useRef(sportCatalog);
  useEffect(() => {
    sportCatalogRef.current = sportCatalog;
  }, [sportCatalog]);
  const { sendWhatsAppOTP } = useAuth();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [stats, setStats] = useState<PlayerStats>(emptyStats);
  const [sports, setSports] = useState<PlayerSport[]>([]);
  const [area, setArea] = useState('');
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [showAllTeams, setShowAllTeams] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [followCounts, setFollowCounts] = useState<{ followers: number; following: number }>({
    followers: 0,
    following: 0,
  });
  const hasLoadedProfile = useRef(false);

  // Phone number & verification state
  const [phone, setPhone] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [myBadges, setMyBadges] = useState<MyBadgesData | null>(null);
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [verificationMethod, setVerificationMethod] = useState<'sms' | 'whatsapp'>('sms');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [phoneWorking, setPhoneWorking] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    void retryCount;
    if (!hasLoadedProfile.current) setLoading(true);
    const load = async () => {
      setLoadError(null);
      try {
        const { data: auth, error: authError } = await supabase.auth.getSession();
        if (authError) throw authError;
        if (!active) return;
        const user = auth.session?.user ?? null;
        setSignedIn(Boolean(user));
        if (!user) {
          setProfile(null); setStats(emptyStats); setSports([]); setArea(''); setMyTeams([]);
          setPhone(''); setPhoneVerified(false);
          setLoading(false);
          hasLoadedProfile.current = true;
          return;
        }

        const rawPhone = user.phone || (user.user_metadata?.phone as string) || '';
        setPhone(rawPhone);
        setPhoneVerified(Boolean(user.phone_confirmed_at));

        const profilePromise = supabase.from('profiles').select('display_name, avatar_path, bio, phone_verified').eq('id', user.id).maybeSingle();
        const statsPromise = supabase.from('player_stats').select('matches_played, wins, rating_avg, r_count, reliability_pct').eq('user_id', user.id).maybeSingle();
        const sportsPromise = supabase.from('player_sports').select('skill, position, sport:sports(name)').eq('user_id', user.id);
        const areaPromise = supabase.from('profile_areas').select('area_label').eq('user_id', user.id).maybeSingle();
        const teamPromise = supabase.from('team_members').select('team_id, role, teams!inner(name, sport_id)').eq('user_id', user.id).order('joined_at');
        const phonesPromise = supabase.from('user_verified_phones').select('phone_e164').eq('user_id', user.id).limit(1);

        const profileResult = await profilePromise;
        if (!active) return;
        if (profileResult.error) throw profileResult.error;
        if (!profileResult.data) throw new Error('not_found');
        setProfile(profileResult.data as ProfileData);
        setLoading(false);
        hasLoadedProfile.current = true;
        if (profileResult.data.avatar_path) {
          void getImageUrl('avatars', profileResult.data.avatar_path)
            .then((url) => { if (active) setAvatarUrl(url); })
            .catch(() => { if (active) setAvatarUrl(null); });
        } else {
          setAvatarUrl(null);
        }

        const [statsResult, sportsResult, areaResult, teamResult, phonesResult] = await Promise.all([
          statsPromise, sportsPromise, areaPromise, teamPromise, phonesPromise,
        ]);
        if (!active) return;
        const queryError = statsResult.error ?? sportsResult.error ?? areaResult.error ?? teamResult.error;
        if (queryError) throw queryError;
        setMyTeams(((teamResult.data ?? []) as unknown as MembershipRow[]).map((row) => {
          const t = Array.isArray(row.teams) ? row.teams[0] : row.teams;
          return { id: row.team_id, name: t?.name ?? 'Team', sport: t ? sportName(sportCatalogRef.current, t.sport_id) : 'Unknown sport', role: row.role };
        }));
        setStats((statsResult.data as PlayerStats | null) ?? emptyStats);
        setSports((sportsResult.data as PlayerSport[] | null) ?? []);
        setArea(areaResult.data?.area_label ?? '');

        const isVerified = Boolean(
          user.phone_confirmed_at ||
          profileResult.data.phone_verified ||
          (phonesResult.data && phonesResult.data.length > 0)
        );
        setPhoneVerified(isVerified);
        if (phonesResult.data?.[0]?.phone_e164) {
          setPhone(phonesResult.data[0].phone_e164);
        }

        // Referral badges & follow counts (optional enhancements, never block the profile).
        void getMyBadgesRpc()
          .then(({ data: badgeData }) => { if (active && badgeData) setMyBadges(badgeData); })
          .catch(() => { /* badges optional */ });
        void supabase.rpc('get_follow_stats', { p_user_id: user.id }).then(({ data: fData }) => {
          if (active && fData && typeof fData === 'object') {
            const fc = fData as { followers_count?: number; following_count?: number };
            setFollowCounts({
              followers: Number(fc.followers_count ?? 0),
              following: Number(fc.following_count ?? 0),
            });
          }
        });
      } catch (cause) {
        if (active && !hasLoadedProfile.current) {
          setProfile(null); setStats(emptyStats); setSports([]); setArea(''); setLoadError(friendlyError(cause));
        }
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };
    void load();
    return () => { active = false; };
  }, [retryCount]));

  const displayName = profile?.display_name || 'Your profile';
  const isPlayer = sports.length > 0;
  const ratingStars = stats.rating_avg == null ? 0 : Math.max(0, Math.min(5, Math.round(Number(stats.rating_avg))));
  
  const shareProfile = async () => {
    try {
      await Share.share({
        message: buildPlayerShareMessage({
          userId: profile?.id,
          displayName,
          area: area || null,
          sportsSummary: sports
            .map((s) => `${s.sport?.name ?? 'Sport'}${s.position ? ` (${s.position})` : ''}`)
            .join(', '),
          matchesPlayed: stats.matches_played,
          ratingAvg: stats.rating_avg,
          teamsSummary: myTeams.map((t) => t.name).join(', '),
        }),
      });
    } catch {
      // The native share sheet can be dismissed without sharing.
    }
  };

  const handleOpenPhoneModal = () => {
    setPhoneInput(phone ? phone.replace(/^\+977/, '') : '');
    setVerificationMethod('sms');
    setPhoneOtp('');
    setOtpSent(false);
    setPhoneError(null);
    setDevOtpHint(null);
    setShowPhoneModal(true);
  };

  const handleSendPhoneOTP = async () => {
    setPhoneError(null);
    setDevOtpHint(null);
    const normalized = normalizeNepalMobile(phoneInput);
    if (!normalized) {
      setPhoneError('Please enter a valid Nepali mobile number (e.g. 98XXXXXXXX).');
      return;
    }
    setPhoneWorking(true);
    try {
      if (verificationMethod === 'sms') {
        const { error } = await supabase.auth.updateUser({ phone: normalized });
        if (error) throw error;
        setOtpSent(true);
      } else {
        const res = await sendWhatsAppOTP(normalized);
        if (!res.ok) {
          throw new Error(res.error || 'Failed to send WhatsApp verification code.');
        }
        setOtpSent(true);
        if (res.devOtp) {
          setDevOtpHint(`Dev Code: ${res.devOtp}`);
        }
      }
    } catch (err: any) {
      setPhoneError(friendlyError(err));
    } finally {
      setPhoneWorking(false);
    }
  };

  const handleVerifyPhoneOTP = async () => {
    setPhoneError(null);
    const normalized = normalizeNepalMobile(phoneInput);
    if (!normalized) {
      setPhoneError('Invalid phone number.');
      return;
    }
    const token = phoneOtp.trim();
    if (!/^\d{6}$/.test(token)) {
      setPhoneError('Please enter the 6-digit OTP code.');
      return;
    }
    setPhoneWorking(true);
    try {
      if (verificationMethod === 'sms') {
        const { error } = await supabase.auth.verifyOtp({
          phone: normalized,
          token,
          type: 'phone_change',
        });
        if (error) throw error;
      } else {
        const { data: sessionData } = await supabase.auth.getSession();
        const tokenHeader = sessionData?.session?.access_token ? `Bearer ${sessionData.session.access_token}` : '';
        const response = await fetch(
          whatsappFunctionUrl('verify-whatsapp-otp'),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
              Authorization: tokenHeader || `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
            },
            body: JSON.stringify({ phone: normalized, otp: token }),
          }
        );
        const data = await response.json();
        if (!response.ok || data.error) {
          throw new Error(data.error || 'WhatsApp verification failed.');
        }
      }

      setPhone(normalized);
      setPhoneVerified(true);
      setShowPhoneModal(false);
      Alert.alert('Phone Verified', `Your phone number ${normalized} has been successfully verified.`);
      setRetryCount((c) => c + 1);
    } catch (err: any) {
      setPhoneError(friendlyError(err));
    } finally {
      setPhoneWorking(false);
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
        <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.divider, justifyContent: 'space-between' }]}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Profile</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              onPress={() => navigation.navigate('AppNotifications')}
            >
              <Ionicons name="notifications-outline" size={22} color={colors.accent} />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => navigation.navigate('AppSettings')}
            >
              <Ionicons name="settings-outline" size={22} color={colors.accent} />
            </TouchableOpacity>
          </View>
        </View>
      }
    >
      <ScrollView
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setRetryCount((c) => c + 1);
            }}
            tintColor={colors.accent}
          />
        }
      >
        {/* Profile Header */}
        <View style={styles.profileHeader}>
          <Avatar name={displayName} size="lg" imageUrl={avatarUrl} sport={isPlayer} />
          <View style={styles.profileInfo}>
            <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={2}>{displayName}</Text>
            <Text style={[styles.profileLocation, { color: colors.textMuted }]}>
              {area || 'Location not added'} · {followCounts.followers} followers · {followCounts.following} following
            </Text>

            {/* Account Role Badge */}
            <View style={styles.badgeRow}>
              <View style={styles.roleBadge}>
                <Ionicons name={isPlayer ? 'shirt-outline' : 'person-circle-outline'} size={12} color={colors.accent} />
                <Text style={styles.roleBadgeText}>{isPlayer ? 'Player' : 'Community Member & Reviewer'}</Text>
              </View>
              {myBadges?.featured_profile_eligible ? (
                <View style={styles.roleBadge}>
                  <Ionicons name="star" size={12} color={colors.accent} />
                  <Text style={styles.roleBadgeText}>Featured eligible</Text>
                </View>
              ) : null}
              {myBadges?.badges?.some((b) => b.unlocked) ? (
                <View style={styles.roleBadge}>
                  <Ionicons name="medal-outline" size={12} color={colors.accent} />
                  <Text style={styles.roleBadgeText}>
                    {myBadges.badges.filter((b) => b.unlocked).length} badges
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Sports or Community description (maximum 2 sports shown in profile tab) */}
            <View style={styles.badgeRow}>
              {isPlayer ? (
                sports.slice(0, 2).map((item) => (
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

        {/* Phone Number & Verification Card */}
        <View style={styles.phoneCard}>
          <View style={styles.phoneLeft}>
            <View style={styles.phoneIconWrapper}>
              <Ionicons name="call-outline" size={18} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.phoneLabel}>Phone Number</Text>
              <Text style={[styles.phoneValue, { color: colors.text }]}>
                {phone || 'No phone number added'}
              </Text>
            </View>
          </View>
          <View style={styles.phoneRight}>
            <View style={[styles.verifiedPill, { backgroundColor: phoneVerified ? '#10B98120' : '#F59E0B20' }]}>
              <Ionicons
                name={phoneVerified ? 'checkmark-circle' : 'alert-circle'}
                size={13}
                color={phoneVerified ? '#10B981' : '#F59E0B'}
              />
              <Text style={[styles.verifiedPillText, { color: phoneVerified ? '#10B981' : '#F59E0B' }]}>
                {phoneVerified ? 'Verified' : 'Unverified'}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.verifyBtn, { backgroundColor: colors.accent }]}
              onPress={handleOpenPhoneModal}
              accessibilityRole="button"
              accessibilityLabel={phoneVerified ? 'Change phone number' : 'Verify phone number'}
            >
              <Text style={[styles.verifyBtnText, { color: colors.onPrimary }]}>
                {phoneVerified ? 'Change' : phone ? 'Verify' : 'Add Phone'}
              </Text>
            </TouchableOpacity>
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

          </>
        ) : null}

        {/* Your Teams */}
        <SectionTitle
          title="Your Teams"
          style={{ marginBottom: 12 }}
          actions={myTeams.length > 2 ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => setShowAllTeams((shown) => !shown)}>
              <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>
                {showAllTeams ? 'See less' : 'See more'}
              </Text>
            </TouchableOpacity>
          ) : undefined}
        />
        {myTeams.length > 0 ? (
          (showAllTeams ? myTeams : myTeams.slice(0, 2)).map((team) => {
            const isAdmin = hasTeamAdminRole(team.role);
            const canRunTeam = canManageTeam(team.role);
            return (
              <Card key={team.id} style={{ marginBottom: 12 }}>
                <CardHead
                  title={team.name}
                  subtitle={`${team.sport} · ${teamRoleLabel(team.role ?? 'player')}`}
                  actions={<Avatar name={team.name} size="sm" sport />}
                />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, marginTop: 12 }}>
                  <Button
                    label="Team Chat"
                    variant="primary"
                    size="sm"
                    onPress={() => navigation.navigate('MatchChat', { teamId: team.id, title: team.name })}
                    style={{ flex: 1, minWidth: 80 }}
                  />
                  <Button
                    label="Profile"
                    variant="soft"
                    size="sm"
                    onPress={() => navigation.navigate('TeamProfileDetail', { teamId: team.id })}
                    style={{ flex: 1, minWidth: 70 }}
                  />
                  <Button
                    label="Matches"
                    variant="soft"
                    size="sm"
                    onPress={() => navigation.navigate('TeamMatches', { teamId: team.id })}
                    style={{ flex: 1, minWidth: 70 }}
                  />
                  <Button
                    label="Roster"
                    variant="soft"
                    size="sm"
                    onPress={() => navigation.navigate('TeamPlayers', { teamId: team.id })}
                    style={{ flex: 1, minWidth: 70 }}
                  />

                  {/* Admin tools the backend grants this role (see lib/team-roles) */}
                  {isAdmin && (
                    <>
                      <Button
                        label="Requests"
                        variant="soft"
                        size="sm"
                        onPress={() => navigation.navigate('JoinRequests', { teamId: team.id })}
                        style={{ flex: 1, minWidth: 75 }}
                      />
                      <Button
                        label="Invite"
                        variant="soft"
                        size="sm"
                        onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}
                        style={{ flex: 1, minWidth: 65 }}
                      />
                      <Button
                        label="Open Spots"
                        variant="soft"
                        size="sm"
                        onPress={() => navigation.navigate('PostOpenSpots')}
                        style={{ flex: 1, minWidth: 85 }}
                      />
                    </>
                  )}
                  {canRunTeam && (
                    <Button
                      label="Manage"
                      variant="soft"
                      size="sm"
                      onPress={() => navigation.navigate('ManageTeamDetails', { id: team.id })}
                      style={{ flex: 1, minWidth: 70 }}
                    />
                  )}

                  <Button
                    label="Stats"
                    variant="soft"
                    size="sm"
                    onPress={() => navigation.navigate('TeamStatistics', { teamId: team.id })}
                    style={{ flex: 1, minWidth: 65 }}
                  />
                </View>
              </Card>
            );
          })
        ) : (
          <Card style={{ marginBottom: 16, padding: 16, alignItems: 'center' }}>
            <Ionicons name="shield-outline" size={36} color={colors.accent} style={{ marginBottom: 8 }} />
            <Text style={{ color: colors.text, fontSize: 16, fontWeight: 'bold', marginBottom: 4 }}>
              You haven&apos;t joined any team yet
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginBottom: 14 }}>
              Start your own club as captain or request to join an active team.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Create a Team" variant="primary" size="sm" onPress={() => navigation.navigate('CreateTeam')} />
              <Button label="Find Teams" variant="soft" size="sm" onPress={() => navigation.navigate('TeamManagement')} />
            </View>
          </Card>
        )}
        <View style={{ height: 10 }} />

        {/* More menu */}
        <SectionTitle title="More" titleColor={moreTextColor} style={{ marginBottom: 12 }} />
        <View style={styles.menuList}>
          {[
            { key: 'PlayerProfile', icon: 'shirt-outline', label: isPlayer ? 'Manage player profile' : 'Create player profile' },
            { key: 'EditUserProfile', icon: 'person-outline', label: 'Edit user profile' },
            { key: 'Results', icon: 'trophy-outline', label: 'Results' },
            { key: 'Achievements', icon: 'medal-outline', label: 'Achievements' },
            { key: 'PlayersDirectory', icon: 'people-outline', label: 'Players directory' },
            { key: 'Reviews', icon: 'chatbox-ellipses-outline', label: 'Reviews' },
            { key: 'BlockedUsers', icon: 'ban-outline', label: 'Blocked users' },
            { key: 'VerifyAccount', icon: 'shield-checkmark-outline', label: 'Verification status' },
            { key: 'AppSettings', icon: 'options-outline', label: 'Account & privacy' },
            ...(adminState === 'no' ? [] : [{ key: 'AdminDashboard', icon: 'construct-outline', label: 'Admin console' }]),
          ].map((item) => (
            <TouchableOpacity
              key={item.key}
              style={styles.menuRow}
              onPress={() => navigation.navigate(item.key as Parameters<typeof navigation.navigate>[0])}
            >
              <Ionicons name={item.icon as any} size={18} color={colors.accent} />
              <Text style={[styles.teamName, { flex: 1, color: moreTextColor }]}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.accent} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* Phone Verification Modal */}
      <Modal
        visible={showPhoneModal}
        transparent
        animationType="slide"
        onRequestClose={() => { if (!phoneWorking) setShowPhoneModal(false); }}
      >
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => { if (!phoneWorking) setShowPhoneModal(false); }}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeading}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {phoneVerified ? 'Update & Verify Phone' : 'Verify Phone Number'}
              </Text>
              <TouchableOpacity
                onPress={() => setShowPhoneModal(false)}
                disabled={phoneWorking}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {!otpSent ? (
                <>
                  <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                    Enter your Nepali phone number and choose your preferred verification method.
                  </Text>

                  <Text style={[styles.modalFieldLabel, { color: colors.textSecondary }]}>Phone Number</Text>
                  <View style={[styles.phoneInputRow, { borderColor: colors.border, backgroundColor: colors.backgroundDeep }]}>
                    <Text style={[styles.countryCode, { color: colors.textMuted }]}>+977</Text>
                    <TextInput
                      style={[styles.phoneInput, { color: colors.text }]}
                      value={phoneInput}
                      onChangeText={(val) => { setPhoneInput(val); setPhoneError(null); }}
                      placeholder="98XXXXXXXX"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="phone-pad"
                      maxLength={12}
                      editable={!phoneWorking}
                    />
                  </View>

                  <Text style={[styles.modalFieldLabel, { color: colors.textSecondary, marginTop: 14 }]}>
                    Verification Option
                  </Text>
                  <View style={styles.methodRow}>
                    <TouchableOpacity
                      style={[
                        styles.methodCard,
                        { borderColor: colors.border, backgroundColor: colors.backgroundDeep },
                        verificationMethod === 'sms' && [styles.methodCardActive, { borderColor: colors.accent, backgroundColor: colors.accentSoft }]
                      ]}
                      onPress={() => setVerificationMethod('sms')}
                      disabled={phoneWorking}
                    >
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={20}
                        color={verificationMethod === 'sms' ? colors.accent : colors.textMuted}
                      />
                      <Text style={[
                        styles.methodTitle,
                        { color: colors.text },
                        verificationMethod === 'sms' && { color: colors.accent, fontWeight: '700' }
                      ]}>
                        SMS OTP
                      </Text>
                      <Text style={[styles.methodDesc, { color: colors.textMuted }]}>
                        Receive 6-digit code via SMS text message
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.methodCard,
                        { borderColor: colors.border, backgroundColor: colors.backgroundDeep },
                        verificationMethod === 'whatsapp' && [styles.methodCardActive, { borderColor: '#25D366', backgroundColor: '#25D36615' }]
                      ]}
                      onPress={() => setVerificationMethod('whatsapp')}
                      disabled={phoneWorking}
                    >
                      <Ionicons
                        name="logo-whatsapp"
                        size={20}
                        color={verificationMethod === 'whatsapp' ? '#25D366' : colors.textMuted}
                      />
                      <Text style={[
                        styles.methodTitle,
                        { color: colors.text },
                        verificationMethod === 'whatsapp' && { color: '#25D366', fontWeight: '700' }
                      ]}>
                        WhatsApp
                      </Text>
                      <Text style={[styles.methodDesc, { color: colors.textMuted }]}>
                        Receive 6-digit code on WhatsApp
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {phoneError ? (
                    <Text style={[styles.modalError, { color: colors.danger }]}>{phoneError}</Text>
                  ) : null}

                  <TouchableOpacity
                    style={[styles.modalActionBtn, { backgroundColor: colors.accent }]}
                    onPress={handleSendPhoneOTP}
                    disabled={phoneWorking}
                  >
                    {phoneWorking ? (
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                    ) : (
                      <Text style={[styles.modalActionBtnText, { color: colors.onPrimary }]}>
                        Send Verification Code
                      </Text>
                    )}
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                    Enter the 6-digit code sent to {normalizeNepalMobile(phoneInput)} via {verificationMethod === 'sms' ? 'SMS' : 'WhatsApp'}.
                  </Text>

                  {devOtpHint ? (
                    <View style={[styles.devHintBox, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}>
                      <Ionicons name="information-circle-outline" size={16} color={colors.accent} />
                      <Text style={[styles.devHintText, { color: colors.accent }]}>{devOtpHint}</Text>
                    </View>
                  ) : null}

                  <Text style={[styles.modalFieldLabel, { color: colors.textSecondary }]}>6-Digit OTP Code</Text>
                  <TextInput
                    style={[styles.otpInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.backgroundDeep }]}
                    value={phoneOtp}
                    onChangeText={(val) => { setPhoneOtp(val); setPhoneError(null); }}
                    placeholder="123456"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={6}
                    editable={!phoneWorking}
                    autoFocus
                  />

                  {phoneError ? (
                    <Text style={[styles.modalError, { color: colors.danger }]}>{phoneError}</Text>
                  ) : null}

                  <TouchableOpacity
                    style={[styles.modalActionBtn, { backgroundColor: colors.accent }]}
                    onPress={handleVerifyPhoneOTP}
                    disabled={phoneWorking}
                  >
                    {phoneWorking ? (
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                    ) : (
                      <Text style={[styles.modalActionBtnText, { color: colors.onPrimary }]}>
                        Confirm & Verify Phone
                      </Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.modalBackBtn}
                    onPress={() => { setOtpSent(false); setPhoneError(null); }}
                    disabled={phoneWorking}
                  >
                    <Text style={[styles.modalBackBtnText, { color: colors.accent }]}>
                      ← Change number or method
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}
