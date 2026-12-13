import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { addOpenSpot } from '@/lib/realtime-service';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { sanitizeText } from '@/lib/sanitization';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { formatCoordinates, getCurrentPositionOnce, useLiveUserLocation } from '@/lib/ground-location';

type MatchOption = {
  match_id: string;
  my_team_name: string;
  opponent_name: string;
  sport_id: number;
  starts_at: string;
  ground_name: string;
  ground_id?: string | null;
  lat?: number | null;
  lng?: number | null;
};

type MyTeamOption = {
  team_id: string;
  name: string;
  sport_id: number;
  role: string;
  home_area?: string | null;
  home_ground?: string | null;
  home_lat?: number | null;
  home_lng?: number | null;
};

export default function PostOpenSpotsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: commonStyles.header,
        headerTitle: commonStyles.headerTitle,
        content: { padding: 16, paddingBottom: 36 },
        subText: { color: colors.textMuted, fontSize: 12, marginBottom: 12 },
        errorText: { color: colors.danger, fontSize: 12, marginBottom: 12, lineHeight: 18 },
        matchCard: {
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 10,
          marginBottom: 12,
          borderWidth: 1,
          borderColor: colors.border,
        },
        matchCardSelected: { borderColor: colors.accent },
        matchTitle: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
        matchDetail: { color: colors.accent, fontSize: 11.5, marginTop: 3 },
        previewBox: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 12,
          borderWidth: 1,
          borderColor: colors.border,
          marginBottom: 12,
        },
        previewLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },
        label: { color: colors.textSecondary, fontSize: 13, marginTop: 12, marginBottom: 8 },
        areaRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
        gpsBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          backgroundColor: colors.accent,
          borderRadius: 8,
          paddingHorizontal: 12,
          height: 46,
        },
        gpsBtnText: { color: colors.onPrimary, fontSize: 12, fontWeight: '700' },
        counterRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
        counterBtn: {
          width: 36,
          height: 36,
          backgroundColor: colors.surface,
          borderRadius: 18,
          justifyContent: 'center',
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.border,
        },
        counterText: { color: colors.accent, fontSize: 18, fontWeight: 'bold' },
        counterVal: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
        chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
        chip: { backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
        activeChip: { backgroundColor: colors.accent },
        chipText: { color: colors.textSecondary, fontSize: 12 },
        activeChipText: commonStyles.primaryButtonText,
        textArea: {
          backgroundColor: colors.surface,
          color: colors.text,
          padding: 12,
          borderRadius: 8,
          height: 70,
          textAlignVertical: 'top',
          borderWidth: 1,
          borderColor: colors.border,
        },
        submitBtn: {
          backgroundColor: colors.accent,
          paddingVertical: 14,
          borderRadius: 8,
          alignItems: 'center',
          marginTop: 20,
        },
        submitBtnText: commonStyles.primaryButtonText,
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const toast = useToast();
  const { sports } = useSports();
  const { location: userLocation } = useLiveUserLocation(true);
  const { teamId: routeTeamId, mode: routeMode } = useLocalSearchParams<{ teamId?: string; mode?: string }>();
  const [postMode, setPostMode] = useState<'recruitment' | 'match'>(
    routeMode === 'recruitment' || routeTeamId ? 'recruitment' : 'match',
  );
  const [spots, setSpots] = useState(2);
  const [minLevel, setMinLevel] = useState('Intermediate');
  const [positionsText, setPositionsText] = useState('');
  const [note, setNote] = useState('');
  const [recruitTitle, setRecruitTitle] = useState('');
  const [recruitArea, setRecruitArea] = useState('');
  const [gettingGps, setGettingGps] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [myTeams, setMyTeams] = useState<MyTeamOption[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState(routeTeamId ?? '');
  const [matchId, setMatchId] = useState('');
  const [loadingMatches, setLoadingMatches] = useState(isSupabaseConfigured);
  const [refreshing, setRefreshing] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(
    isSupabaseConfigured ? null : 'Posting open spots is unavailable right now.',
  );

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoadingMatches(false);
      setRefreshing(false);
      return;
    }
    try {
      const [matchesRes, teamsRes] = await Promise.all([
        supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 50, p_offset: 0 }),
        supabase.rpc('list_my_teams'),
      ]);

      const rawAdminTeams = ((teamsRes.data ?? []) as MyTeamOption[]).filter((t) => hasTeamAdminRole(t.role));
      const teamIds = rawAdminTeams.map((t) => t.team_id).filter(Boolean);
      const teamGeoMap = new Map<
        string,
        { home_area: string | null; home_ground: string | null; home_lat: number | null; home_lng: number | null }
      >();
      if (teamIds.length > 0) {
        const { data: teamGeo } = await supabase
          .from('teams')
          .select('id, home_area, home_ground, home_lat, home_lng')
          .in('id', teamIds);
        for (const row of (teamGeo ?? []) as {
          id: string;
          home_area: string | null;
          home_ground: string | null;
          home_lat: number | null;
          home_lng: number | null;
        }[]) {
          teamGeoMap.set(row.id, {
            home_area: row.home_area,
            home_ground: row.home_ground,
            home_lat: row.home_lat != null ? Number(row.home_lat) : null,
            home_lng: row.home_lng != null ? Number(row.home_lng) : null,
          });
        }
      }
      const enrichedTeams = rawAdminTeams.map((t) => {
        const g = teamGeoMap.get(t.team_id);
        return {
          ...t,
          home_area: g?.home_area ?? t.home_area ?? null,
          home_ground: g?.home_ground ?? t.home_ground ?? null,
          home_lat: g?.home_lat ?? null,
          home_lng: g?.home_lng ?? null,
        };
      });
      setMyTeams(enrichedTeams);

      const initialTeamId = routeTeamId || selectedTeamId || enrichedTeams[0]?.team_id || '';
      if (initialTeamId && !selectedTeamId) {
        setSelectedTeamId(initialTeamId);
      }
      const initialTeam = enrichedTeams.find((t) => t.team_id === initialTeamId);
      if (initialTeam?.home_area && !recruitArea) {
        setRecruitArea(initialTeam.home_area);
      }

      if (matchesRes.error) {
        setMatches([]);
        setMatchId('');
        setMatchError(friendlyError(matchesRes.error));
        return;
      }

      const rawMatches = (matchesRes.data ?? []) as MatchOption[];
      const matchIds = rawMatches.map((m) => m.match_id).filter(Boolean);
      const matchGeoMap = new Map<string, { ground_id: string | null; lat: number | null; lng: number | null }>();
      if (matchIds.length > 0) {
        const { data: mGeo } = await supabase.from('matches').select('id, ground_id, lat, lng').in('id', matchIds);
        for (const row of (mGeo ?? []) as { id: string; ground_id: string | null; lat: number | null; lng: number | null }[]) {
          matchGeoMap.set(row.id, {
            ground_id: row.ground_id,
            lat: row.lat != null ? Number(row.lat) : null,
            lng: row.lng != null ? Number(row.lng) : null,
          });
        }
      }
      const enrichedMatches = rawMatches.map((m) => {
        const g = matchGeoMap.get(m.match_id);
        return {
          ...m,
          ground_id: g?.ground_id ?? null,
          lat: g?.lat ?? null,
          lng: g?.lng ?? null,
        };
      });
      setMatches(enrichedMatches);
      if (!matchId && enrichedMatches[0]?.match_id) {
        setMatchId(enrichedMatches[0].match_id);
      }
      setMatchError(null);
    } catch (error) {
      setMatchError(friendlyError(error));
    } finally {
      setLoadingMatches(false);
      setRefreshing(false);
    }
  }, [matchId, recruitArea, routeTeamId, selectedTeamId]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  const selectedMatch = useMemo(() => matches.find((m) => m.match_id === matchId) ?? null, [matches, matchId]);
  const selectedTeam = useMemo(
    () => myTeams.find((t) => t.team_id === selectedTeamId) ?? null,
    [myTeams, selectedTeamId],
  );

  const handleUseGpsArea = async () => {
    if (gettingGps) return;
    setGettingGps(true);
    const res = await getCurrentPositionOnce();
    setGettingGps(false);
    if (!res.ok) {
      toast.warn(res.message, 'GPS unavailable');
      return;
    }
    const label = selectedTeam?.home_ground || selectedTeam?.home_area;
    const coords = formatCoordinates(res.location.latitude, res.location.longitude, 4);
    setRecruitArea(label ? `${label} (${coords})` : coords);
    toast.success('GPS location attached to recruitment area!');
  };

  const handlePostSpots = async () => {
    if (isSubmitting) return;
    const positions = [
      ...new Set(
        sanitizeText(positionsText, { maxLength: 200 })
          .split(',')
          .map((position) => position.trim())
          .filter(Boolean),
      ),
    ].slice(0, 8);
    const skillVal = minLevel === 'Anyone' ? 'any' : minLevel.toLowerCase();

    if (postMode === 'recruitment') {
      if (!selectedTeamId) {
        Alert.alert('Select a team', 'You need to be an admin or coach of a team to post recruitment.');
        return;
      }
      const cleanTitle = sanitizeText(recruitTitle, { maxLength: 80 }).trim();
      if (cleanTitle.length < 3) {
        Alert.alert('Title required', 'Enter a short recruitment title (at least 3 characters).');
        return;
      }
      setIsSubmitting(true);
      try {
        const { error } = await supabase.rpc('create_team_recruitment', {
          p_team_id: selectedTeamId,
          p_title: cleanTitle,
          p_positions: positions,
          p_min_skill: skillVal,
          p_area: sanitizeText(recruitArea, { maxLength: 60 }).trim() || null,
          p_description: sanitizeText(note, { maxLength: 400 }).trim() || null,
        });
        if (error) throw error;
        toast.success('Team recruitment posted! Players can now apply to join your squad.', 'Recruitment Posted');
        navigation.goBack();
      } catch (error) {
        const errMsg = friendlyError(error);
        toast.error(errMsg, 'Could not post recruitment');
        Alert.alert('Could not post recruitment', errMsg);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);
    try {
      await addOpenSpot({
        matchId,
        spots,
        positions,
        minSkill: skillVal,
        note: sanitizeText(note, { maxLength: 200 }) || undefined,
      });
      toast.success('Open spots posted successfully! Players can now request to join.', 'Spots Posted');
      navigation.goBack();
    } catch (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not post open spots');
      Alert.alert('Could not post open spots', errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Post open spots</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, formColumn]}
        keyboardShouldPersistTaps="handled"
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
        <View style={[styles.chipGrid, { marginBottom: 14 }]}>
          {[
            { id: 'recruitment' as const, label: 'Team Recruitment' },
            { id: 'match' as const, label: 'Match Open Spots' },
          ].map((tab) => (
            <TouchableOpacity
              key={tab.id}
              style={[styles.chip, postMode === tab.id && styles.activeChip]}
              onPress={() => setPostMode(tab.id)}
            >
              <Text style={[styles.chipText, postMode === tab.id && styles.activeChipText]}>{tab.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {postMode === 'recruitment' ? (
          <>
            <Text style={styles.subText}>
              Recruit permanent squad players for your team or club — no upcoming match needed.
            </Text>
            <Text style={styles.label}>Select team</Text>
            {loadingMatches ? <ListSkeleton rows={2} /> : null}
            {myTeams.map((t) => {
              const selected = t.team_id === selectedTeamId;
              return (
                <TouchableOpacity
                  key={t.team_id}
                  style={[styles.matchCard, selected && styles.matchCardSelected]}
                  onPress={() => {
                    setSelectedTeamId(t.team_id);
                    if (t.home_area) setRecruitArea(t.home_area);
                  }}
                >
                  <Text style={styles.matchTitle}>{t.name}</Text>
                  <Text style={styles.matchDetail}>
                    {[sportName(sports, t.sport_id), t.home_ground || t.home_area].filter(Boolean).join(' · ')}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {!loadingMatches && myTeams.length === 0 ? (
              <Text style={styles.subText}>Create a team or become a team admin/coach to post recruitment.</Text>
            ) : null}

            {selectedTeam && (selectedTeam.home_ground || (selectedTeam.home_lat != null && selectedTeam.home_lng != null)) ? (
              <View style={styles.previewBox}>
                <Text style={styles.previewLabel}>Team Home Ground</Text>
                <GroundLocationActions
                  groundName={selectedTeam.home_ground || `${selectedTeam.name} Ground`}
                  areaLabel={selectedTeam.home_area}
                  lat={selectedTeam.home_lat}
                  lng={selectedTeam.home_lng}
                  userLocation={userLocation}
                  compact
                />
              </View>
            ) : null}

            <Text style={styles.label}>Recruitment title</Text>
            <TextInput
              style={[styles.textArea, { height: 46 }]}
              value={recruitTitle}
              onChangeText={setRecruitTitle}
              placeholder="e.g. Looking for Striker & Goalkeeper"
              placeholderTextColor={colors.textPlaceholder}
              maxLength={80}
            />
            <Text style={styles.label}>Area / Ground (optional)</Text>
            <View style={styles.areaRow}>
              <TextInput
                style={[styles.textArea, { height: 46, flex: 1 }]}
                value={recruitArea}
                onChangeText={setRecruitArea}
                placeholder="e.g. Patan, Lalitpur"
                placeholderTextColor={colors.textPlaceholder}
                maxLength={60}
              />
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.gpsBtn, gettingGps && { opacity: 0.6 }]}
                disabled={gettingGps}
                onPress={() => void handleUseGpsArea()}
              >
                {gettingGps ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Ionicons name="locate" size={15} color={colors.onPrimary} />
                )}
                <Text style={styles.gpsBtnText}>Use GPS</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.subText}>Short of players? Let people nearby ask to play in your match.</Text>
            <Text style={styles.label}>Choose one of your upcoming matches</Text>
            {loadingMatches ? <ListSkeleton rows={2} /> : null}
            {!loadingMatches && matchError ? <Text style={styles.errorText}>{matchError}</Text> : null}
            {matches.map((match) => {
              const selected = match.match_id === matchId;
              return (
                <TouchableOpacity
                  key={match.match_id}
                  style={[styles.matchCard, selected && styles.matchCardSelected]}
                  onPress={() => setMatchId(match.match_id)}
                >
                  <Text style={styles.matchTitle}>
                    {match.my_team_name} vs {match.opponent_name}
                  </Text>
                  <Text style={styles.matchDetail}>
                    {sportName(sports, match.sport_id)} · {new Date(match.starts_at).toLocaleString()} ·{' '}
                    {match.ground_name}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {!loadingMatches && !matchError && matches.length === 0 && (
              <Text style={styles.subText}>You need an upcoming match with your team before you can post open spots.</Text>
            )}

            {selectedMatch ? (
              <View style={styles.previewBox}>
                <Text style={styles.previewLabel}>Match Ground Preview</Text>
                <GroundLocationActions
                  groundId={selectedMatch.ground_id}
                  groundName={selectedMatch.ground_name}
                  lat={selectedMatch.lat}
                  lng={selectedMatch.lng}
                  userLocation={userLocation}
                  compact
                />
              </View>
            ) : null}

            <Text style={styles.label}>Players needed</Text>
            <View style={styles.counterRow}>
              <TouchableOpacity
                style={styles.counterBtn}
                disabled={spots <= 1}
                onPress={() => setSpots(Math.max(1, spots - 1))}
              >
                <Text style={styles.counterText}>-</Text>
              </TouchableOpacity>
              <Text style={styles.counterVal}>{spots}</Text>
              <TouchableOpacity
                style={styles.counterBtn}
                disabled={spots >= 11}
                onPress={() => setSpots(Math.min(11, spots + 1))}
              >
                <Text style={styles.counterText}>+</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        <Text style={styles.label}>Positions you need</Text>
        <TextInput
          style={styles.textArea}
          value={positionsText}
          onChangeText={setPositionsText}
          placeholder="Optional, comma-separated (for example: defender, goalkeeper)"
          placeholderTextColor={colors.textPlaceholder}
          maxLength={200}
        />

        <Text style={styles.label}>Minimum level</Text>
        <View style={styles.chipGrid}>
          {['Anyone', 'Intermediate', 'Pro'].map((lvl) => (
            <TouchableOpacity
              key={lvl}
              style={[styles.chip, minLevel === lvl && styles.activeChip]}
              onPress={() => setMinLevel(lvl)}
            >
              <Text style={[styles.chipText, minLevel === lvl && styles.activeChipText]}>{lvl}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Note for players</Text>
        <TextInput
          style={styles.textArea}
          multiline
          placeholder="Optional details for players"
          placeholderTextColor={colors.textPlaceholder}
          value={note}
          onChangeText={setNote}
          maxLength={200}
        />

        <TouchableOpacity
          style={[styles.submitBtn, isSubmitting && { opacity: 0.7 }]}
          disabled={isSubmitting || (postMode === 'match' ? !matchId : !selectedTeamId)}
          onPress={handlePostSpots}
        >
          <Text style={styles.submitBtnText}>
            {postMode === 'recruitment'
              ? isSubmitting
                ? 'Posting…'
                : 'Publish recruitment post'
              : `Post ${spots} open spot${spots > 1 ? 's' : ''}`}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
