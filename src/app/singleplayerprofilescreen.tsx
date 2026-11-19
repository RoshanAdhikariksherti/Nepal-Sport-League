import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { useSports, sportName } from '@/lib/sports';
import { teamRoleLabel } from '@/lib/team-roles';
import { friendlyError } from '@/lib/errors';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ProfileSkeleton } from '@/components/shimmer';
import { CachedImage } from '@/components/ui';

type PlayerProfile = {
  id: string; display_name: string; avatar_path: string | null; bio: string | null; is_me: boolean; area: string | null; can_rate: boolean;
  sports: { sport_id: number; skill: string; position: string | null }[];
  stats: { matches_played: number; wins: number; losses: number; draws: number; rating_avg: number | null; reliability_pct: number | null; skill_avg: number | null; teamwork_avg: number | null; punctuality_avg: number | null; sportsmanship_avg: number | null } | null;
  teams: { team_id: string; name: string; sport_id: number; role: string; rating_avg: number | null }[];
  reviews: { rater: string; stars: number; comment: string; created_at: string }[];
};

export default function SinglePlayerProfileScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, loader: { marginTop: 30 }, empty: commonStyles.empty, content: { padding: 16, paddingBottom: 32 }, profileHeader: { alignItems: 'center', marginBottom: 16 }, avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.surface, justifyContent: 'center', alignItems: 'center', marginBottom: 8, overflow: 'hidden' }, avatarImage: { width: 64, height: 64 }, avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 20 }, userName: commonStyles.headerTitle, userRole: { color: colors.textSecondary, fontSize: 12, marginTop: 4, textAlign: 'center' }, userLoc: { color: colors.textMuted, fontSize: 11, marginTop: 4 }, bio: { color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 8 }, statsRow: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 10, padding: 12, marginBottom: 16 }, messageBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.accent, paddingVertical: 13, borderRadius: 9, marginBottom: 16, minHeight: 46 }, messageBtnText: { color: colors.background, fontWeight: 'bold', fontSize: 14 }, messageBtnDisabled: { opacity: 0.65 }, statBox: { flex: 1, alignItems: 'center' }, statVal: { color: colors.accent, fontSize: 16, fontWeight: 'bold' }, statLabel: { color: colors.textMuted, fontSize: 11 }, breakdownCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16 }, breakdownTitle: { color: colors.text, fontWeight: 'bold', fontSize: 14, marginBottom: 8 }, row: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 }, rowLabel: { color: colors.textMuted, fontSize: 12 }, rowVal: { color: colors.text, fontSize: 12 }, sectionTitle: { color: colors.text, fontSize: 15, fontWeight: 'bold', marginVertical: 8 }, teamRow: { backgroundColor: colors.surface, borderRadius: 8, padding: 12, marginBottom: 8 }, review: { backgroundColor: colors.surface, borderRadius: 8, padding: 12, marginBottom: 8 } }), [colors]);

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [messaging, setMessaging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    if (!isSupabaseConfigured || !id) { setProfile(null); setLoading(false); return () => { active = false; }; }
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('get_player_profile', { p_user_id: id });
        if (error) throw error;
        const value = data as PlayerProfile;
        if (!active) return;
        setProfile(value);
        setAvatarUrl(value.avatar_path ? await getImageUrl('avatars', value.avatar_path).catch(() => null) : null);
      } catch (err) { if (active) { setProfile(null); setError(friendlyError(err)); } }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [id]));

  const stats = profile?.stats;

  const openChat = async () => {
    if (!profile || messaging) return;
    if (!isSupabaseConfigured) { Alert.alert('Chats unavailable', 'Messaging is temporarily unavailable. Please try again later.'); return; }
    setMessaging(true);
    try {
      const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id: profile.id });
      if (error) throw error;
      if (!data) throw new Error('Please try again.');
      navigation.navigate('MatchChat', { conversationId: data, title: profile.display_name });
    } catch (cause) {
      Alert.alert('Could not open chat', friendlyError(cause));
    } finally {
      setMessaging(false);
    }
  };
  return <SafeAreaView style={styles.container}><View style={[styles.header, screenColumn]}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Player</Text><View style={{ width: 24 }} /></View>
    {loading ? <ProfileSkeleton /> : !profile ? <Text style={styles.empty}>{error || 'Player profile unavailable or private.'}</Text> : <ScrollView contentContainerStyle={[styles.content, screenColumn]}>
      <View style={styles.profileHeader}><View style={styles.avatar}>{avatarUrl ? <CachedImage source={avatarUrl} style={styles.avatarImage} /> : <Text style={styles.avatarText}>{profile.display_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</Text>}</View><Text style={styles.userName}>{profile.display_name}</Text><Text style={styles.userRole}>{profile.sports.map((item) => `${sportName(sports, item.sport_id)} · ${item.position ?? 'Player'} · ${item.skill}`).join('\n') || 'Sports not added'}</Text><Text style={styles.userLoc}>{profile.area ?? 'Location not shared'}</Text>{profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}</View>
      <View style={styles.statsRow}><View style={styles.statBox}><Text style={styles.statVal}>{stats?.rating_avg == null ? '—' : Number(stats.rating_avg).toFixed(1)}</Text><Text style={styles.statLabel}>Rating</Text></View><View style={styles.statBox}><Text style={styles.statVal}>{stats?.matches_played ?? 0}</Text><Text style={styles.statLabel}>Matches</Text></View><View style={styles.statBox}><Text style={styles.statVal}>{stats?.reliability_pct == null ? '—' : `${Math.round(Number(stats.reliability_pct))}%`}</Text><Text style={styles.statLabel}>Reliable</Text></View></View>
      {profile.is_me ? null : (
        <View style={{ gap: 8, marginBottom: 16 }}>
          <TouchableOpacity accessibilityRole="button" style={[styles.messageBtn, messaging && styles.messageBtnDisabled]} disabled={messaging} onPress={() => void openChat()}>
            {messaging ? <ActivityIndicator color={colors.background} /> : <><Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.background} /><Text style={styles.messageBtnText}>Message player</Text></>}
          </TouchableOpacity>
          {profile.can_rate ? (
            <TouchableOpacity accessibilityRole="button" style={[styles.messageBtn, { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.accent }]} onPress={() => navigation.navigate('MyMatches')}>
              <Ionicons name="star-outline" size={18} color={colors.accent} />
              <Text style={[styles.messageBtnText, { color: colors.accent }]}>Rate player from recent match</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
      <View style={styles.breakdownCard}><Text style={styles.breakdownTitle}>Rating breakdown</Text>{[['Skill', stats?.skill_avg], ['Teamwork', stats?.teamwork_avg], ['Punctuality', stats?.punctuality_avg], ['Sportsmanship', stats?.sportsmanship_avg]].map(([label, value]) => <View key={String(label)} style={styles.row}><Text style={styles.rowLabel}>{label}</Text><Text style={styles.rowVal}>{value == null ? '—' : Number(value).toFixed(1)}</Text></View>)}</View>
      {profile.teams.length ? <><Text style={styles.sectionTitle}>Teams</Text>{profile.teams.map((team) => <TouchableOpacity key={team.team_id} style={styles.teamRow} onPress={() => navigation.navigate('TeamProfileDetail', { id: team.team_id })}><Text style={styles.rowVal}>{team.name}</Text><Text style={styles.rowLabel}>{sportName(sports, team.sport_id)} · {teamRoleLabel(team.role)}</Text></TouchableOpacity>)}</> : null}
      {profile.reviews.length ? <><Text style={styles.sectionTitle}>Recent reviews</Text>{profile.reviews.map((review, index) => <View key={`${review.created_at}-${index}`} style={styles.review}><Text style={styles.rowVal}>{review.rater} · {review.stars}/5</Text>{review.comment ? <Text style={styles.rowLabel}>{review.comment}</Text> : null}</View>)}</> : null}
    </ScrollView>}
  </SafeAreaView>;
}

