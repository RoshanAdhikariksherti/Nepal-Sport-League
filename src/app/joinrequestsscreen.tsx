import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { memo, useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Avatar, Button, Chip, EmptyState, IconButton, showToast, useToast } from '@/components/ui';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useLanguage, type Language } from '@/lib/i18n';
import { commonStyles } from '@/theme/styles';
import { control, radii, spacing } from '@/theme/colors';
import type { ThemeColors } from '@/theme/colors';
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

type RequestSection = {
  key: string;
  kind: 'join' | 'spot';
  title: string;
  empty: string;
  data: (JoinRequest | SpotRequest)[];
};

function buildStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    content: { padding: spacing.base, flexGrow: 1 },
    pickerRow: { gap: spacing.sm, paddingBottom: spacing.md },
    offlineBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.base,
      paddingVertical: spacing.sm,
      backgroundColor: colors.warningSoft,
    },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
    sectionHeader: { color: colors.accent, fontSize: 13, fontWeight: 'bold', marginBottom: spacing.md, marginTop: spacing.xs },
    reqCard: {
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      padding: 14,
      marginBottom: spacing.base,
      borderWidth: 1,
      borderColor: colors.border,
    },
    userHeader: { flexDirection: 'row', alignItems: 'center' },
    userCopy: { flex: 1, marginLeft: spacing.md, minWidth: 0 },
    userName: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
    userMeta: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
    userMsg: { color: colors.textSecondary, fontSize: 12, fontStyle: 'italic', marginVertical: spacing.md },
    btnRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 18 },
  });
}

type RequestStyles = ReturnType<typeof buildStyles>;

type RequestRowProps = {
  item: JoinRequest | SpotRequest;
  kind: 'join' | 'spot';
  busy: boolean;
  styles: RequestStyles;
  colors: ThemeColors;
  language: Language;
  onOpen: (item: JoinRequest | SpotRequest) => void;
  onDecide: (id: string, kind: 'join' | 'spot', accept: boolean) => void;
};

const RequestRow = memo(function RequestRow({
  item,
  kind,
  busy,
  styles,
  colors,
  language,
  onOpen,
  onDecide,
}: RequestRowProps) {
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  return (
    <View style={styles.reqCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tx(`Open ${item.display_name}'s profile`, `${item.display_name}को प्रोफाइल खोल्नुहोस्`)}
        style={({ pressed }) => [styles.userHeader, pressed && { opacity: 0.85 }]}
        onPress={() => onOpen(item)}
      >
        <Avatar name={item.display_name} size="md" />
        <View style={styles.userCopy}>
          <Text style={styles.userName} numberOfLines={2}>
            {item.display_name}
          </Text>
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
        <Ionicons name="chevron-forward" size={control.iconSm} color={colors.textMuted} />
      </Pressable>
      {item.message ? <Text style={styles.userMsg}>“{item.message}”</Text> : null}
      <View style={styles.btnRow}>
        <Button
          label={tx('Decline', 'अस्वीकार')}
          variant="outline"
          size="sm"
          style={{ flex: 1 }}
          accessibilityLabel={tx('Decline request', 'अनुरोध अस्वीकार गर्नुहोस्')}
          disabled={busy}
          onPress={() => onDecide(item.request_id, kind, false)}
        />
        <Button
          label={
            kind === 'join'
              ? tx('Add to team', 'टोलीमा थप्नुहोस्')
              : tx('Add to match', 'खेलमा थप्नुहोस्')
          }
          variant="primary"
          size="sm"
          style={{ flex: 1 }}
          accessibilityLabel={
            kind === 'join'
              ? tx('Add player to team', 'खेलाडीलाई टोलीमा थप्नुहोस्')
              : tx('Add player to match', 'खेलाडीलाई खेलमा थप्नुहोस्')
          }
          loading={busy}
          disabled={busy}
          onPress={() => onDecide(item.request_id, kind, true)}
        />
      </View>
    </View>
  );
});

