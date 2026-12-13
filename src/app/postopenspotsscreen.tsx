import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import React, { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Alert } from 'react-native';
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

type MatchOption = { match_id: string; my_team_name: string; opponent_name: string; sport_id: number; starts_at: string; ground_name: string };
type MyTeamOption = { team_id: string; name: string; sport_id: number; role: string };

export default function PostOpenSpotsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  header: commonStyles.header,
  headerTitle: commonStyles.headerTitle,
  content: { padding: 16 },
  subText: { color: colors.textMuted, fontSize: 12, marginBottom: 12 },
  loader: { marginVertical: 12 },
  errorText: { color: colors.dangerSoft, fontSize: 12, marginBottom: 12, lineHeight: 18 },
  matchCard: { backgroundColor: colors.surface, padding: 12, borderRadius: 8, marginBottom: 14 },
  matchCardSelected: { borderWidth: 1, borderColor: colors.accent },
  matchTitle: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
  matchDetail: { color: colors.accent, fontSize: 11, marginTop: 2 },
  label: { color: colors.textSecondary, fontSize: 13, marginTop: 12, marginBottom: 8 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  counterBtn: { width: 36, height: 36, backgroundColor: colors.surface, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  counterText: { color: colors.accent, fontSize: 18, fontWeight: 'bold' },
  counterVal: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  activeChip: { backgroundColor: colors.accent },
  chipText: { color: colors.textSecondary, fontSize: 12 },
  activeChipText: commonStyles.primaryButtonText,
  textArea: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, height: 70, textAlignVertical: 'top' },
  submitBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 20 },
  submitBtnText: commonStyles.primaryButtonText,
}), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { sports } = useSports();
  const { teamId: routeTeamId, mode: routeMode } = useLocalSearchParams<{ teamId?: string; mode?: string }>();
  const [postMode, setPostMode] = useState<'recruitment' | 'match'>(routeMode === 'recruitment' || routeTeamId ? 'recruitment' : 'match');
  const [spots, setSpots] = useState(2);
  const [minLevel, setMinLevel] = useState('Intermediate');
  const [positionsText, setPositionsText] = useState('');
  const [note, setNote] = useState('');
  const [recruitTitle, setRecruitTitle] = useState('');
  const [recruitArea, setRecruitArea] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [myTeams, setMyTeams] = useState<MyTeamOption[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState(routeTeamId ?? '');
  const [matchId, setMatchId] = useState('');
  const [loadingMatches, setLoadingMatches] = useState(isSupabaseConfigured);
  const [matchError, setMatchError] = useState<string | null>(isSupabaseConfigured ? null : 'Posting open spots is unavailable right now.');

  useEffect(() => {
    let active = true;
    if (!isSupabaseConfigured) return () => { active = false; };
    void (async () => {
      try {
        const [matchesRes, teamsRes] = await Promise.all([
          supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 50, p_offset: 0 }),
          supabase.rpc('list_my_teams'),
        ]);
        if (!active) return;
        const adminTeams = ((teamsRes.data ?? []) as MyTeamOption[]).filter((t) => hasTeamAdminRole(t.role));
        setMyTeams(adminTeams);
        if (!routeTeamId && adminTeams[0]?.team_id) {
          setSelectedTeamId(adminTeams[0].team_id);
        }
        if (matchesRes.error) {
          setMatches([]);
          setMatchId('');
          setMatchError(friendlyError(matchesRes.error));
          return;
        }
        const rows = (matchesRes.data ?? []) as MatchOption[];
        setMatches(rows);
        setMatchId(rows[0]?.match_id ?? '');
      } catch (error) {
        if (active) setMatchError(friendlyError(error));
      } finally {
        if (active) setLoadingMatches(false);
      }
    })();
    return () => { active = false; };
  }, [routeTeamId]);

  const handlePostSpots = async () => {
    if (isSubmitting) return;
    const positions = [...new Set(
      sanitizeText(positionsText, { maxLength: 200 })
        .split(',')
        .map((position) => position.trim())
        .filter(Boolean),
    )].slice(0, 8);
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
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Post open spots</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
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
            <Text style={styles.subText}>Recruit permanent squad players for your team or club — no upcoming match needed.</Text>
            <Text style={styles.label}>Select team</Text>
            {loadingMatches ? <ListSkeleton rows={2} /> : null}
            {myTeams.map((t) => {
              const selected = t.team_id === selectedTeamId;
              return (
                <TouchableOpacity key={t.team_id} style={[styles.matchCard, selected && styles.matchCardSelected]} onPress={() => setSelectedTeamId(t.team_id)}>
                  <Text style={styles.matchTitle}>{t.name}</Text>
                  <Text style={styles.matchDetail}>{sportName(sports, t.sport_id)}</Text>
                </TouchableOpacity>
              );
            })}
            {!loadingMatches && myTeams.length === 0 ? (
              <Text style={styles.subText}>Create a team or become a team admin/coach to post recruitment.</Text>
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
            <Text style={styles.label}>Area (optional)</Text>
            <TextInput
              style={[styles.textArea, { height: 46 }]}
              value={recruitArea}
              onChangeText={setRecruitArea}
              placeholder="e.g. Patan, Lalitpur"
              placeholderTextColor={colors.textPlaceholder}
              maxLength={60}
            />
          </>
        ) : (
          <>
            <Text style={styles.subText}>Short of players? Let people nearby ask to play in your match.</Text>
            <Text style={styles.label}>Choose one of your upcoming matches</Text>
            {loadingMatches ? <ListSkeleton rows={2} /> : null}
            {!loadingMatches && matchError ? <Text style={styles.errorText}>{matchError}</Text> : null}
            {matches.map((match) => {
              const selected = match.match_id === matchId;
              return <TouchableOpacity key={match.match_id} style={[styles.matchCard, selected && styles.matchCardSelected]} onPress={() => setMatchId(match.match_id)}>
                <Text style={styles.matchTitle}>{match.my_team_name} vs {match.opponent_name}</Text>
                <Text style={styles.matchDetail}>{sportName(sports, match.sport_id)} · {new Date(match.starts_at).toLocaleString()} · {match.ground_name}</Text>
              </TouchableOpacity>;
            })}
            {!loadingMatches && !matchError && matches.length === 0 && <Text style={styles.subText}>You need an upcoming match with your team before you can post open spots.</Text>}

            <Text style={styles.label}>Players needed</Text>
            <View style={styles.counterRow}>
              <TouchableOpacity style={styles.counterBtn} disabled={spots <= 1} onPress={() => setSpots(Math.max(1, spots - 1))}>
                <Text style={styles.counterText}>-</Text>
              </TouchableOpacity>
              <Text style={styles.counterVal}>{spots}</Text>
              <TouchableOpacity style={styles.counterBtn} disabled={spots >= 11} onPress={() => setSpots(Math.min(11, spots + 1))}>
                <Text style={styles.counterText}>+</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        <Text style={styles.label}>Positions you need</Text>
        <TextInput style={styles.textArea} value={positionsText} onChangeText={setPositionsText} placeholder="Optional, comma-separated (for example: defender, goalkeeper)" placeholderTextColor={colors.textPlaceholder} maxLength={200} />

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
              ? isSubmitting ? 'Posting…' : 'Publish recruitment post'
              : `Post ${spots} open spot${spots > 1 ? 's' : ''}`}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

