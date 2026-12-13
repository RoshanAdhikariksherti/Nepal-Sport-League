import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { Avatar, useToast } from '@/components/ui';
import { getImageUrl } from '@/lib/storage';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import {
  getGroundMapUrl,
  isValidCoordinates,
  shareGroundLocation,
  useLiveUserLocation,
} from '@/lib/ground-location';

type Team = {
  id: string;
  name: string;
  sport: string;
  homeArea: string | null;
  homeGround: string | null;
  homeLat: number | null;
  homeLng: number | null;
  skill: string | null;
  logoUrl: string | null;
  memberCount: number | null;
};

type MyTeamChoice = {
  team_id: string;
  name: string;
};

export default function ShareTeamSheetScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1, backgroundColor: colors.backgroundDeep },
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 12,
        },
        backButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
        headerTitle: commonStyles.headerTitle,
        content: { flexGrow: 1, justifyContent: 'flex-end', padding: 16, paddingTop: 20 },
        pickerRow: { gap: 8, paddingBottom: 12 },
        pickerChip: {
          backgroundColor: colors.surface,
          borderRadius: 16,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderWidth: 1,
          borderColor: colors.border,
        },
        pickerChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
        pickerText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        pickerTextActive: { color: colors.onPrimary, fontWeight: '700' },
        teamCard: {
          backgroundColor: colors.surface,
          borderRadius: 16,
          padding: 18,
          marginBottom: 14,
          borderWidth: 1,
          borderColor: colors.border,
        },
        teamHeader: { flexDirection: 'row', alignItems: 'center' },
        teamCopy: { flex: 1, marginLeft: 12 },
        teamName: { color: colors.text, fontSize: 17, fontWeight: 'bold' },
        teamSport: { color: colors.accent, fontSize: 12, marginTop: 3 },
        teamMeta: { color: colors.textMuted, fontSize: 11.5, marginTop: 2 },
        teamDescription: { color: colors.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 12 },
        emptyTeam: { alignItems: 'center', paddingVertical: 10 },
        emptyIcon: {
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 10,
        },
        emptyTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
        emptyText: {
          color: colors.textMuted,
          fontSize: 12,
          textAlign: 'center',
          lineHeight: 18,
          marginTop: 6,
          maxWidth: 260,
        },
        createButton: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 7,
          backgroundColor: colors.accent,
          borderRadius: 8,
          paddingHorizontal: 14,
          paddingVertical: 10,
          marginTop: 16,
        },
        createButtonText: { color: colors.onPrimary, fontSize: 12, fontWeight: 'bold' },
        sharePanel: {
          backgroundColor: colors.background,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          padding: 18,
          borderWidth: 1,
          borderColor: colors.border,
        },
        panelTitle: { color: colors.text, fontSize: 17, fontWeight: 'bold' },
        panelSubtitle: { color: colors.textMuted, fontSize: 12, marginTop: 4, marginBottom: 14 },
        shareButton: {
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: 10,
          backgroundColor: colors.accent,
        },
        shareButtonText: { color: colors.onPrimary, fontSize: 14, fontWeight: 'bold' },
        secondaryBtn: {
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: 10,
          backgroundColor: colors.surfaceAlt,
          marginTop: 10,
        },
        secondaryBtnText: { color: colors.text, fontSize: 13, fontWeight: '700' },
        linkLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', marginTop: 16, marginBottom: 8 },
        linkBox: {
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 9,
          backgroundColor: colors.surface,
          borderRadius: 9,
          paddingHorizontal: 12,
        },
        linkUrl: { flex: 1, color: colors.text, fontSize: 12 },
        copyButton: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
        feedback: { color: colors.accent, fontSize: 12, marginTop: 8 },
        cancelButton: { alignItems: 'center', paddingVertical: 14 },
        cancelText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const { teamId: routeTeamId } = useLocalSearchParams<{ teamId?: string }>();
  const { sports } = useSports();
  const [selectedTeamId, setSelectedTeamId] = useState(routeTeamId ?? '');
  const [myTeams, setMyTeams] = useState<MyTeamChoice[]>([]);
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState('');

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setTeam(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const { data: authData, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!authData.user) {
        setTeam(null);
        return;
      }

      const myTeamsRes = await supabase.rpc('list_my_teams');
      const choices: MyTeamChoice[] =
        !myTeamsRes.error && myTeamsRes.data
          ? (myTeamsRes.data as MyTeamChoice[]).map((r) => ({ team_id: r.team_id, name: r.name }))
          : [];
      setMyTeams(choices);

      const targetId = selectedTeamId || routeTeamId || choices[0]?.team_id || '';
      if (!targetId) {
        setTeam(null);
        return;
      }
      if (targetId !== selectedTeamId) setSelectedTeamId(targetId);

      const [teamRes, squadRes] = await Promise.all([
        supabase
          .from('teams')
          .select('id, name, sport_id, home_area, home_ground, home_lat, home_lng, skill, logo_path')
          .eq('id', targetId)
          .maybeSingle(),
        supabase.rpc('get_team_squad', { p_team_id: targetId }),
      ]);
      if (teamRes.error) throw teamRes.error;
      const row = teamRes.data as {
        id: string;
        name: string;
        sport_id: number;
        home_area: string | null;
        home_ground: string | null;
        home_lat: number | null;
        home_lng: number | null;
        skill: string | null;
        logo_path: string | null;
      } | null;

      if (!row) {
        setTeam(null);
        return;
      }

      const logoUrl = row.logo_path ? await getImageUrl('team-logos', row.logo_path).catch(() => null) : null;
      const memberCount = !squadRes.error && Array.isArray(squadRes.data) ? squadRes.data.length : null;

      setTeam({
        id: row.id,
        name: row.name,
        sport: sportName(sports, row.sport_id),
        homeArea: row.home_area,
        homeGround: row.home_ground,
        homeLat: row.home_lat != null ? Number(row.home_lat) : null,
        homeLng: row.home_lng != null ? Number(row.home_lng) : null,
        skill: row.skill,
        logoUrl,
        memberCount,
      });
    } catch {
      setTeam(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [routeTeamId, selectedTeamId, sports]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  const teamUrl = useMemo(() => {
    if (!team?.id) return '';
    return Linking.createURL('/teamprofiledetailscreen', { queryParams: { id: team.id } });
  }, [team]);

  const hasGroundCoords = Boolean(team && isValidCoordinates(team.homeLat, team.homeLng));

  const copyTeamLink = async () => {
    if (!teamUrl) return;
    try {
      const copied = await Clipboard.setStringAsync(teamUrl);
      const msg = copied ? 'Team link copied.' : 'Could not copy the link. Try sharing it instead.';
      setFeedback(msg);
      if (copied) toast.success('Team link copied!');
    } catch {
      setFeedback('Could not copy the link. Try sharing it instead.');
    }
  };

  const shareTeam = async () => {
    if (!team || !teamUrl) return;
    setFeedback('');
    const lines = [
      `Check out ${team.name} (${team.sport}) on Nepal Sport League!`,
      team.homeGround || team.homeArea
        ? `Home Ground: ${[team.homeGround, team.homeArea].filter(Boolean).join(', ')}`
        : null,
      hasGroundCoords && team.homeLat !== null && team.homeLng !== null
        ? `Ground Map: ${getGroundMapUrl(team.homeLat, team.homeLng)}`
        : null,
      `Team Profile: ${teamUrl}`,
    ].filter(Boolean);
    try {
      await Share.share(
        {
          title: `${team.name} on Nepal Sport League`,
          message: lines.join('\n'),
          url: teamUrl,
        },
        { dialogTitle: `Share ${team.name}` },
      );
    } catch {
      setFeedback('Could not open the share menu. Please try again.');
    }
  };

  const handleShareGround = () => {
    if (!team || !hasGroundCoords || team.homeLat === null || team.homeLng === null) return;
    void shareGroundLocation(
      {
        id: team.id,
        name: team.homeGround || `${team.name} Home Ground`,
        area_label: team.homeArea,
        lat: team.homeLat,
        lng: team.homeLng,
      },
      userLocation,
    ).then((res) => {
      if (res.copied) toast.success('Home ground location copied!');
      else if (res.shared) toast.success('Home ground location shared!');
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Ionicons name="chevron-back" size={23} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Share team</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, formColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadData();
            }}
            tintColor={colors.accent}
          />
        }
      >
        {myTeams.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
            {myTeams.map((choice) => {
              const active = choice.team_id === selectedTeamId;
              return (
                <TouchableOpacity
                  key={choice.team_id}
                  style={[styles.pickerChip, active && styles.pickerChipActive]}
                  onPress={() => {
                    if (choice.team_id !== selectedTeamId) {
                      setLoading(true);
                      setSelectedTeamId(choice.team_id);
                    }
                  }}
                >
                  <Text style={[styles.pickerText, active && styles.pickerTextActive]}>{choice.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        <View style={styles.teamCard}>
          {loading ? (
            <ListSkeleton rows={3} />
          ) : team ? (
            <>
              <View style={styles.teamHeader}>
                <Avatar name={team.name} imageUrl={team.logoUrl} size="lg" />
                <View style={styles.teamCopy}>
                  <Text style={styles.teamName}>{team.name}</Text>
                  <Text style={styles.teamSport}>
                    {[team.sport, team.skill].filter(Boolean).join(' · ')}
                  </Text>
                  {(team.memberCount != null || team.homeArea) ? (
                    <Text style={styles.teamMeta}>
                      {[
                        team.memberCount != null ? `${team.memberCount} players` : null,
                        team.homeArea,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ) : null}
                </View>
                <Ionicons name="shield-checkmark-outline" size={22} color={colors.accent} />
              </View>
              <Text style={styles.teamDescription}>
                Share your team sheet, profile link, and live home ground location with friends or opposing captains.
              </Text>
              {(team.homeGround || hasGroundCoords) ? (
                <GroundLocationActions
                  groundName={team.homeGround || `${team.name} Home Ground`}
                  areaLabel={team.homeArea}
                  lat={team.homeLat}
                  lng={team.homeLng}
                  userLocation={userLocation}
                  compact
                />
              ) : null}
            </>
          ) : (
            <View style={styles.emptyTeam}>
              <View style={styles.emptyIcon}>
                <Ionicons name="people-outline" size={24} color={colors.accent} />
              </View>
              <Text style={styles.emptyTitle}>No team to share yet</Text>
              <Text style={styles.emptyText}>Create a team first, then share its profile with your friends.</Text>
              <TouchableOpacity style={styles.createButton} onPress={() => navigation.navigate('CreateTeam')}>
                <Text style={styles.createButtonText}>Create team</Text>
                <Ionicons name="arrow-forward" size={16} color={colors.onPrimary} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {team && !loading && (
          <View style={styles.sharePanel}>
            <Text style={styles.panelTitle}>Share your team</Text>
            <Text style={styles.panelSubtitle}>Choose a destination from your device’s share menu.</Text>

            <TouchableOpacity accessibilityRole="button" style={styles.shareButton} onPress={() => void shareTeam()}>
              <Ionicons name="share-social-outline" size={19} color={colors.onPrimary} />
              <Text style={styles.shareButtonText}>Share team sheet &amp; ground</Text>
            </TouchableOpacity>

            {hasGroundCoords ? (
              <TouchableOpacity accessibilityRole="button" style={styles.secondaryBtn} onPress={handleShareGround}>
                <Ionicons name="navigate-outline" size={18} color={colors.accent} />
                <Text style={styles.secondaryBtnText}>Share home ground GPS pin</Text>
              </TouchableOpacity>
            ) : null}

            <Text style={styles.linkLabel}>Team profile link</Text>
            <View style={styles.linkBox}>
              <Ionicons name="link-outline" size={17} color={colors.accent} />
              <Text style={styles.linkUrl} numberOfLines={1} selectable>
                {teamUrl}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Copy team link"
                style={styles.copyButton}
                onPress={() => void copyTeamLink()}
              >
                <Ionicons
                  name={feedback === 'Team link copied.' ? 'checkmark' : 'copy-outline'}
                  size={17}
                  color={colors.accent}
                />
              </TouchableOpacity>
            </View>
            {feedback ? (
              <Text accessibilityLiveRegion="polite" style={styles.feedback}>
                {feedback}
              </Text>
            ) : null}
          </View>
        )}

        <TouchableOpacity accessibilityRole="button" style={styles.cancelButton} onPress={() => navigation.goBack()}>
          <Text style={styles.cancelText}>Done</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
