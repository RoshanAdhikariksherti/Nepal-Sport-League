import React, { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { radii, control, type ThemeColors } from '@/theme/colors';
import { Button, Card, Chip, ErrorState, IconButton, MetricCard, Screen, SectionTitle } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { ListSkeleton } from '@/components/shimmer';
import { friendlyError } from '@/lib/errors';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useLanguage, type Language } from '@/lib/i18n';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';

type League = {
  id: string;
  name: string;
  status: string;
  description: string | null;
  starts_on: string;
  ends_on: string;
};
type Team = { id: string; name: string };

function extractVenueName(description?: string | null): string | null {
  if (!description) return null;
  const match = description.match(/Venue:\s*([^·—\n]+)/i);
  const name = match?.[1]?.trim();
  return name ? name : null;
}

function statusLabel(s: string, tx: (en: string, ne: string) => string): string {
  const cap = s.charAt(0).toUpperCase() + s.slice(1);
  const ne = s === 'all' ? 'सबै' : s === 'upcoming' ? 'आगामी' : s === 'active' ? 'सक्रिय' : s === 'finished' ? 'सम्पन्न' : s === 'cancelled' ? 'रद्द' : cap;
  return tx(cap, ne);
}

type DashStyles = ReturnType<typeof buildDashStyles>;

function buildDashStyles(colors: ThemeColors) {
  return StyleSheet.create({
    header: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    offlineBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: colors.warningSoft,
    },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
    switcher: { flexGrow: 0, marginBottom: 12 },
    switcherRow: { flexDirection: 'row', gap: 8 },
    tourCard: { padding: 16, marginBottom: 16 },
    status: { fontSize: 12, marginTop: 4 },
    metricsGrid: { flexDirection: 'row', gap: 8, marginBottom: 16 },
    quickActions: { flexDirection: 'row', gap: 8, marginBottom: 18, flexWrap: 'wrap' },
    teamRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      minHeight: control.touchTargetMin,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
      marginBottom: 6,
    },
    teamName: { flex: 1, fontSize: 14, fontWeight: 'bold' },
    pressed: { opacity: 0.9 },
  });
}

type TeamRowProps = {
  team: Team;
  styles: DashStyles;
  colors: ThemeColors;
  language: Language;
  onPress: (team: Team) => void;
};

