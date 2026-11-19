import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Team = { id: string; name: string; sport: string };

export default function ShareTeamSheetScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.backgroundDeep },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  backButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  headerTitle: commonStyles.headerTitle,
  content: { flexGrow: 1, justifyContent: 'flex-end', padding: 16, paddingTop: 28 },
  teamCard: { backgroundColor: colors.surface, borderRadius: 16, padding: 18, marginBottom: 14 },
  teamHeader: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.accent, fontWeight: '900', fontSize: 15 },
  teamCopy: { flex: 1, marginLeft: 12 },
  teamName: { color: colors.text, fontSize: 17, fontWeight: 'bold' },
  teamSport: { color: colors.accent, fontSize: 12, marginTop: 3 },
  teamDescription: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 14 },
  emptyTeam: { alignItems: 'center', paddingVertical: 10 },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
  emptyText: { color: colors.textMuted, fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 6, maxWidth: 260 },
  createButton: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, marginTop: 16 },
  createButtonText: { color: colors.background, fontSize: 12, fontWeight: 'bold' },
  sharePanel: { backgroundColor: colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18 },
  panelTitle: { color: colors.text, fontSize: 17, fontWeight: 'bold' },
  panelSubtitle: { color: colors.textMuted, fontSize: 12, marginTop: 4, marginBottom: 16 },
  shareButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, backgroundColor: colors.accent },
  shareButtonText: { color: colors.background, fontSize: 14, fontWeight: 'bold' },
  linkLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', marginTop: 18, marginBottom: 8 },
  linkBox: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface, borderRadius: 9, paddingHorizontal: 12 },
  linkUrl: { flex: 1, color: colors.text, fontSize: 12 },
  copyButton: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  feedback: { color: colors.accent, fontSize: 12, marginTop: 8 },
  cancelButton: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
}), [colors]);

  const navigation = useAppNavigation();
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const { sports } = useSports();
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      setLoading(true);
      if (!isSupabaseConfigured) {
        setTeam(null);
        setLoading(false);
        return () => { isActive = false; };
      }
      supabase.auth.getUser()
        .then(async ({ data, error }) => {
          if (error) throw error;
          if (!data.user) { if (isActive) setTeam(null); return; }
          if (teamId) {
            const { data: selectedTeam, error: teamError } = await supabase
              .from('teams')
              .select('id, name, sport_id')
              .eq('id', teamId)
              .maybeSingle();
            if (teamError) throw teamError;
            if (isActive) setTeam(selectedTeam ? { id: selectedTeam.id, name: selectedTeam.name, sport: sportName(sports, selectedTeam.sport_id) } : null);
            return;
          }
          const { data: membership, error: membershipError } = await supabase
            .from('team_members')
            .select('team_id, teams!inner(name, sport_id)')
            .eq('user_id', data.user.id)
            .order('joined_at')
            .limit(1)
            .maybeSingle();
          if (membershipError) throw membershipError;
          const row = membership as { team_id: string; teams: { name: string; sport_id: number } } | null;
          if (isActive) setTeam(row ? { id: row.team_id, name: row.teams.name, sport: sportName(sports, row.teams.sport_id) } : null);
        })
        .catch(() => {
          if (isActive) setTeam(null);
        })
        .finally(() => {
          if (isActive) setLoading(false);
        });

      return () => {
        isActive = false;
      };
    }, [sports, teamId]),
  );

  const teamUrl = useMemo(() => {
    if (!team?.id) return '';
    return Linking.createURL('/teamprofiledetailscreen', { queryParams: { id: team.id } });
  }, [team]);
  const initials = team?.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') ?? '';

  const copyTeamLink = async () => {
    if (!teamUrl) return;
    try {
      const copied = await Clipboard.setStringAsync(teamUrl);
      setFeedback(copied ? 'Team link copied.' : 'Could not copy the link. Try sharing it instead.');
    } catch {
      setFeedback('Could not copy the link. Try sharing it instead.');
    }
  };

  const shareTeam = async () => {
    if (!team || !teamUrl) return;
    setFeedback('');
    try {
      await Share.share(
        {
          title: `${team.name} on Nepal Sport League`,
          message: `Check out ${team.name} (${team.sport}) on Nepal Sport League: ${teamUrl}`,
          url: teamUrl,
        },
        { dialogTitle: `Share ${team.name}` },
      );
    } catch {
      setFeedback('Could not open the share menu. Please try again.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={23} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Share team</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, formColumn]} showsVerticalScrollIndicator={false}>
        <View style={styles.teamCard}>
          {loading ? (
            <ListSkeleton rows={3} />
          ) : team ? (
            <>
              <View style={styles.teamHeader}>
                <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>
                <View style={styles.teamCopy}>
                  <Text style={styles.teamName}>{team.name}</Text>
                  <Text style={styles.teamSport}>{team.sport} team</Text>
                </View>
                <Ionicons name="shield-checkmark-outline" size={22} color={colors.accent} />
              </View>
              <Text style={styles.teamDescription}>Invite friends to view your team profile on Nepal Sport League.</Text>
            </>
          ) : (
            <View style={styles.emptyTeam}>
              <View style={styles.emptyIcon}><Ionicons name="people-outline" size={24} color={colors.accent} /></View>
              <Text style={styles.emptyTitle}>No team to share yet</Text>
              <Text style={styles.emptyText}>Create a team first, then share its profile with your friends.</Text>
              <TouchableOpacity style={styles.createButton} onPress={() => navigation.navigate('CreateTeam')}>
                <Text style={styles.createButtonText}>Create team</Text>
                <Ionicons name="arrow-forward" size={16} color={colors.background} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {team && !loading && (
          <View style={styles.sharePanel}>
            <Text style={styles.panelTitle}>Share your team</Text>
            <Text style={styles.panelSubtitle}>Choose a destination from your device’s share menu.</Text>

            <TouchableOpacity accessibilityRole="button" style={styles.shareButton} onPress={() => void shareTeam()}>
              <Ionicons name="share-social-outline" size={19} color={colors.background} />
              <Text style={styles.shareButtonText}>Share team link</Text>
            </TouchableOpacity>

            <Text style={styles.linkLabel}>Team profile link</Text>
            <View style={styles.linkBox}>
              <Ionicons name="link-outline" size={17} color={colors.accent} />
              <Text style={styles.linkUrl} numberOfLines={1} selectable>{teamUrl}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Copy team link" style={styles.copyButton} onPress={() => void copyTeamLink()}>
                <Ionicons name={feedback === 'Team link copied.' ? 'checkmark' : 'copy-outline'} size={17} color={colors.accent} />
              </TouchableOpacity>
            </View>
            {feedback ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text> : null}
          </View>
        )}

        <TouchableOpacity accessibilityRole="button" style={styles.cancelButton} onPress={() => navigation.goBack()}>
          <Text style={styles.cancelText}>Done</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

