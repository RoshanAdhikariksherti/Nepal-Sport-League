import { friendlyError } from '@/lib/errors';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  ListRow,
  Pill,
  Screen,
  ScreenHeader,
  SectionTitle,
  TextArea,
  useToast,
  showToast,
} from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc, invalidateMatches } from '@/lib/queries';
import { useTheme } from '@/theme/theme-context';
import { fontSize, fontWeight, radii, spacing } from '@/theme/colors';
import { FormSkeleton } from '@/components/shimmer';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type Match = {
  id: string;
  status: string;
  sport_id: number;
  starts_at: string;
  ground_name: string;
  team_a: string;
  team_b: string;
};
type MatchPickItem = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  my_team_name: string;
  opponent_name: string;
  result_status: string | null;
};
type Result = {
  submitted_by_team: string;
  a_primary: number;
  a_secondary: number | null;
  b_primary: number;
  b_secondary: number | null;
  winner: string;
  notes: string | null;
  status: string;
  attempts: number;
};
type Team = { id: string; name: string };

export default function MatchResultSubmitScreen() {
  const { colors } = useTheme();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => (language === 'ne' ? nepali : english), [language]);
  const styles = useMemo(() => StyleSheet.create({
    subText: { color: colors.textMuted, fontSize: fontSize.small, marginBottom: spacing.md },
    pickCard: { marginBottom: spacing.md, gap: spacing.xs },
    pickHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
    pickTitle: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.body, flexShrink: 1 },
    pickMeta: { color: colors.textMuted, fontSize: fontSize.caption },
    badge: { width: 32, height: 32, borderRadius: radii.pill, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' },
    badgeText: { color: colors.accent, fontWeight: fontWeight.bold, fontSize: fontSize.caption },
    scoreCard: { marginBottom: spacing.base },
    teamRow: { marginBottom: spacing.sm },
    scoreText: { color: colors.accent, fontWeight: fontWeight.bold, fontSize: fontSize.h3 },
    resultBanner: { color: colors.accent, fontWeight: fontWeight.bold, fontSize: fontSize.body, textAlign: 'center', marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.surfaceAlt, textTransform: 'capitalize' },
    attemptsText: { color: colors.textMuted, fontSize: fontSize.caption, textAlign: 'center', marginTop: spacing.xs },
    inputRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
    scoreInput: { flex: 1 },
    notes: { marginTop: spacing.sm },
    noResult: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: spacing.md },
    infoText: { color: colors.textSecondary, fontSize: fontSize.small },
    rateBtn: { marginTop: spacing.md },
    responseRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
    responseBtn: { flex: 1 },
    switchBtn: { marginBottom: spacing.md, alignSelf: 'flex-start' },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();

  const [selectedMatchId, setSelectedMatchId] = useState(matchId ?? '');
  const [pickableMatches, setPickableMatches] = useState<MatchPickItem[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [teamA, setTeamA] = useState<Team | null>(null);
  const [teamB, setTeamB] = useState<Team | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [myTeamIds, setMyTeamIds] = useState<string[]>([]);
  const [scores, setScores] = useState(['', '', '', '']);
  const [notes, setNotes] = useState('');
  const [noResult, setNoResult] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const activeMatchId = matchId || selectedMatchId;

  const load = useCallback(async (active: () => boolean, isRefresh = false) => {
    if (isRefresh && active()) setRefreshing(true);
    if (!isSupabaseConfigured) {
      if (active()) { setLoading(false); setRefreshing(false); }
      return;
    }
    try {
      if (!activeMatchId) {
        const [upcomingRes, playedRes] = await Promise.all([
          cachedRpc<MatchPickItem[]>('list_my_matches', { p_tab: 'upcoming', p_limit: 30, p_offset: 0 }),
          cachedRpc<MatchPickItem[]>('list_my_matches', { p_tab: 'played', p_limit: 30, p_offset: 0 }),
        ]);
        const merged = [...(upcomingRes.data ?? []), ...(playedRes.data ?? [])];
        const seen = new Set<string>();
        const list = merged.filter((item) => {
          if (seen.has(item.match_id)) return false;
          seen.add(item.match_id);
          return true;
        });
        if (active()) {
          setPickableMatches(list);
          setMatch(null);
        }
        return;
      }

      const [{ data: matchData, error: matchError }, auth] = await Promise.all([
        supabase
          .from('matches')
          .select('id, status, sport_id, starts_at, ground_name, team_a, team_b')
          .eq('id', activeMatchId)
          .maybeSingle(),
        supabase.auth.getUser(),
      ]);
      if (matchError) throw matchError;
      if (!matchData) {
        if (active()) setMatch(null);
        return;
      }
      const membershipsPromise = auth.data.user
        ? supabase
            .from('team_members')
            .select('team_id')
            .eq('user_id', auth.data.user.id)
            .in('team_id', [matchData.team_a, matchData.team_b])
            .in('role', ['admin', 'captain', 'vice_captain'])
        : Promise.resolve({ data: [] as { team_id: string }[], error: null });
      const [a, b, resultData, membershipsRes] = await Promise.all([
        supabase.from('teams').select('id, name').eq('id', matchData.team_a).maybeSingle(),
        supabase.from('teams').select('id, name').eq('id', matchData.team_b).maybeSingle(),
        supabase.from('match_results').select('submitted_by_team, a_primary, a_secondary, b_primary, b_secondary, winner, notes, status, attempts').eq('match_id', activeMatchId).maybeSingle(),
        membershipsPromise,
      ]);
      if (a.error || b.error || resultData.error) throw a.error ?? b.error ?? resultData.error;
      if (membershipsRes.error) throw membershipsRes.error;
      const memberships = (membershipsRes.data ?? []).map((row) => row.team_id);
      if (!active()) return;
      setMatch(matchData);
      setTeamA(a.data);
      setTeamB(b.data);
      setResult(resultData.data as Result | null);
      setMyTeamIds(memberships);
      if (resultData.data) {
        const r = resultData.data as Result;
        setScores([
          String(r.a_primary),
          r.a_secondary == null ? '' : String(r.a_secondary),
          String(r.b_primary),
          r.b_secondary == null ? '' : String(r.b_secondary),
        ]);
        setNotes(r.notes ?? '');
        setNoResult(r.winner === 'no_result');
      } else {
        setScores(['', '', '', '']);
        setNotes('');
        setNoResult(false);
      }
    } finally {
      if (active()) { setLoading(false); setRefreshing(false); }
    }
  }, [activeMatchId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    void load(() => active, false).catch((error: unknown) => {
      if (!active) return;
      setLoadError(friendlyError(error));
      toast.error(friendlyError(error), tx('Could not load result', 'नतिजा लोड गर्न सकिएन'));
    });
    return () => { active = false; };
  }, [load, toast, tx]));

  const canSubmit = Boolean(
    match &&
    myTeamIds.length &&
    ['scheduled', 'awaiting_result', 'disputed'].includes(match.status) &&
    new Date(match.starts_at) <= new Date() &&
    (!result || result.status === 'disputed'),
  );
  const canRespond = Boolean(
    match &&
    result?.status === 'pending' &&
    myTeamIds.some((id) => id !== result.submitted_by_team),
  );

  const submit = async () => {
    if (!activeMatchId || saving) return;
    const rawScores = [...scores];
    if (noResult) {
      if (rawScores[0].trim() === '') rawScores[0] = '0';
      if (rawScores[2].trim() === '') rawScores[2] = '0';
    }
    const [a, a2, b, b2] = rawScores.map((value) => (value.trim() === '' ? null : Number(value)));
    if (
      a == null ||
      b == null ||
      !Number.isInteger(a) ||
      !Number.isInteger(b) ||
      [a2, b2].some((v) => v != null && !Number.isInteger(v))
    ) {
      showToast.error(tx('Enter whole number scores for both teams. Secondary scores are optional.', 'दुवै टोलीका लागि पूर्ण संख्याको स्कोर भर्नुहोस्। सहायक स्कोर वैकल्पिक हो।'), tx('Invalid score', 'अवैध स्कोर'));
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc('submit_result', {
      p_match_id: activeMatchId,
      p_a_primary: a,
      p_a_secondary: a2,
      p_b_primary: b,
      p_b_secondary: b2,
      p_no_result: noResult,
      p_notes: notes.trim() || null,
    });
    setSaving(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, tx('Could not submit result', 'नतिजा पेश गर्न सकिएन'));
      showToast.error(errMsg, tx('Could not submit result', 'नतिजा पेश गर्न सकिएन'));
      return;
    }
    invalidateMatches();
    toast.success(tx('Match score submitted successfully!', 'खेल स्कोर सफलतापूर्वक पेश भयो!'), tx('Score Submitted', 'स्कोर पेश भयो'));
    void load(() => true, false);
  };

  const respond = async (accept: boolean) => {
    if (!activeMatchId || saving) return;
    setSaving(true);
    const { error } = await supabase.rpc('respond_result', { p_match_id: activeMatchId, p_accept: accept });
    setSaving(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, tx('Could not update result', 'नतिजा अद्यावधिक गर्न सकिएन'));
      showToast.error(errMsg, tx('Could not update result', 'नतिजा अद्यावधिक गर्न सकिएन'));
      return;
    }
    invalidateMatches();
    toast.success(accept ? tx('Match result confirmed!', 'खेल नतिजा पुष्टि भयो!') : tx('Match result disputed.', 'खेल नतिजामा विवाद गरियो।'), tx('Result Updated', 'नतिजा अद्यावधिक भयो'));
    void load(() => true, false);
  };

  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={() => void load(() => true, true)} tintColor={colors.accent} />
  );

  return (
    <Screen
      header={(
        <ScreenHeader
          title={tx('Match result', 'खेल नतिजा')}
          left={<IconButton icon="chevron-back" onPress={navigation.goBack} accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} />}
        />
      )}
      scrollViewProps={{ refreshControl, keyboardShouldPersistTaps: 'handled' }}
    >
      <View style={formColumn}>
        {loading ? (
          <FormSkeleton rows={4} />
        ) : loadError && !match ? (
          <ErrorState title={tx('Could not load the result', 'नतिजा लोड गर्न सकिएन')} message={loadError} onRetry={() => void load(() => true, false)} />
        ) : !match ? (
          pickableMatches.length > 0 ? (
            <>
              <SectionTitle title={tx('Choose a match', 'खेल छान्नुहोस्')} />
              <Text style={styles.subText}>{tx('Select a match to submit, confirm, or inspect its result.', 'नतिजा पेश गर्न, पुष्टि गर्न वा हेर्न खेल छान्नुहोस्।')}</Text>
              {pickableMatches.map((m) => (
                <Card key={m.match_id} onPress={() => setSelectedMatchId(m.match_id)} style={styles.pickCard}>
                  <View style={styles.pickHead}>
                    <Text style={styles.pickTitle} numberOfLines={2}>{m.my_team_name} {tx('vs', 'vs')} {m.opponent_name}</Text>
                    <Pill
                      label={(m.result_status ?? m.status).replace('_', ' ')}
                      variant={m.result_status === 'confirmed' ? 'success' : m.status === 'disputed' ? 'danger' : 'warn'}
                    />
                  </View>
                  <Text style={styles.pickMeta}>
                    {new Date(m.starts_at).toLocaleString()} · {m.ground_name}
                  </Text>
                </Card>
              ))}
            </>
          ) : (
            <EmptyState
              emoji="🏟️"
              title={tx('No match selected', 'कुनै खेल छानिएको छैन')}
              subtitle={tx('Open a scheduled or played match to manage its result.', 'नतिजा व्यवस्थापन गर्न तालिकाबद्ध वा खेलिएको खेल खोल्नुहोस्।')}
              actions={<Button label={tx('My Matches', 'मेरा खेलहरू')} variant="outline" size="sm" onPress={() => navigation.navigate('MyMatches')} />}
            />
          )
        ) : (
          <>
            {!matchId && pickableMatches.length > 1 ? (
              <Button
                label={tx('Switch match', 'खेल फेर्नुहोस्')}
                variant="outline"
                size="sm"
                onPress={() => { setSelectedMatchId(''); setMatch(null); }}
                style={styles.switchBtn}
              />
            ) : null}

            <Text style={styles.subText}>{new Date(match.starts_at).toLocaleString()} · {match.ground_name}</Text>
            <Card style={styles.scoreCard}>
              <ListRow
                style={styles.teamRow}
                avatar={<View style={styles.badge}><Text style={styles.badgeText}>A</Text></View>}
                title={teamA?.name ?? tx('Team A', 'टोली A')}
                actions={<Text style={styles.scoreText}>{result ? `${result.a_primary}${result.a_secondary == null ? '' : ` / ${result.a_secondary}`}` : '—'}</Text>}
                onPress={() => navigation.navigate('TeamProfileDetail', { id: match.team_a })}
              />
              <ListRow
                style={styles.teamRow}
                avatar={<View style={styles.badge}><Text style={styles.badgeText}>B</Text></View>}
                title={teamB?.name ?? tx('Team B', 'टोली B')}
                actions={<Text style={styles.scoreText}>{result ? `${result.b_primary}${result.b_secondary == null ? '' : ` / ${result.b_secondary}`}` : '—'}</Text>}
                onPress={() => navigation.navigate('TeamProfileDetail', { id: match.team_b })}
              />
              <Text style={styles.resultBanner}>
                {result ? `${result.status.replace('_', ' ')} · ${result.winner.replace('_', ' ')}` : tx('No result submitted', 'नतिजा पेश गरिएको छैन')}
              </Text>
              {result?.attempts ? <Text style={styles.attemptsText}>{tx('Submission attempt #', 'पेश गर्ने प्रयास #')}{result.attempts}</Text> : null}
              <GroundLocationActions groundName={match.ground_name} userLocation={userLocation} compact hideTitle />
            </Card>

            {canSubmit ? (
              <>
                <SectionTitle title={result ? tx('Resubmit result', 'नतिजा फेरि पेश गर्नुहोस्') : tx('Submit result', 'नतिजा पेश गर्नुहोस्')} />
                <View style={styles.inputRow}>
                  <Input
                    style={styles.scoreInput}
                    value={scores[0]}
                    onChangeText={(v) => setScores((s) => [v.replace(/\D/g, '').slice(0, 4), s[1], s[2], s[3]])}
                    keyboardType="number-pad"
                    returnKeyType="next"
                    maxLength={4}
                    label={`${teamA?.name ?? tx('Team A', 'टोली A')} ${tx('score', 'स्कोर')}`}
                    placeholder="0"
                  />
                  <Input
                    style={styles.scoreInput}
                    value={scores[1]}
                    onChangeText={(v) => setScores((s) => [s[0], v.replace(/\D/g, '').slice(0, 2), s[2], s[3]])}
                    keyboardType="number-pad"
                    returnKeyType="next"
                    maxLength={2}
                    label={tx('Secondary', 'सहायक')}
                    placeholder={tx('Optional', 'वैकल्पिक')}
                  />
                </View>
                <View style={styles.inputRow}>
                  <Input
                    style={styles.scoreInput}
                    value={scores[2]}
                    onChangeText={(v) => setScores((s) => [s[0], s[1], v.replace(/\D/g, '').slice(0, 4), s[3]])}
                    keyboardType="number-pad"
                    returnKeyType="next"
                    maxLength={4}
                    label={`${teamB?.name ?? tx('Team B', 'टोली B')} ${tx('score', 'स्कोर')}`}
                    placeholder="0"
                  />
                  <Input
                    style={styles.scoreInput}
                    value={scores[3]}
                    onChangeText={(v) => setScores((s) => [s[0], s[1], s[2], v.replace(/\D/g, '').slice(0, 2)])}
                    keyboardType="number-pad"
                    returnKeyType="done"
                    maxLength={2}
                    label={tx('Secondary', 'सहायक')}
                    placeholder={tx('Optional', 'वैकल्पिक')}
                  />
                </View>
                <TextArea
                  value={notes}
                  onChangeText={setNotes}
                  placeholder={tx('Optional note', 'वैकल्पिक टिप्पणी')}
                  maxLength={200}
                  label={tx('Note', 'टिप्पणी')}
                  style={styles.notes}
                />
                <TouchableOpacity
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: noResult }}
                  accessibilityLabel={tx('No result, match abandoned or not played', 'नतिजा छैन, खेल रद्द वा नखेलेको')}
                  style={styles.noResult}
                  onPress={() => setNoResult((value) => !value)}
                >
                  <Ionicons name={noResult ? 'checkbox' : 'square-outline'} size={18} color={colors.accent} />
                  <Text style={styles.infoText}>{tx('No result (abandoned or no result)', 'नतिजा छैन (रद्द वा नतिजाविहीन)')}</Text>
                </TouchableOpacity>
                <Button
                  label={tx('Submit score', 'स्कोर पेश गर्नुहोस्')}
                  variant="primary"
                  block
                  loading={saving}
                  disabled={saving}
                  accessibilityLabel={tx('Submit score', 'स्कोर पेश गर्नुहोस्')}
                  onPress={() => void submit()}
                />
              </>
            ) : null}

            {canRespond ? (
              <View style={styles.responseRow}>
                <Button
                  label={tx('Dispute', 'विवाद')}
                  variant="danger"
                  style={styles.responseBtn}
                  loading={saving}
                  disabled={saving}
                  accessibilityLabel={tx('Dispute match result', 'खेल नतिजामा विवाद गर्नुहोस्')}
                  onPress={() => void respond(false)}
                />
                <Button
                  label={tx('Confirm result', 'नतिजा पुष्टि गर्नुहोस्')}
                  variant="primary"
                  style={styles.responseBtn}
                  loading={saving}
                  disabled={saving}
                  accessibilityLabel={tx('Confirm match result', 'खेल नतिजा पुष्टि गर्नुहोस्')}
                  onPress={() => void respond(true)}
                />
              </View>
            ) : null}

            {!canSubmit && !canRespond && result?.status === 'pending' ? (
              <Text style={styles.infoText}>{tx('Result submitted — waiting for the opposing team captain to confirm or dispute.', 'नतिजा पेश भयो — प्रतिद्वन्द्वी टोली कप्तानले पुष्टि वा विवाद गर्न बाँकी छ।')}</Text>
            ) : null}
            {!canSubmit && !canRespond && result?.status === 'confirmed' ? (
              <Text style={styles.infoText}>{tx('This result is confirmed.', 'यो नतिजा पुष्टि भएको छ।')}</Text>
            ) : null}
            {match.status === 'completed' && result?.status === 'confirmed' ? (
              <Button
                label={tx('Rate the opposing team', 'प्रतिद्वन्द्वी टोली मूल्याङ्कन गर्नुहोस्')}
                variant="primary"
                block
                style={styles.rateBtn}
                accessibilityLabel={tx('Rate opposing team', 'प्रतिद्वन्द्वी टोली मूल्याङ्कन गर्नुहोस्')}
                onPress={() => navigation.navigate('MatchRating', { matchId: match.id })}
              />
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}
