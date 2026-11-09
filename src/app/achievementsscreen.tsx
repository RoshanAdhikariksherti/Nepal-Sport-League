import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Avatar, Segmented, Skeleton, Pill } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';

type ProfileShape = {
  display_name: string;
  avatar_path: string | null;
  area: string | null;
  stats?: {
    matches_played?: number | null;
    wins?: number | null;
    rating_avg?: number | null;
    r_count?: number | null;
    reliability_pct?: number | null;
  } | null;
  teams?: { team_id: string; name: string; role: string }[];
};

type Badge = {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  desc: string;
  unlocked: boolean;
};

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Unlocked', value: 'unlocked' },
  { label: 'Locked', value: 'locked' },
];

export default function AchievementsScreen() {
  const colors = useThemeColors();

  const styles = useMemo(() => StyleSheet.create({
    container: { paddingHorizontal: 16, paddingBottom: 32 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 14 },
    headName: { color: colors.text, fontSize: 16, fontWeight: '800' },
    headMeta: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
    progress: { marginBottom: 14 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
    badgeCard: { width: '48%', backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, alignItems: 'center', minHeight: 132 },
    badgeCardLocked: { opacity: 0.55, borderStyle: 'dashed' },
    badgeIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
    badgeIconLocked: { backgroundColor: colors.surfaceMuted },
    badgeTitle: { color: colors.text, fontSize: 13, fontWeight: '800', textAlign: 'center' },
    badgeDesc: { color: colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 4, lineHeight: 15.5 },
    badgeState: { marginTop: 8 },
  }), [colors]);

  const [profile, setProfile] = useState<ProfileShape | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    void (async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (auth.user) {
          const { data } = await supabase.rpc('get_player_profile', { p_user_id: auth.user.id });
          if (data && typeof data === 'object') setProfile(data as ProfileShape);
        }
      } catch {
        // Show static badges even if stats are unavailable
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const stats = profile?.stats ?? {};
  const teams = profile?.teams ?? [];
  const isCaptain = teams.some((team) => team.role === 'admin' || team.role === 'captain' || team.role === 'vice_captain');
  const rating = Number(stats.rating_avg ?? 0);
  const rCount = Number(stats.r_count ?? 0);

  const badges: Badge[] = [
    { key: 'debut', icon: 'football-outline', title: 'Debut', desc: 'Play your first match', unlocked: Number(stats.matches_played ?? 0) >= 1 },
    { key: 'winner', icon: 'trophy-outline', title: 'Winner', desc: 'Win a match with your team', unlocked: Number(stats.wins ?? 0) >= 1 },
    { key: 'streak', icon: 'flame-outline', title: 'Winning ways', desc: 'Win 5 matches', unlocked: Number(stats.wins ?? 0) >= 5 },
    { key: 'favorite', icon: 'star-outline', title: 'Fan favourite', desc: 'Hold a 4.0+ rating', unlocked: rating >= 4 && rCount > 0 },
    { key: 'reliable', icon: 'time-outline', title: 'Dependable', desc: 'Reach 90% reliability', unlocked: Number(stats.reliability_pct ?? 0) >= 90 },
    { key: 'captain', icon: 'shield-outline', title: 'Leader', desc: 'Team admin or vice-captain', unlocked: isCaptain },
    { key: 'squad', icon: 'people-outline', title: 'Squad player', desc: 'Join a team', unlocked: teams.length >= 1 },
    { key: 'mvp', icon: 'sparkles-outline', title: 'MVP', desc: '4.5+ rating from 5+ ratings', unlocked: rating >= 4.5 && rCount >= 5 },
  ];

  const unlockedCount = badges.filter((badge) => badge.unlocked).length;
  const visible = badges.filter((badge) =>
    filter === 'all' ? true : filter === 'unlocked' ? badge.unlocked : !badge.unlocked,
  );

  if (loading) {
    return (
      <Screen>
        <View style={styles.container}>
          <Skeleton lines={6} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.container}>
        <View style={{ paddingTop: 12, paddingBottom: 4 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: 'bold' }}>Achievements</Text>
        </View>

        <View style={styles.head}>
          <Avatar name={profile?.display_name ?? 'Player'} size="md" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headName} numberOfLines={1}>{profile?.display_name ?? 'Player'}</Text>
            <Text style={styles.headMeta} numberOfLines={1}>
              {profile?.area ?? 'Nepal'} · {Number(stats.matches_played ?? 0)} matches played
            </Text>
          </View>
          <Pill label={`${unlockedCount}/${badges.length}`} variant="success" />
        </View>

        <View style={styles.progress}>
          <Segmented options={FILTERS} value={filter} onChange={setFilter} />
        </View>

        <View style={styles.grid}>
          {visible.map((badge) => (
            <View
              key={badge.key}
              style={[styles.badgeCard, !badge.unlocked && styles.badgeCardLocked]}
            >
              <View style={[styles.badgeIcon, !badge.unlocked && styles.badgeIconLocked]}>
                <Ionicons
                  name={badge.unlocked ? badge.icon : 'lock-closed-outline'}
                  size={21}
                  color={badge.unlocked ? colors.primary : colors.textMuted}
                />
              </View>
              <Text style={styles.badgeTitle}>{badge.title}</Text>
              <Text style={styles.badgeDesc}>{badge.desc}</Text>
              <View style={styles.badgeState}>
                <Pill
                  label={badge.unlocked ? 'Unlocked' : 'Locked'}
                  variant={badge.unlocked ? 'success' : 'muted'}
                />
              </View>
            </View>
          ))}
        </View>
      </View>
    </Screen>
  );
}
