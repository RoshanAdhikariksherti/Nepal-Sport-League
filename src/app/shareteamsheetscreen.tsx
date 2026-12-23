import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { friendlyError } from '@/lib/errors';
import { cachedRpc } from '@/lib/queries';
import { queryWithCache } from '@/lib/query-cache';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { useLanguage } from '@/lib/i18n';
import { radii } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { Avatar, Button, Card, EmptyState, IconButton, Screen, ScreenHeader, useToast } from '@/components/ui';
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

type TeamRow = {
  id: string;
  name: string;
  sport_id: number;
  home_area: string | null;
  home_ground: string | null;
  home_lat: number | null;
  home_lng: number | null;
  skill: string | null;
  logo_path: string | null;
};

export default function ShareTeamSheetScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const { location: userLocation } = useLiveUserLocation(true);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        content: { flexGrow: 1, justifyContent: 'flex-end', paddingTop: 8 },
        pickerRow: { gap: 8, paddingBottom: 12 },
        pickerChip: {
          backgroundColor: colors.surface,
          borderRadius: radii.lg,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderWidth: 1,
          borderColor: colors.border,
        },
        pickerChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
        pickerText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        pickerTextActive: { color: colors.onPrimary, fontWeight: '700' },
        marginBottom: { marginBottom: 14 },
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
        panelTitle: { color: colors.text, fontSize: 17, fontWeight: 'bold' },
        panelSubtitle: { color: colors.textMuted, fontSize: 12, marginTop: 4, marginBottom: 14 },
        linkLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', marginTop: 16, marginBottom: 8 },
        linkBox: {
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 9,
          backgroundColor: colors.surface,
          borderRadius: radii.sm,
          paddingHorizontal: 12,
          borderWidth: 1,
          borderColor: colors.border,
        },
        linkUrl: { flex: 1, color: colors.text, fontSize: 12 },
        feedback: { color: colors.accent, fontSize: 12, marginTop: 8 },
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
  const [errorMsg, setErrorMsg] = useState('');

  const feedbackText = (msg: string) =>
    msg === 'Team link copied.'
      ? tx('Team link copied.', 'टोली लिङ्क कपी भयो।')
      : msg === 'Could not copy the link. Try sharing it instead.'
        ? tx('Could not copy the link. Try sharing it instead.', 'लिङ्क कपी गर्न सकिएन। यसको सट्टा सेयर गर्नुहोस्।')
        : msg === 'Could not open the share menu. Please try again.'
          ? tx('Could not open the share menu. Please try again.', 'सेयर मेनु खोल्न सकिएन। कृपया फेरि प्रयास गर्नुहोस्।')
          : msg;

  const focusRefreshRef = useRef(true);

  const loadData = useCallback(async (forceFresh = false) => {
    if (!isSupabaseConfigured) {
      setTeam(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      setErrorMsg('');
      const { data: authData, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!authData.user) {
        setTeam(null);
        return;
      }

      const myTeamsRes = await cachedRpc<MyTeamChoice[]>('list_my_teams', undefined, undefined, undefined, forceFresh);
      const choices: MyTeamChoice[] =
        !myTeamsRes.error && myTeamsRes.data
          ? myTeamsRes.data.map((r) => ({ team_id: r.team_id, name: r.name }))
          : [];
      setMyTeams(choices);

      const targetId = selectedTeamId || routeTeamId || choices[0]?.team_id || '';
      if (!targetId) {
        setTeam(null);
        return;
      }
      if (targetId !== selectedTeamId) setSelectedTeamId(targetId);

      const [row, squadRes] = await Promise.all([
        queryWithCache<TeamRow | null>(
          `team:share:${targetId}`,
          async () => {
            const teamRes = await supabase
              .from('teams')
              .select('id, name, sport_id, home_area, home_ground, home_lat, home_lng, skill, logo_path')
              .eq('id', targetId)
              .maybeSingle();
            if (teamRes.error) throw teamRes.error;
            return teamRes.data as TeamRow | null;
          },
          forceFresh ? { ttlMs: 0 } : {},
        ),
        cachedRpc('get_team_squad', { p_team_id: targetId }, undefined, undefined, forceFresh),
      ]);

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
    } catch (error) {
      setTeam(null);
      setErrorMsg(friendlyError(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [routeTeamId, selectedTeamId, sports]);

  useFocusEffect(
    useCallback(() => {
      const forceFresh = focusRefreshRef.current;
      focusRefreshRef.current = false;
      void loadData(forceFresh);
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
      if (copied) toast.success(tx('Team link copied!', 'टोली लिङ्क कपी भयो!'));
    } catch {
      setFeedback('Could not copy the link. Try sharing it instead.');
    }
  };

  const shareTeam = async () => {
    if (!team || !teamUrl) return;
    setFeedback('');
    const lines = [
      tx(`Check out ${team.name} (${team.sport}) on Nepal Sport League!`, `${team.name} (${team.sport}) नेपाल स्पोर्ट लिगमा हेर्नुहोस्!`),
      team.homeGround || team.homeArea
        ? `${tx('Home Ground', 'घर मैदान')}: ${[team.homeGround, team.homeArea].filter(Boolean).join(', ')}`
        : null,
      hasGroundCoords && team.homeLat !== null && team.homeLng !== null
        ? `${tx('Ground Map', 'मैदान नक्सा')}: ${getGroundMapUrl(team.homeLat, team.homeLng)}`
        : null,
      `${tx('Team Profile', 'टोली प्रोफाइल')}: ${teamUrl}`,
    ].filter(Boolean);
    try {
      await Share.share(
        {
          title: tx(`${team.name} on Nepal Sport League`, `${team.name} — नेपाल स्पोर्ट लिग`),
          message: lines.join('\n'),
          url: teamUrl,
        },
        { dialogTitle: tx(`Share ${team.name}`, `${team.name} सेयर गर्नुहोस्`) },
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
        name: team.homeGround || tx(`${team.name} Home Ground`, `${team.name} घर मैदान`),
        area_label: team.homeArea,
        lat: team.homeLat,
        lng: team.homeLng,
      },
      userLocation,
    ).then((res) => {
      if (res.copied) toast.success(tx('Home ground location copied!', 'घर मैदानको स्थान कपी भयो!'));
      else if (res.shared) toast.success(tx('Home ground location shared!', 'घर मैदानको स्थान सेयर भयो!'));
    }).catch(() => {
      toast.error(tx('Could not share the home ground location.', 'घर मैदानको स्थान सेयर गर्न सकिएन।'));
    });
  };

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={tx('Share team', 'टोली सेयर गर्नुहोस्')}
          left={
            <IconButton
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={() => navigation.goBack()}
            />
          }
        />
      }
    >
      <ScrollView
        contentContainerStyle={[styles.content, formColumn]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadData(true);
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
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={choice.name}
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

        <Card style={styles.marginBottom}>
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
                        team.memberCount != null ? `${team.memberCount} ${tx('players', 'खेलाडी')}` : null,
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
                {tx(
                  'Share your team sheet, profile link, and live home ground location with friends or opposing captains.',
                  'आफ्नो टोली सिट, प्रोफाइल लिङ्क र घर मैदानको प्रत्यक्ष स्थान साथीहरू वा प्रतिद्वन्द्वी कप्तानहरूसँग सेयर गर्नुहोस्।',
                )}
              </Text>
              {(team.homeGround || hasGroundCoords) ? (
                <GroundLocationActions
                  groundName={team.homeGround || tx(`${team.name} Home Ground`, `${team.name} घर मैदान`)}
                  areaLabel={team.homeArea}
                  lat={team.homeLat}
                  lng={team.homeLng}
                  userLocation={userLocation}
                  compact
                />
              ) : null}
            </>
          ) : errorMsg ? (
            <View style={styles.emptyTeam}>
              <View style={styles.emptyIcon}>
                <Ionicons name="alert-circle-outline" size={24} color={colors.danger} />
              </View>
              <Text style={styles.emptyTitle}>{tx('Could not load your team', 'तपाईंको टोली लोड गर्न सकिएन')}</Text>
              <Text style={styles.emptyText}>{errorMsg}</Text>
              <Button
                label={tx('Try again', 'फेरि प्रयास')}
                iconRight="refresh"
                size="sm"
                style={{ marginTop: 16 }}
                onPress={() => {
                  setLoading(true);
                  focusRefreshRef.current = true;
                  void loadData(true);
                }}
              />
            </View>
          ) : (
            <EmptyState
              emoji="👥"
              title={tx('No team to share yet', 'अझै सेयर गर्ने टोली छैन')}
              subtitle={tx('Create a team first, then share its profile with your friends.', 'पहिले टोली बनाउनुहोस्, त्यसपछि यसको प्रोफाइल आफ्ना साथीहरूसँग सेयर गर्नुहोस्।')}
              actions={
                <Button
                  label={tx('Create team', 'टोली बनाउनुहोस्')}
                  iconRight="arrow-forward"
                  size="sm"
                  onPress={() => navigation.navigate('CreateTeam')}
                />
              }
            />
          )}
        </Card>

        {team && !loading ? (
          <Card>
            <Text style={styles.panelTitle}>{tx('Share your team', 'आफ्नो टोली सेयर गर्नुहोस्')}</Text>
            <Text style={styles.panelSubtitle}>
              {tx('Choose a destination from your device’s share menu.', 'आफ्नो यन्त्रको सेयर मेनुबाट गन्तव्य रोज्नुहोस्।')}
            </Text>

            <Button
              block
              icon="share-social-outline"
              label={tx('Share team sheet & ground', 'टोली सिट र मैदान सेयर')}
              onPress={() => void shareTeam()}
            />

            {hasGroundCoords ? (
              <Button
                block
                variant="soft"
                icon="navigate-outline"
                label={tx('Share home ground GPS pin', 'घर मैदानको GPS पिन सेयर')}
                style={{ marginTop: 10 }}
                onPress={handleShareGround}
              />
            ) : null}

            <Text style={styles.linkLabel}>{tx('Team profile link', 'टोली प्रोफाइल लिङ्क')}</Text>
            <View style={styles.linkBox}>
              <Ionicons name="link-outline" size={17} color={colors.accent} />
              <Text style={styles.linkUrl} numberOfLines={1} selectable>
                {teamUrl}
              </Text>
              <IconButton
                variant="ghost"
                icon={feedback === 'Team link copied.' ? 'checkmark' : 'copy-outline'}
                accessibilityLabel={tx('Copy team link', 'टोली लिङ्क कपी')}
                onPress={() => void copyTeamLink()}
              />
            </View>
            {feedback ? (
              <Text accessibilityLiveRegion="polite" style={styles.feedback}>
                {feedbackText(feedback)}
              </Text>
            ) : null}
          </Card>
        ) : null}

        <Button variant="ghost" label={tx('Done', 'सकियो')} block style={{ marginTop: 8 }} onPress={() => navigation.goBack()} />
      </ScrollView>
    </Screen>
  );
}