export default function JoinRequestsScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const styles = useMemo(() => buildStyles(colors), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { teamId: routeTeamId } = useLocalSearchParams<{ teamId?: string }>();
  const [selectedTeamId, setSelectedTeamId] = useState(routeTeamId ?? '');
  const [adminTeams, setAdminTeams] = useState<AdminTeamOption[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [spotRequests, setSpotRequests] = useState<SpotRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');

  const loadRequests = useCallback(
    async (active: () => boolean, forceFresh = false) => {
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
        const myRes = await cachedRpc<AdminTeamOption[]>('list_my_teams', undefined, undefined, undefined, forceFresh);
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
        cachedRpc<JoinRequest[]>('list_join_requests', { p_team_id: targetId }, undefined, undefined, forceFresh),
        cachedRpc<SpotRequest[]>('list_spot_requests', { p_team_id: targetId }, undefined, undefined, forceFresh),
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
        scheduled = debounce(() => { if (active) void loadRequests(() => true, true); }, 1000);
        const channelName = `join-requests:${teamId}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
        channel = supabase
          .channel(channelName)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'team_join_requests', filter: `team_id=eq.${teamId}` }, () => { scheduled?.run(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'spot_requests' }, () => { scheduled?.run(); })
          .subscribe(realtimeStatusLogger('join-requests'));
      }
      return () => {
        active = false;
        scheduled?.cancel();
        if (channel) void supabase.removeChannel(channel);
      };
    }, [loadRequests, selectedTeamId, routeTeamId, tx]),
  );

  const decide = useCallback(
    async (id: string, kind: 'join' | 'spot', accept: boolean) => {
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
      // Drop the cached request lists so the next focus/realtime read is fresh.
      invalidateRpc(kind === 'join' ? 'list_join_requests' : 'list_spot_requests');
      if (kind === 'join') setJoinRequests((current) => current.filter((item) => item.request_id !== id));
      else setSpotRequests((current) => current.filter((item) => item.request_id !== id));
      const title = accept ? tx('Request accepted', 'अनुरोध स्वीकार भयो') : tx('Request declined', 'अनुरोध अस्वीकार भयो');
      const msg = accept
        ? kind === 'join'
          ? tx('Player added to team!', 'खेलाडी टोलीमा थपियो!')
          : tx('Player added to match!', 'खेलाडी खेलमा थपियो!')
        : tx('The request was declined.', 'अनुरोध अस्वीकार गरियो।');
      toast.success(msg, title);
    },
    [toast, tx],
  );

  const openRequestProfile = useCallback(
    (item: JoinRequest | SpotRequest) => navigation.navigate('SinglePlayerProfile', { id: item.user_id }),
    [navigation],
  );

  const handleDecide = useCallback(
    (id: string, kind: 'join' | 'spot', accept: boolean) => void decide(id, kind, accept),
    [decide],
  );

  const renderItem = useCallback(
    ({ item, section }: { item: JoinRequest | SpotRequest; section: RequestSection }) => (
      <RequestRow
        item={item}
        kind={section.kind}
        busy={busyId === item.request_id}
        styles={styles}
        colors={colors}
        language={language}
        onOpen={openRequestProfile}
        onDecide={handleDecide}
      />
    ),
    [busyId, styles, colors, language, openRequestProfile, handleDecide],
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
          onPress={navigation.goBack}
        />
        <Text style={styles.headerTitle}>{tx('Requests', 'अनुरोधहरू')}</Text>
        <View style={{ width: control.touchTargetMin }} />
      </View>
      {!isOnline && (joinRequests.length > 0 || spotRequests.length > 0) ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached requests.', 'अफलाइन — भण्डारित अनुरोधहरू देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      <SectionList<JoinRequest | SpotRequest, RequestSection>
        sections={
          loading || !selectedTeamId
            ? []
            : [
                {
                  key: 'join',
                  kind: 'join' as const,
                  title: `${tx('Team join requests', 'टोली जोडिन अनुरोधहरू')} (${joinRequests.length})`,
                  empty: tx('No pending team requests.', 'कुनै बाँकी टोली अनुरोध छैन।'),
                  data: joinRequests,
                },
                {
                  key: 'spot',
                  kind: 'spot' as const,
                  title: `${tx('Open spot requests', 'खुला स्थान अनुरोधहरू')} (${spotRequests.length})`,
                  empty: tx('No pending match spot requests.', 'कुनै बाँकी खेल स्थान अनुरोध छैन।'),
                  data: spotRequests,
                },
              ]
        }
        keyExtractor={(item) => item.request_id}
        renderItem={renderItem}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionHeader}>{section.title}</Text>
        )}
        renderSectionFooter={({ section }) =>
          section.data.length ? null : <Text style={styles.empty}>{section.empty}</Text>
        }
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadRequests(() => true, true);
            }}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          !routeTeamId && adminTeams.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
              {adminTeams.map((t) => (
                <Chip
                  key={t.team_id}
                  label={t.name}
                  selected={t.team_id === selectedTeamId}
                  onPress={() => {
                    if (t.team_id !== selectedTeamId) {
                      setLoading(true);
                      setSelectedTeamId(t.team_id);
                    }
                  }}
                />
              ))}
            </ScrollView>
          ) : null
        }
        ListEmptyComponent={loading ? (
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
        ) : null}
      />
    </SafeAreaView>
  );
}