const TeamRow = memo(function TeamRow({ team, styles, colors, language, onPress }: TeamRowProps) {
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${tx('View team', 'टोली हेर्नुहोस्')} ${team.name}`}
      onPress={() => onPress(team)}
      style={({ pressed }) => [styles.teamRow, pressed && styles.pressed]}
    >
      <Ionicons name="shield-outline" size={18} color={colors.primary} />
      <Text style={[styles.teamName, { color: colors.text }]} numberOfLines={2}>{team.name}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
});

export default function TournamentDashboardScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const navigation = useAppNavigation();
  const params = useLocalSearchParams<{ id?: string }>();
  const { location: userLocation } = useLiveUserLocation(false);
  const { isOnline } = useNetworkStatus();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const [selectedId, setSelectedId] = useState('');
  const [availableTournaments, setAvailableTournaments] = useState<League[]>([]);
  const [tournament, setTournament] = useState<League | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [matchCount, setMatchCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const activeId = params.id ? String(params.id) : selectedId;

  const styles = useMemo(() => buildDashStyles(colors), [colors]);

  const loadDashboard = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      try {
        let league: League | null = null;

        if (!params.id) {
          const { data: listRows, error: listErr } = await supabase
            .from('leagues')
            .select('id, name, status, description, starts_on, ends_on')
            .neq('status', 'cancelled')
            .order('starts_on', { ascending: true })
            .limit(16);
          if (listErr) throw listErr;
          const rows = (listRows as League[] | null) ?? [];
          setAvailableTournaments(rows);
          if (activeId) {
            league = rows.find((r) => r.id === activeId) ?? rows[0] ?? null;
          } else {
            league = rows.find((r) => r.status === 'active') ?? rows[0] ?? null;
          }
          if (league && league.id !== selectedId) {
            setSelectedId(league.id);
          }
        } else {
          const { data, error } = await supabase
            .from('leagues')
            .select('id, name, status, description, starts_on, ends_on')
            .eq('id', String(params.id))
            .maybeSingle();
          if (error) throw error;
          league = (data as League) ?? null;
        }

        setTournament(league);

        if (league) {
          const [ltRes, matchesRes] = await Promise.all([
            supabase
              .from('league_teams')
              .select('team_id')
              .eq('league_id', league.id)
              .limit(32),
            supabase
              .from('matches')
              .select('id', { count: 'exact', head: true })
              .eq('league_id', league.id),
          ]);
          setMatchCount(matchesRes.count ?? 0);
          const ids = (ltRes.data ?? []).map((row) => row.team_id);
          if (ids.length) {
            const { data: teamsData } = await supabase.from('teams').select('id, name').in('id', ids);
            setTeams((teamsData as Team[] | null) ?? []);
          } else {
            setTeams([]);
          }
        } else {
          setTeams([]);
          setMatchCount(0);
        }
      } catch (err) {
        setLoadError(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeId, params.id, selectedId],
  );

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard]),
  );

  const handleOpenTeam = useCallback(
    (team: Team) => router.push({ pathname: '/teamprofiledetailscreen', params: { id: team.id } }),
    [router],
  );

  const header = (
    <View style={styles.header}>
      <IconButton
        variant="ghost"
        icon="chevron-back"
        accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
        onPress={navigation.goBack}
      />
      <Text style={[styles.title, { color: colors.text }]}>{tx('Tournament Dashboard', 'प्रतियोगिता ड्यासबोर्ड')}</Text>
      <IconButton
        variant="ghost"
        icon="refresh"
        accessibilityLabel={tx('Refresh dashboard', 'ड्यासबोर्ड ताजा गर्नुहोस्')}
        onPress={() => void loadDashboard(true)}
      />
    </View>
  );

  const venueName = extractVenueName(tournament?.description);

  return (
    <Screen header={header} scroll={false}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadDashboard(true)}
            tintColor={colors.accent}
          />
        }
      >
        {!isOnline && (tournament || teams.length) ? (
          <View style={styles.offlineBar} accessibilityRole="alert">
            <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
            <Text style={styles.offlineText}>
              {tx('Offline — showing cached dashboard.', 'अफलाइन — भण्डारित ड्यासबोर्ड देखाइँदैछ।')}
            </Text>
          </View>
        ) : null}
        {loading ? (
          <ListSkeleton rows={4} />
        ) : loadError ? (
          <ErrorState
            title={tx('Could not load dashboard', 'ड्यासबोर्ड लोड गर्न सकिएन')}
            message={loadError}
            onRetry={() => void loadDashboard()}
          />
        ) : (
          <>
            {!params.id && availableTournaments.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.switcher} contentContainerStyle={styles.switcherRow}>
                {availableTournaments.map((item) => (
                  <Chip
                    key={item.id}
                    label={item.name}
                    selected={tournament?.id === item.id}
                    onPress={() => setSelectedId(item.id)}
                  />
                ))}
              </ScrollView>
            ) : null}

            {tournament ? (
              <Card style={styles.tourCard}>
                <Text style={{ color: colors.text, fontSize: 20, fontWeight: 'bold' }}>
                  {tournament.name}
                </Text>
                <Text style={[styles.status, { color: colors.textSecondary }]}>
                  {new Date(tournament.starts_on).toLocaleDateString()} →{' '}
                  {new Date(tournament.ends_on).toLocaleDateString()} · {statusLabel(tournament.status, tx)}
                </Text>
                {tournament.description ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 8, lineHeight: 18 }}>
                    {tournament.description}
                  </Text>
                ) : null}
                {venueName ? (
                  <GroundLocationActions groundName={venueName} userLocation={userLocation} />
                ) : null}
              </Card>
            ) : (
              <Card style={styles.tourCard}>
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                  {tx('No tournament yet. Create one to see its dashboard here.', 'अहिलेसम्म कुनै प्रतियोगिता छैन। ड्यासबोर्ड हेर्न एउटा बनाउनुहोस्।')}
                </Text>
                <Button
                  label={tx('Create Tournament', 'प्रतियोगिता बनाउनुहोस्')}
                  variant="primary"
                  size="sm"
                  onPress={() => router.push('/createtournamentscreen')}
                  style={{ marginTop: 12 }}
                />
              </Card>
            )}

            <View style={styles.metricsGrid}>
              <MetricCard label={tx('Teams', 'टोलीहरू')} value={teams.length} note={tx(`${teams.length} registered`, `${teams.length} दर्ता`)} style={{ flex: 1 }} />
              <MetricCard label={tx('Fixtures', 'तालिका')} value={matchCount} note={tx('Scheduled', 'तालिकाबद्ध')} style={{ flex: 1 }} />
              <MetricCard label={tx('Status', 'स्थिति')} value={tournament?.status ? statusLabel(tournament.status, tx) : 'N/A'} style={{ flex: 1 }} />
            </View>

            {tournament ? (
              <View style={styles.quickActions}>
                <Button
                  label={tx('Details', 'विवरण')}
                  variant="outline"
                  size="sm"
                  onPress={() => router.push({ pathname: '/tournamentdetailsscreen', params: { id: tournament.id } })}
                  style={{ flex: 1 }}
                />
                <Button
                  label={tx('Bracket', 'ब्राकेट')}
                  variant="outline"
                  size="sm"
                  onPress={() => router.push({ pathname: '/bracketscreen', params: { id: tournament.id } })}
                  style={{ flex: 1 }}
                />
                <Button
                  label={tx('Fixtures', 'तालिका')}
                  variant="outline"
                  size="sm"
                  onPress={() => router.push({ pathname: '/fixturesscreen', params: { id: tournament.id } })}
                  style={{ flex: 1 }}
                />
                <Button
                  label={tx('Standings', 'अङ्कतालिका')}
                  variant="primary"
                  size="sm"
                  onPress={() => router.push({ pathname: '/leaguestandingsscreen', params: { leagueId: tournament.id } })}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}

            <SectionTitle title={tx('Teams', 'टोलीहरू')} subtitle={tx(`${teams.length} teams`, `${teams.length} टोली`)} />
            {teams.length > 0 ? (
              teams.map((t) => (
                <TeamRow
                  key={t.id}
                  team={t}
                  styles={styles}
                  colors={colors}
                  language={language}
                  onPress={handleOpenTeam}
                />
              ))
            ) : (
              <Text style={{ color: colors.textMuted, fontSize: 13, paddingVertical: 12 }}>
                {tx('No teams registered yet.', 'अहिलेसम्म कुनै टोली दर्ता भएको छैन।')}
              </Text>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
