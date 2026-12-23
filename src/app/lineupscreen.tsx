import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Avatar, Button, EmptyState, ErrorState, Select, showToast, useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';
import { getImageUrl } from '@/lib/storage';
import { teamRoleLabel } from '@/lib/team-roles';
import { useLanguage } from '@/lib/i18n';
import { useNetworkStatus } from '@/hooks/use-network-status';

type MatchRow = {
  id: string;
  team_a: string;
  team_b: string;
  status: string;
  starts_at: string;
  players_per_side: number;
  ground_name: string;
  ground_id: string | null;
  lat: number | null;
  lng: number | null;
};

type UpcomingChoice = {
  match_id: string;
  my_team_name: string;
  opponent_name: string;
  starts_at: string;
  ground_name: string;
};

type SquadMember = {
  user_id: string | null;
  display_name: string;
  avatar_path?: string | null;
  avatar_url?: string | null;
  role: string;
  position: string | null;
  matches_played: number | null;
};

type TeamRow = { team_id: string; role: string };

export default function LineupScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: commonStyles.header,
        headerTitle: commonStyles.headerTitle,
        saveText: { color: colors.accent, fontWeight: 'bold' },
        content: { padding: 16, paddingBottom: 40 },
        summary: {
          backgroundColor: colors.surface,
          borderRadius: 12,
          padding: 14,
          marginBottom: 14,
          borderWidth: 1,
          borderColor: colors.border,
        },
        teamName: { color: colors.text, fontSize: 15, fontWeight: 'bold' },
        meta: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
        notice: { color: colors.textSecondary, fontSize: 12, marginTop: 10, lineHeight: 17 },
        sectionHead: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
          marginTop: 6,
          gap: 8,
        },
        sectionTitle: { color: colors.accent, fontSize: 13, fontWeight: 'bold' },
        quickBtns: { flexDirection: 'row', gap: 10 },
        quickLink: { color: colors.accent, fontSize: 12, fontWeight: '700' },
        playerRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 12,
          marginBottom: 8,
          borderWidth: 1,
          borderColor: colors.border,
        },
        playerCopy: { flex: 1 },
        playerName: { color: colors.text, fontSize: 14, fontWeight: '600' },
        playerMeta: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
        dropdownRow: { gap: 12, paddingVertical: 2, paddingRight: 4, marginBottom: 10 },
        dropdownItem: { width: 160, marginBottom: 0 },
        empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 24 },
      }),
    [colors],
  );

  const { matchId: routeMatchId } = useLocalSearchParams<{ matchId?: string }>();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const { isOnline } = useNetworkStatus();
  const [selectedMatchId, setSelectedMatchId] = useState(routeMatchId ?? '');
  const [upcomingMatches, setUpcomingMatches] = useState<UpcomingChoice[]>([]);
  const [match, setMatch] = useState<MatchRow | null>(null);
  const [myTeamId, setMyTeamId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [squad, setSquad] = useState<SquadMember[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [spotCount, setSpotCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(
    async (active: () => boolean) => {
      if (!isSupabaseConfigured) {
        if (active()) {
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }

      const activeMatchId = selectedMatchId || routeMatchId || '';
      if (!activeMatchId) {
        const { data: upcomingData, error: upcomingErr } = await supabase.rpc('list_my_matches', {
          p_tab: 'upcoming',
          p_limit: 20,
          p_offset: 0,
        });
        if (!active()) return;
        if (!upcomingErr) {
          setUpcomingMatches((upcomingData ?? []) as UpcomingChoice[]);
        }
        setMatch(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const [matchResult, auth] = await Promise.all([
        supabase
          .from('matches')
          .select('id, team_a, team_b, status, starts_at, players_per_side, ground_name, ground_id, lat, lng')
          .eq('id', activeMatchId)
          .maybeSingle(),
        supabase.auth.getUser(),
      ]);
      if (matchResult.error) throw matchResult.error;
      const row = matchResult.data as MatchRow | null;
      const userId = auth.data.user?.id;
      if (!row || !userId) {
        if (active()) {
          setMatch(null);
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      const { data: memberships, error: membershipError } = await supabase
        .from('team_members')
        .select('team_id, role')
        .eq('user_id', userId)
        .in('team_id', [row.team_a, row.team_b])
        .in('role', ['admin', 'captain', 'coach']);
      if (membershipError) throw membershipError;
      const adminTeam = ((memberships ?? []) as TeamRow[])[0];
      if (!adminTeam) {
        if (active()) {
          setMatch(row);
          setMyTeamId('');
          setSquad([]);
          setSelected([]);
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      const [squadResult, lineupResult, teamResult] = await Promise.all([
        supabase.rpc('get_team_squad', { p_team_id: adminTeam.team_id }),
        supabase
          .from('match_players')
          .select('user_id, source')
          .eq('match_id', row.id)
          .eq('team_id', adminTeam.team_id),
        supabase.from('teams').select('name').eq('id', adminTeam.team_id).maybeSingle(),
      ]);
      if (squadResult.error) throw squadResult.error;
      if (lineupResult.error) throw lineupResult.error;

      const rawSquad = (squadResult.data ?? []) as SquadMember[];
      const withAvatars = await Promise.all(
        rawSquad.map(async (m) => ({
          ...m,
          avatar_url: m.avatar_path ? await getImageUrl('avatars', m.avatar_path).catch(() => null) : null,
        })),
      );

      const lineupRows = (lineupResult.data ?? []) as { user_id: string; source: string }[];
      if (!active()) return;
      setMatch(row);
      setMyTeamId(adminTeam.team_id);
      setTeamName(teamResult.data?.name ?? tx('Your team', 'तपाईंको टोली'));
      setSquad(withAvatars);
      setSelected(lineupRows.filter((item) => item.source === 'team').map((item) => item.user_id));
      setSpotCount(lineupRows.filter((item) => item.source === 'spot').length);
      setNowMs(Date.now());
      setLoading(false);
      setRefreshing(false);
    },
    [routeMatchId, selectedMatchId],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setLoadError(null);
      void load(() => active)
        .catch((error: unknown) => {
          if (active) setLoadError(friendlyError(error));
        })
        .finally(() => {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        });
      return () => {
        active = false;
      };
    }, [load]),
  );

  const editable = Boolean(
    match && myTeamId && match.status === 'scheduled' && new Date(match.starts_at).getTime() > nowMs,
  );
  const maxPlayers = match ? Math.max(0, match.players_per_side - spotCount) : 0;

  const toggle = (userId: string) => {
    if (!editable) return;
    setSelected((current) => {
      if (current.includes(userId)) return current.filter((id) => id !== userId);
      if (current.length >= maxPlayers) {
        showToast.info(tx(
            `This match allows ${match?.players_per_side ?? 0} players per side${spotCount ? ` (including ${spotCount} open-spot player${spotCount === 1 ? '' : 's'})` : ''}.`,
            `यो खेलमा प्रति टोली ${match?.players_per_side ?? 0} खेलाडी अनुमति छ${spotCount ? ` (खाली स्थानका ${spotCount} खेलाडी सहित)` : ''}।`,
          ), tx('Lineup is full', 'लाइनअप भरियो'));
        return current;
      }
      return [...current, userId];
    });
  };

  const autoFill = () => {
    if (!editable) return;
    const availableIds = squad.map((m) => m.user_id).filter((id): id is string => Boolean(id));
    setSelected(availableIds.slice(0, maxPlayers));
  };

  const save = async () => {
    if (!match || !editable || saving) return;
    setSaving(true);
    const { error } = await supabase.rpc('set_match_lineup', {
      p_match_id: match.id,
      p_user_ids: selected,
    });
    setSaving(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, tx('Could not save lineup', 'लाइनअप सुरक्षित गर्न सकिएन'));
      return;
    }
    const msg = tx(`${selected.length} player${selected.length === 1 ? '' : 's'} selected for this match.`, `यो खेलका लागि ${selected.length} खेलाडी चयन गरियो।`);
    toast.success(msg, tx('Lineup Saved', 'लाइनअप सुरक्षित भयो'));
    navigation.goBack();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
          onPress={() => {
            if (!routeMatchId && selectedMatchId) {
              setSelectedMatchId('');
              setMatch(null);
            } else {
              navigation.goBack();
            }
          }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('Match lineup', 'खेल लाइनअप')}</Text>
        {editable ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Save lineup', 'लाइनअप सुरक्षित')} onPress={() => void save()} disabled={saving}>
            <Text style={styles.saveText}>{saving ? tx('Saving…', 'सुरक्षित गर्दै…') : tx('Save', 'सुरक्षित')}</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 36 }} />
        )}
      </View>

      {!isOnline ? (
        <View
          accessibilityRole="alert"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginHorizontal: 16,
            marginTop: 8,
            padding: 12,
            borderRadius: 10,
            backgroundColor: colors.warningSoft,
          }}
        >
          <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
          <Text style={{ flex: 1, color: colors.warning, fontSize: 12, fontWeight: '700' }}>
            {tx('You are offline.', 'तपाईं अफलाइन हुनुहुन्छ।')}
          </Text>
        </View>
      ) : null}

      {loading ? (
        <FormSkeleton rows={5} />
      ) : loadError ? (
        <ErrorState
          title={tx('Could not load lineup', 'लाइनअप लोड गर्न सकिएन')}
          message={loadError}
          retryLabel={tx('Retry', 'फेरि प्रयास')}
          onRetry={() => {
            setLoading(true);
            setLoadError(null);
            void load(() => true).catch((error: unknown) => setLoadError(friendlyError(error)));
          }}
        />
      ) : !selectedMatchId && !routeMatchId ? (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                setLoadError(null);
                void load(() => true).catch((error: unknown) => setLoadError(friendlyError(error)));
              }}
              tintColor={colors.accent}
            />
          }
        >
          <Text style={[styles.sectionTitle, { marginBottom: 10 }]}>{tx('Select an upcoming match', 'आगामी खेल छान्नुहोस्')}</Text>
          {upcomingMatches.length === 0 ? (
            <EmptyState
              emoji="📋"
              title={tx('No upcoming scheduled matches', 'कुनै आगामी तालिकाबद्ध खेल छैन')}
              subtitle={tx('Schedule or accept a challenge first to set your starting lineup.', 'सुरुवाती लाइनअप सेट गर्न पहिले खेल तालिका बनाउनुहोस् वा चुनौती स्वीकार गर्नुहोस्।')}
              actions={
                <Button
                  label={tx('View Open Challenges', 'खुला चुनौतीहरू हेर्नुहोस्')}
                  variant="primary"
                  size="sm"
                  onPress={() => navigation.navigate('OpenChallenges')}
                />
              }
            />
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
              <Select
                label={tx('Upcoming match', 'आगामी खेल')}
                style={styles.dropdownItem}
                value={selectedMatchId || null}
                options={upcomingMatches.map((m) => ({
                  value: m.match_id,
                  label: `${m.my_team_name} ${tx('vs', 'vs')} ${m.opponent_name}`,
                  sublabel: `${new Date(m.starts_at).toLocaleString()} · ${m.ground_name}`,
                  icon: 'football-outline',
                }))}
                onChange={(value) => {
                  setLoading(true);
                  setSelectedMatchId(value);
                }}
                placeholder={tx('Select a match', 'खेल छान्नुहोस्')}
                searchable
              />
            </ScrollView>
          )}
        </ScrollView>
      ) : !match ? (
        <Text style={styles.empty}>{tx('Match could not be found.', 'खेल फेला पार्न सकिएन।')}</Text>
      ) : !myTeamId ? (
        <View style={[styles.content, formColumn]}>
          <View style={styles.summary}>
            <Text style={styles.teamName}>{match.ground_name}</Text>
            <Text style={styles.meta}>{new Date(match.starts_at).toLocaleString()}</Text>
            <GroundLocationActions
              groundId={match.ground_id}
              groundName={match.ground_name}
              lat={match.lat != null ? Number(match.lat) : null}
              lng={match.lng != null ? Number(match.lng) : null}
              userLocation={userLocation}
              compact
            />
          </View>
          <Text style={styles.empty}>{tx('Only a team admin or captain can set the lineup for this match.', 'यस खेलको लाइनअप केवल टोली एडमिन वा कप्तानले मात्र सेट गर्न सक्छन्।')}</Text>
        </View>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={squad}
          keyExtractor={(item, index) => `${item.user_id ?? 'private'}-${index}`}
          contentContainerStyle={[styles.content, formColumn]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                setLoadError(null);
                void load(() => true).catch((error: unknown) => setLoadError(friendlyError(error)));
              }}
              tintColor={colors.accent}
            />
          }
          ListHeaderComponent={
            <>
              <View style={styles.summary}>
                <Text style={styles.teamName}>{teamName}</Text>
                <Text style={styles.meta}>
                  {new Date(match.starts_at).toLocaleString()} · {match.ground_name}
                </Text>
                <Text style={styles.meta}>
                  {selected.length} {tx('of', 'मध्येबाट')} {maxPlayers} {tx('selected', 'चयनित')} · {match.players_per_side} {tx('players per side', 'प्रति टोली खेलाडी')}
                </Text>
                {!editable ? (
                  <Text style={styles.notice}>
                    {tx('This lineup can no longer be changed because the match is not scheduled or has already started.', 'यो खेल तालिकाबद्ध नभएको वा पहिले नै सुरु भएकोले लाइनअप अब परिवर्तन गर्न सकिँदैन।')}
                  </Text>
                ) : null}
                <GroundLocationActions
                  groundId={match.ground_id}
                  groundName={match.ground_name}
                  lat={match.lat != null ? Number(match.lat) : null}
                  lng={match.lng != null ? Number(match.lng) : null}
                  userLocation={userLocation}
                  compact
                />
              </View>

              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>{tx('Squad', 'स्क्वाड')} ({squad.length})</Text>
                {editable && squad.length > 0 ? (
                  <View style={styles.quickBtns}>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Auto-fill lineup', 'लाइनअप स्वतः भर्नुहोस्')} onPress={autoFill}>
                      <Text style={styles.quickLink}>{tx('Auto-fill', 'स्वतः भर्नुहोस्')}</Text>
                    </TouchableOpacity>
                    {selected.length > 0 ? (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Clear lineup', 'लाइनअप खाली')} onPress={() => setSelected([])}>
                        <Text style={[styles.quickLink, { color: colors.textMuted }]}>{tx('Clear', 'खाली गर्नुहोस्')}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </>
          }
          renderItem={({ item: member, index }) => {
            const checked = Boolean(member.user_id && selected.includes(member.user_id));
            return (
              <TouchableOpacity
                accessibilityRole="checkbox"
                accessibilityState={{ checked, disabled: !editable || !member.user_id }}
                disabled={!editable || !member.user_id}
                style={[styles.playerRow, checked && { borderColor: colors.accent }]}
                onPress={() => {
                  if (member.user_id) toggle(member.user_id);
                }}
              >
                <Ionicons
                  name={checked ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={checked ? colors.accent : colors.textMuted}
                />
                <Avatar name={member.display_name} imageUrl={member.avatar_url} size="sm" />
                <View style={styles.playerCopy}>
                  <Text style={styles.playerName} numberOfLines={1}>
                    {member.display_name}
                  </Text>
                  <Text style={styles.playerMeta}>
                    {[teamRoleLabel(member.role), member.position].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={styles.playerMeta}>{member.matches_played ?? 0} {tx('played', 'खेलेको')}</Text>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={<Text style={styles.empty}>{tx('No squad members available.', 'कुनै स्क्वाड सदस्य उपलब्ध छैन।')}</Text>}
        />
      )}
    </SafeAreaView>
  );
}
