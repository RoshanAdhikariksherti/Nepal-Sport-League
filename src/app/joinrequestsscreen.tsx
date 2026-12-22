import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Button, EmptyState, showToast, useToast } from '@/components/ui';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { useLanguage } from '@/lib/i18n';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type JoinRequest = {
  request_id: string;
  user_id: string;
  display_name: string;
  position: string | null;
  skill: string | null;
  matches_played: number;
  reliability_pct: number | null;
  message: string | null;
  created_at: string;
};

type SpotRequest = {
  request_id: string;
  spot_post_id: string;
  match_id: string;
  starts_at: string;
  user_id: string;
  display_name: string;
  position: string | null;
  matches_played: number;
  reliability_pct: number | null;
  message: string | null;
  created_at: string;
};

type AdminTeamOption = { team_id: string; name: string; role: string };

export default function JoinRequestsScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: commonStyles.header,
        headerTitle: commonStyles.headerTitle,
        content: { padding: 16, flexGrow: 1 },
        pickerRow: { gap: 8, paddingBottom: 12 },
        chip: {
          backgroundColor: colors.surface,
          borderRadius: 16,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderWidth: 1,
          borderColor: colors.border,
        },
        chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
        chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
        sectionHeader: { color: colors.accent, fontSize: 13, fontWeight: 'bold', marginBottom: 10, marginTop: 6 },
        reqCard: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 14,
          marginBottom: 14,
          borderWidth: 1,
          borderColor: colors.border,
        },
        reqGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
        reqGridMulti: { justifyContent: 'space-between' },
        userHeader: { flexDirection: 'row', alignItems: 'center' },
        avatar: {
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: colors.surfaceAlt,
          justifyContent: 'center',
          alignItems: 'center',
        },
        avatarText: commonStyles.avatarText,
        userCopy: { flex: 1, marginLeft: 10 },
        userName: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
        userMeta: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
        userMsg: { color: colors.textSecondary, fontSize: 12, fontStyle: 'italic', marginVertical: 8 },
        btnRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
        declineBtn: {
          flex: 1,
          backgroundColor: colors.surfaceAlt,
          paddingVertical: 9,
          borderRadius: 6,
          alignItems: 'center',
        },
        declineText: { color: colors.danger, fontWeight: 'bold', fontSize: 12 },
        acceptBtn: {
          flex: 1,
          backgroundColor: colors.accent,
          paddingVertical: 9,
          borderRadius: 6,
          alignItems: 'center',
        },
        acceptText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 12 },
        empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 18 },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const toast = useToast();
  const { columns } = useResponsive();
  const { teamId: routeTeamId } = useLocalSearchParams<{ teamId?: string }>();
  const [selectedTeamId, setSelectedTeamId] = useState(routeTeamId ?? '');
  const [adminTeams, setAdminTeams] = useState<AdminTeamOption[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [spotRequests, setSpotRequests] = useState<SpotRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');

  const loadRequests = useCallback(
    async (active: () => boolean) => {
      if (!isSupabaseConfigured) {
        if (active()) {
          setJoinRequests([]);
          setSpotRequests([]);
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }

      let teamsList: AdminTeamOption[] = [];
      const { data: authData } = await supabase.auth.getUser();
      if (authData.user) {
        const myRes = await supabase.rpc('list_my_teams');
        if (!myRes.error && myRes.data) {
          teamsList = (myRes.data as AdminTeamOption[]).filter((t) => hasTeamAdminRole(t.role));
        }
      }
      if (!active()) return;
      setAdminTeams(teamsList);

      const targetId = selectedTeamId || routeTeamId || teamsList[0]?.team_id || '';
      if (targetId && targetId !== selectedTeamId) setSelectedTeamId(targetId);

      if (!targetId) {
        setJoinRequests([]);
        setSpotRequests([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const [joins, spots] = await Promise.all([
        supabase.rpc('list_join_requests', { p_team_id: targetId }),
        supabase.rpc('list_spot_requests', { p_team_id: targetId }),
      ]);
      if (!active()) return;
      if (joins.error) throw joins.error;
      if (spots.error) throw spots.error;
      setJoinRequests((joins.data ?? []) as JoinRequest[]);
      setSpotRequests((spots.data ?? []) as SpotRequest[]);
      setLoading(false);
      setRefreshing(false);
    },
    [routeTeamId, selectedTeamId],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (joinRequests.length === 0 && spotRequests.length === 0 ? true : prev));
      void loadRequests(() => active).catch((error: unknown) => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
          showToast.error(friendlyError(error), tx('Could not load requests', 'अनुरोधहरू लोड गर्न सकिएन'));
        }
      });
      // Live: refetch when new join/spot requests arrive for the selected team.
      let scheduled: ReturnType<typeof debounce> | null = null;
      let channel: ReturnType<typeof supabase.channel> | null = null;
      const teamId = selectedTeamId || routeTeamId;
      if (isSupabaseConfigured && teamId) {
        scheduled = debounce(() => { if (active) void loadRequests(() => true); }, 1000);
        channel = supabase
          .channel(`join-requests:${teamId}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'team_join_requests', filter: `team_id=eq.${teamId}` }, () => { scheduled?.run(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'spot_requests' }, () => { scheduled?.run(); })
          .subscribe(realtimeStatusLogger('join-requests'));
      }
      return () => {
        active = false;
        scheduled?.cancel();
        if (channel) void supabase.removeChannel(channel);
      };
    }, [loadRequests, joinRequests.length, spotRequests.length, selectedTeamId, routeTeamId]),
  );

  const decide = async (id: string, kind: 'join' | 'spot', accept: boolean) => {
    setBusyId(id);
    const { error } =
      kind === 'join'
        ? await supabase.rpc('decide_join_request', { p_request_id: id, p_accept: accept })
        : await supabase.rpc('decide_spot_request', { p_request_id: id, p_accept: accept });
    setBusyId('');
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, tx('Could not update request', 'अनुरोध अद्यावधिक गर्न सकिएन'));
      return;
    }
    if (kind === 'join') setJoinRequests((current) => current.filter((item) => item.request_id !== id));
    else setSpotRequests((current) => current.filter((item) => item.request_id !== id));
    const title = accept ? tx('Request accepted', 'अनुरोध स्वीकार भयो') : tx('Request declined', 'अनुरोध अस्वीकार भयो');
    const msg = accept
      ? kind === 'join'
        ? tx('Player added to team!', 'खेलाडी टोलीमा थपियो!')
        : tx('Player added to match!', 'खेलाडी खेलमा थपियो!')
      : tx('The request was declined.', 'अनुरोध अस्वीकार गरियो।');
    toast.success(msg, title);
  };

  const renderRequest = (item: JoinRequest | SpotRequest, kind: 'join' | 'spot') => (
    <View key={item.request_id} style={[styles.reqCard, { width: columns > 1 ? '47%' : '100%' }]}>
      <TouchableOpacity
        accessibilityRole="button"
        style={styles.userHeader}
        onPress={() => navigation.navigate('SinglePlayerProfile', { id: item.user_id })}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {item.display_name
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase())
              .join('')}
          </Text>
        </View>
        <View style={styles.userCopy}>
          <Text style={styles.userName}>{item.display_name}</Text>
          <Text style={styles.userMeta}>
            {[
              item.position,
              'skill' in item ? item.skill : null,
              `${Math.round(Number(item.reliability_pct ?? 0))}% ${tx('reliable', 'विश्वसनीय')}`,
              `${item.matches_played} ${tx('matches', 'खेलहरू')}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </TouchableOpacity>
      {item.message ? <Text style={styles.userMsg}>“{item.message}”</Text> : null}
      <View style={styles.btnRow}>
        <TouchableOpacity
          style={styles.declineBtn}
          disabled={busyId === item.request_id}
          onPress={() => void decide(item.request_id, kind, false)}
        >
          <Text style={styles.declineText}>{tx('Decline', 'अस्वीकार')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.acceptBtn}
          disabled={busyId === item.request_id}
          onPress={() => void decide(item.request_id, kind, true)}
        >
          <Text style={styles.acceptText}>
            {busyId === item.request_id
              ? tx('Saving…', 'सुरक्षित हुँदै…')
              : kind === 'join'
                ? tx('Add to team', 'टोलीमा थप्नुहोस्')
                : tx('Add to match', 'खेलमा थप्नुहोस्')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('Requests', 'अनुरोधहरू')}</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, screenColumn]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadRequests(() => true);
            }}
            tintColor={colors.accent}
          />
        }
      >
        {!routeTeamId && adminTeams.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
            {adminTeams.map((t) => {
              const active = t.team_id === selectedTeamId;
              return (
                <TouchableOpacity
                  key={t.team_id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    if (t.team_id !== selectedTeamId) {
                      setLoading(true);
                      setSelectedTeamId(t.team_id);
                    }
                  }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{t.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        {loading ? (
          <ListSkeleton rows={4} />
        ) : !selectedTeamId ? (
          <EmptyState
            emoji="🛡️"
            title={tx('No team admin access', 'टोली व्यवस्थापक पहुँच छैन')}
            subtitle={tx(
              'Join or create a team as a captain, coach, or admin to review join and open-spot requests.',
              'जोडिन र खुला स्थानका अनुरोधहरू हेर्न कप्तान, प्रशिक्षक वा व्यवस्थापकको रूपमा टोलीमा सामेल हुनुहोस् वा टोली बनाउनुहोस्।',
            )}
            actions={
              <Button label={tx('My Teams', 'मेरा टोलीहरू')} variant="primary" size="sm" onPress={() => navigation.navigate('MyTeams')} />
            }
          />
        ) : (
          <>
            <Text style={styles.sectionHeader}>
              {tx('Team join requests', 'टोली जोडिन अनुरोधहरू')} ({joinRequests.length})
            </Text>
            {joinRequests.length ? (
              <View style={[styles.reqGrid, columns > 1 && styles.reqGridMulti]}>
                {joinRequests.map((item) => renderRequest(item, 'join'))}
              </View>
            ) : (
              <Text style={styles.empty}>{tx('No pending team requests.', 'कुनै बाँकी टोली अनुरोध छैन।')}</Text>
            )}
            <Text style={styles.sectionHeader}>
              {tx('Open spot requests', 'खुला स्थान अनुरोधहरू')} ({spotRequests.length})
            </Text>
            {spotRequests.length ? (
              <View style={[styles.reqGrid, columns > 1 && styles.reqGridMulti]}>
                {spotRequests.map((item) => renderRequest(item, 'spot'))}
              </View>
            ) : (
              <Text style={styles.empty}>{tx('No pending match spot requests.', 'कुनै बाँकी खेल स्थान अनुरोध छैन।')}</Text>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
