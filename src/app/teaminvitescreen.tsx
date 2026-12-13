import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Avatar, useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { buildTeamInviteShareMessage } from '@/lib/share-links';

type TeamInvite = {
  id: string;
  expires_at: string;
  max_uses: number;
  uses: number;
  revoked: boolean;
  created_at: string;
};

type DirectTeamInvite = {
  id: string;
  kind: 'user' | 'phone';
  display: string;
  status: string;
  expires_at: string;
  created_at: string;
};

type IncomingTeamInvite = {
  id: string;
  team_id: string;
  team_name: string;
  sport_id: number;
  invited_by_name: string | null;
  expires_at: string;
  created_at: string;
};

type IncomingLeagueInvite = {
  id: string;
  league_id: string;
  league_name: string;
  sport_id: number;
  team_id: string;
  team_name: string;
  invited_by_name: string | null;
  created_at: string;
};

type SearchPlayerRow = {
  id: string;
  display_name: string;
  avatar_path: string | null;
  avatar_url?: string | null;
  position: string | null;
  skill: string | null;
  area_label: string | null;
  is_me: boolean;
};

export default function TeamInviteScreen() {
  const colors = useThemeColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: commonStyles.header,
        headerTitle: commonStyles.headerTitle,
        loader: commonStyles.loader,
        content: { padding: 16, paddingBottom: 40 },
        subTitle: { color: colors.textMuted, fontSize: 13, marginBottom: 16 },
        sectionLabel: {
          color: colors.textSecondary,
          fontSize: 13,
          fontWeight: '600',
          marginTop: 14,
          marginBottom: 8,
        },
        codeBox: {
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 8,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        },
        code: { color: colors.accent, fontSize: 14, flex: 1 },
        copyBtn: {
          backgroundColor: colors.surfaceAlt,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 6,
        },
        copyText: { color: colors.text, fontSize: 11 },
        primaryBtn: { backgroundColor: colors.accent, borderRadius: 8, padding: 13, alignItems: 'center' },
        primaryText: commonStyles.primaryButtonText,
        secondaryBtn: {
          backgroundColor: colors.surfaceAlt,
          borderRadius: 8,
          padding: 12,
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 6,
          marginTop: 8,
        },
        secondaryText: commonStyles.avatarText,
        row: { flexDirection: 'row', gap: 8 },
        input: {
          flex: 1,
          backgroundColor: colors.surface,
          color: colors.text,
          paddingHorizontal: 12,
          borderRadius: 8,
          minHeight: 44,
        },
        smallBtn: { backgroundColor: colors.accent, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8 },
        smallBtnText: commonStyles.primaryButtonText,
        inviteCard: {
          backgroundColor: colors.surface,
          borderRadius: 8,
          padding: 12,
          marginBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        },
        inviteMeta: { flex: 1 },
        inviteUses: { color: colors.text, fontSize: 12.5, fontWeight: '600' },
        inviteExpiry: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
        revokeBtn: {
          backgroundColor: colors.surfaceAlt,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 6,
        },
        revokeText: { color: colors.danger, fontSize: 11 },
        actionBtnRow: { flexDirection: 'row', gap: 6 },
        acceptBtn: { backgroundColor: colors.accent, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 6 },
        acceptText: commonStyles.primaryButtonText,
        emptyInvites: { color: colors.textMuted, fontSize: 12, fontStyle: 'italic', marginBottom: 8 },
        bannerCard: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 12,
          marginBottom: 14,
          borderWidth: 1,
          borderColor: colors.accent,
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 10,
        },
        bannerTitle: { color: colors.accent, fontSize: 13, fontWeight: '700' },
        bannerBody: { color: colors.textSecondary, fontSize: 12, marginTop: 2, lineHeight: 17 },
        bulkInput: {
          backgroundColor: colors.surface,
          color: colors.text,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: 8,
          minHeight: 74,
          textAlignVertical: 'top',
        },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const toast = useToast();
  const { teamId: routeTeamId, code: routeCode, newTeam } = useLocalSearchParams<{
    teamId?: string;
    code?: string;
    newTeam?: string;
  }>();
  const [teamId, setTeamId] = useState(routeTeamId ?? '');
  const [teamName, setTeamName] = useState('Your team');
  const [myRole, setMyRole] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [acceptCode, setAcceptCode] = useState(routeCode ?? '');
  const [phone, setPhone] = useState('');
  const [bulkPhones, setBulkPhones] = useState('');
  const [playerQuery, setPlayerQuery] = useState('');
  const [searchingPlayers, setSearchingPlayers] = useState(false);
  const [playerResults, setPlayerResults] = useState<SearchPlayerRow[]>([]);
  const [invitedUserIds, setInvitedUserIds] = useState<Record<string, boolean>>({});
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(false);
  const [activeInvites, setActiveInvites] = useState<TeamInvite[]>([]);
  const [directInvites, setDirectInvites] = useState<DirectTeamInvite[]>([]);
  const [incomingTeamInvites, setIncomingTeamInvites] = useState<IncomingTeamInvite[]>([]);
  const [incomingLeagueInvites, setIncomingLeagueInvites] = useState<IncomingLeagueInvite[]>([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [nowMs, setNowMs] = useState(0);

  const requireVerifiedPhone = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.phone_confirmed_at) {
      Alert.alert('Verify your phone first', 'You need a verified phone number before inviting friends.', [
        { text: 'Verify phone', onPress: () => navigation.navigate('SmsVerify') },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return false;
    }
    return true;
  };

  const loadIncomingInvites = useCallback(async (isActive: () => boolean) => {
    const [teamInvRes, leagueInvRes] = await Promise.all([
      supabase.rpc('list_my_team_invites'),
      supabase.rpc('list_my_league_invites'),
    ]);
    if (!isActive()) return;
    if (!teamInvRes.error) {
      setIncomingTeamInvites((teamInvRes.data ?? []) as IncomingTeamInvite[]);
    }
    if (!leagueInvRes.error) {
      setIncomingLeagueInvites((leagueInvRes.data ?? []) as IncomingLeagueInvite[]);
    }
  }, []);

  const loadDirectInvites = useCallback(async (targetTeamId: string, isActive: () => boolean) => {
    const { data, error } = await supabase.rpc('list_team_member_invites', { p_team_id: targetTeamId });
    if (!error && isActive()) {
      setDirectInvites((data ?? []) as DirectTeamInvite[]);
    }
  }, []);

  const loadAll = useCallback(
    async (isActive: () => boolean) => {
      if (!isSupabaseConfigured) {
        if (isActive()) {
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (authData.user) {
          await loadIncomingInvites(isActive);
        }
        const id = routeTeamId ?? '';
        if (!id) {
          if (isActive()) {
            setLoading(false);
            setRefreshing(false);
          }
          return;
        }

        const profileResult = await supabase.rpc('get_team_profile', { p_team_id: id });
        if (profileResult.error) throw profileResult.error;
        const profile = profileResult.data as { name: string; my_role: string | null };
        const role = profile.my_role;
        const admin = hasTeamAdminRole(role);
        if (isActive()) {
          setTeamId(id);
          setTeamName(profile.name);
          setMyRole(role);
          setIsAdmin(admin);
          setNowMs(Date.now());
        }
        if (admin && authData.user) {
          const [{ data: invites, error: invErr }] = await Promise.all([
            supabase.rpc('list_team_invites', { p_team_id: id }),
            loadDirectInvites(id, isActive),
          ]);
          if (!invErr && isActive()) {
            setActiveInvites((invites ?? []) as TeamInvite[]);
          }
        }
      } catch (error) {
        if (isActive()) Alert.alert('Could not load team', friendlyError(error));
      } finally {
        if (isActive()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [routeTeamId, loadDirectInvites, loadIncomingInvites],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadAll(() => active);
      return () => {
        active = false;
      };
    }, [loadAll]),
  );

  const searchPlayers = async () => {
    const q = playerQuery.trim();
    if (!q || searchingPlayers) return;
    setSearchingPlayers(true);
    try {
      const { data, error } = await supabase.rpc('search_players', {
        p_q: q,
        p_sort: 'top',
        p_limit: 8,
        p_offset: 0,
      });
      if (error) throw error;
      const rows = ((data ?? []) as SearchPlayerRow[]).filter((p) => !p.is_me);
      const withAvatars = await Promise.all(
        rows.map(async (p) => ({
          ...p,
          avatar_url: p.avatar_path ? await getImageUrl('avatars', p.avatar_path).catch(() => null) : null,
        })),
      );
      setPlayerResults(withAvatars);
    } catch (error) {
      toast.error(friendlyError(error), 'Search failed');
    } finally {
      setSearchingPlayers(false);
    }
  };

  const inviteRegisteredPlayer = async (player: SearchPlayerRow) => {
    if (!teamId || invitingUserId) return;
    if (!(await requireVerifiedPhone())) return;
    setInvitingUserId(player.id);
    const { error } = await supabase.rpc('invite_player', {
      p_team_id: teamId,
      p_user_id: player.id,
    });
    setInvitingUserId(null);
    if (error) {
      toast.error(friendlyError(error), 'Could not invite player');
      return;
    }
    setInvitedUserIds((prev) => ({ ...prev, [player.id]: true }));
    await loadDirectInvites(teamId, () => true);
    toast.success(`Invited ${player.display_name} to ${teamName}!`, 'Invitation Sent');
  };

  const createInvite = async () => {
    if (!teamId || working) return;
    if (!(await requireVerifiedPhone())) return;
    setWorking(true);
    const { data, error } = await supabase.rpc('create_team_invite', {
      p_team_id: teamId,
      p_ttl_hours: 168,
      p_max_uses: 25,
    });
    setWorking(false);
    if (error) {
      Alert.alert('Could not create invite', friendlyError(error));
      return;
    }
    setInviteCode(String(data));
    toast.success('Squad invite code created! Share it with all your players.', 'Invite Ready');
    const { data: invites } = await supabase.rpc('list_team_invites', { p_team_id: teamId });
    if (invites) setActiveInvites(invites as TeamInvite[]);
  };

  const revokeInvite = (invite: TeamInvite) => {
    Alert.alert(
      'Revoke invite?',
      `This code has been used ${invite.uses} of ${invite.max_uses} times. Revoking will immediately invalidate it.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setRevokingId(invite.id);
              const { error } = await supabase.rpc('revoke_team_invite', { p_invite_id: invite.id });
              setRevokingId(null);
              if (error) {
                Alert.alert('Could not revoke invite', friendlyError(error));
                return;
              }
              setActiveInvites((current) => current.filter((item) => item.id !== invite.id));
              toast.success('Invite revoked.', 'Done');
            })();
          },
        },
      ],
    );
  };

  const acceptInvite = async () => {
    const code = acceptCode.trim();
    if (!code) {
      toast.warn('Paste the team invite code you received.', 'Enter an invite code');
      Alert.alert('Enter an invite code', 'Paste the team invite code you received.');
      return;
    }
    setWorking(true);
    const { data, error } = await supabase.rpc('accept_team_invite', { p_code: code });
    setWorking(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not accept invite');
      Alert.alert('Could not accept invite', errMsg);
      return;
    }
    if (!data) {
      const msg = 'That invite code is invalid, expired, revoked, or no longer available.';
      toast.error(msg, 'Invalid Invite Code');
      Alert.alert('Invalid Invite Code', msg);
      return;
    }
    toast.success('You have joined the team successfully!', 'Invite Accepted');
    navigation.navigate('TeamManagement');
  };

  const respondToDirectInvite = async (invite: IncomingTeamInvite, accept: boolean) => {
    if (respondingId) return;
    setRespondingId(invite.id);
    const { error } = await supabase.rpc('respond_team_member_invite', {
      p_invite_id: invite.id,
      p_accept: accept,
    });
    setRespondingId(null);
    if (error) {
      Alert.alert('Could not update invite', friendlyError(error));
      return;
    }
    setIncomingTeamInvites((current) => current.filter((item) => item.id !== invite.id));
    toast.success(
      accept ? `Joined ${invite.team_name}!` : `Declined invitation from ${invite.team_name}.`,
      accept ? 'Invite Accepted' : 'Invite Declined',
    );
  };

  const respondToLeagueInvite = async (invite: IncomingLeagueInvite, accept: boolean) => {
    if (respondingId) return;
    setRespondingId(invite.id);
    const { error } = await supabase.rpc('respond_league_invite', {
      p_league_id: invite.league_id,
      p_team_id: invite.team_id,
      p_accept: accept,
    });
    setRespondingId(null);
    if (error) {
      Alert.alert('Could not update tournament invite', friendlyError(error));
      return;
    }
    setIncomingLeagueInvites((current) => current.filter((item) => item.id !== invite.id));
    toast.success(
      accept ? `${invite.team_name} joined ${invite.league_name}!` : `Declined ${invite.league_name} invitation.`,
      accept ? 'Tournament Joined' : 'Invite Declined',
    );
  };

  const cancelDirectInvite = (invite: DirectTeamInvite) => {
    Alert.alert('Cancel invitation?', `Cancel the pending invitation for ${invite.display}?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Invite',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setRevokingId(invite.id);
            const { error } = await supabase.rpc('cancel_team_member_invite', { p_invite_id: invite.id });
            setRevokingId(null);
            if (error) {
              Alert.alert('Could not cancel invite', friendlyError(error));
              return;
            }
            setDirectInvites((current) =>
              current.map((item) => (item.id === invite.id ? { ...item, status: 'cancelled' } : item)),
            );
            toast.success('Direct invitation cancelled.', 'Cancelled');
          })();
        },
      },
    ]);
  };

  const invitePhone = async () => {
    if (!teamId) return;
    if (!(await requireVerifiedPhone())) return;
    const normalized = phone.trim();
    if (!/^\+?[0-9][0-9\s-]{7,17}$/.test(normalized)) {
      toast.warn('Enter a valid phone number with country code.', 'Check phone number');
      Alert.alert('Check phone number', 'Enter a valid phone number with country code.');
      return;
    }
    setWorking(true);
    const { error } = await supabase.rpc('invite_by_phone', { p_team_id: teamId, p_phone: normalized });
    setWorking(false);
    if (error) {
      if (error.message.includes('verify_phone')) {
        await requireVerifiedPhone();
        return;
      }
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not invite player');
      Alert.alert('Could not invite player', errMsg);
      return;
    }
    setPhone('');
    await loadDirectInvites(teamId, () => true);
    toast.success('Invitation sent to player!', 'Invite Created');
    Alert.alert('Invite created', 'The player can accept the invitation after signing in with this number.');
  };

  const inviteBulkPhones = async () => {
    if (!teamId || working) return;
    if (!(await requireVerifiedPhone())) return;
    const rawList = bulkPhones
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const validNumbers = [...new Set(rawList)].filter((n) => /^\+?[0-9][0-9\s-]{7,17}$/.test(n));
    if (validNumbers.length === 0) {
      Alert.alert('Check phone numbers', 'Enter one or more valid phone numbers separated by commas or new lines.');
      return;
    }
    setWorking(true);
    let sent = 0;
    let failed = 0;
    for (const num of validNumbers.slice(0, 20)) {
      const { error } = await supabase.rpc('invite_by_phone', { p_team_id: teamId, p_phone: num });
      if (error) failed += 1;
      else sent += 1;
    }
    setWorking(false);
    if (sent > 0) {
      setBulkPhones('');
      await loadDirectInvites(teamId, () => true);
      toast.success(`Invited ${sent} player${sent === 1 ? '' : 's'} to ${teamName}!`, 'Squad Invites Sent');
    }
    if (failed > 0) {
      Alert.alert('Batch invite summary', `${sent} invited, ${failed} could not be invited (already invited or invalid).`);
    }
  };

  const formatExpiry = (expiresAt: string, currentMs: number) => {
    const diff = new Date(expiresAt).getTime() - (currentMs || new Date(expiresAt).getTime());
    if (diff <= 0) return 'Expired';
    const hours = Math.round(diff / 3_600_000);
    if (hours < 24) return `Expires in ${hours}h`;
    return `Expires ${new Date(expiresAt).toLocaleDateString()}`;
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{teamId ? 'Team invitations' : 'Join a team'}</Text>
        <View style={{ width: 24 }} />
      </View>
      {loading ? (
        <FormSkeleton rows={4} />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadAll(() => true);
              }}
              tintColor={colors.accent}
            />
          }
          keyboardShouldPersistTaps="handled"
        >
          {teamId ? (
            <>
              <Text style={styles.subTitle}>{teamName}</Text>

              {newTeam === '1' ? (
                <View style={styles.bannerCard}>
                  <Ionicons name="rocket-outline" size={20} color={colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bannerTitle}>Team created! Invite your squad now</Text>
                    <Text style={styles.bannerBody}>
                      Generate a squad invite link or invite players directly so your whole team is connected on NSL.
                    </Text>
                  </View>
                </View>
              ) : myRole === 'coach' ? (
                <View style={styles.bannerCard}>
                  <Ionicons name="clipboard-outline" size={20} color={colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bannerTitle}>Coach Mode · Connect Your Players</Text>
                    <Text style={styles.bannerBody}>
                      Share your squad invite link or invite players below to bring them onto NSL.
                    </Text>
                  </View>
                </View>
              ) : null}

              {isAdmin ? (
                <>
                  <Text style={styles.sectionLabel}>Invite all squad members (link &amp; code)</Text>
                  {inviteCode ? (
                    <View style={styles.codeBox}>
                      <Text selectable style={styles.code}>
                        {inviteCode}
                      </Text>
                      <TouchableOpacity
                        style={styles.copyBtn}
                        onPress={() => {
                          void Clipboard.setStringAsync(inviteCode);
                          toast.success('Invite code copied.');
                        }}
                      >
                        <Text style={styles.copyText}>Copy</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity style={styles.primaryBtn} disabled={working} onPress={() => void createInvite()}>
                      <Text style={styles.primaryText}>
                        {working ? 'Creating…' : 'Create squad invite link (25 uses)'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {inviteCode ? (
                    <TouchableOpacity
                      style={styles.secondaryBtn}
                      onPress={() =>
                        void Share.share({
                          message: buildTeamInviteShareMessage({
                            teamName,
                            inviteCode,
                            isCoachInvite: myRole === 'coach',
                          }),
                        })
                      }
                    >
                      <Ionicons name="share-social-outline" size={18} color={colors.accent} />
                      <Text style={styles.secondaryText}>Share squad invite link</Text>
                    </TouchableOpacity>
                  ) : null}

                  <Text style={styles.sectionLabel}>Search &amp; invite NSL players</Text>
                  <View style={[styles.row, { marginBottom: 8 }]}>
                    <TextInput
                      style={styles.input}
                      placeholder="Search registered players by name..."
                      placeholderTextColor={colors.textPlaceholder}
                      value={playerQuery}
                      onChangeText={setPlayerQuery}
                      onSubmitEditing={() => void searchPlayers()}
                      returnKeyType="search"
                    />
                    <TouchableOpacity
                      style={styles.smallBtn}
                      disabled={searchingPlayers || !playerQuery.trim()}
                      onPress={() => void searchPlayers()}
                    >
                      {searchingPlayers ? (
                        <ActivityIndicator size="small" color={colors.onPrimary} />
                      ) : (
                        <Text style={styles.smallBtnText}>Find</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                  {playerResults.map((p) => {
                    const alreadyInvited = Boolean(invitedUserIds[p.id]);
                    return (
                      <View key={p.id} style={styles.inviteCard}>
                        <Avatar name={p.display_name} imageUrl={p.avatar_url} size="sm" />
                        <TouchableOpacity
                          style={styles.inviteMeta}
                          onPress={() => navigation.navigate('SinglePlayerProfile', { id: p.id })}
                        >
                          <Text style={styles.inviteUses}>{p.display_name}</Text>
                          <Text style={styles.inviteExpiry}>
                            {[p.position, p.skill, p.area_label].filter(Boolean).join(' · ') || 'NSL Player'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.acceptBtn, alreadyInvited && { backgroundColor: colors.surfaceAlt }]}
                          disabled={alreadyInvited || invitingUserId === p.id}
                          onPress={() => void inviteRegisteredPlayer(p)}
                        >
                          <Text
                            style={[
                              styles.acceptText,
                              alreadyInvited && { color: colors.textMuted },
                            ]}
                          >
                            {invitingUserId === p.id ? '…' : alreadyInvited ? 'Invited' : 'Invite'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}

                  <Text style={styles.sectionLabel}>Active invites</Text>
                  {activeInvites.length === 0 ? (
                    <Text style={styles.emptyInvites}>No active invite codes.</Text>
                  ) : (
                    activeInvites.map((invite) => (
                      <View key={invite.id} style={styles.inviteCard}>
                        <Ionicons name="ticket-outline" size={18} color={colors.accent} />
                        <View style={styles.inviteMeta}>
                          <Text style={styles.inviteUses}>
                            {invite.uses} / {invite.max_uses} uses
                          </Text>
                          <Text style={styles.inviteExpiry}>{formatExpiry(invite.expires_at, nowMs)}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.revokeBtn}
                          disabled={revokingId === invite.id}
                          onPress={() => revokeInvite(invite)}
                        >
                          <Text style={styles.revokeText}>{revokingId === invite.id ? '…' : 'Revoke'}</Text>
                        </TouchableOpacity>
                      </View>
                    ))
                  )}

                  <Text style={styles.sectionLabel}>Invite a player by phone</Text>
                  <View style={styles.row}>
                    <TextInput
                      style={styles.input}
                      placeholder="+977 98XXXXXXXX"
                      placeholderTextColor={colors.textPlaceholder}
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={setPhone}
                      maxLength={20}
                    />
                    <TouchableOpacity style={styles.smallBtn} disabled={working} onPress={() => void invitePhone()}>
                      <Text style={styles.smallBtnText}>Invite</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.sectionLabel}>Bulk invite players (comma or line separated)</Text>
                  <TextInput
                    style={styles.bulkInput}
                    multiline
                    placeholder={'+977 98XXXXXXXX\n+977 98YYYYYYYY'}
                    placeholderTextColor={colors.textPlaceholder}
                    value={bulkPhones}
                    onChangeText={setBulkPhones}
                    maxLength={500}
                  />
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { marginTop: 8 }]}
                    disabled={working}
                    onPress={() => void inviteBulkPhones()}
                  >
                    <Ionicons name="people-outline" size={18} color={colors.accent} />
                    <Text style={styles.secondaryText}>{working ? 'Sending…' : 'Send batch invites'}</Text>
                  </TouchableOpacity>

                  <Text style={styles.sectionLabel}>Direct invitations</Text>
                  {directInvites.length === 0 ? (
                    <Text style={styles.emptyInvites}>No direct invitations sent yet.</Text>
                  ) : (
                    directInvites.map((invite) => (
                      <View key={invite.id} style={styles.inviteCard}>
                        <Ionicons
                          name={invite.kind === 'user' ? 'person-outline' : 'call-outline'}
                          size={18}
                          color={colors.accent}
                        />
                        <View style={styles.inviteMeta}>
                          <Text style={styles.inviteUses}>{invite.display}</Text>
                          <Text style={styles.inviteExpiry}>
                            {invite.status.toUpperCase()} · {formatExpiry(invite.expires_at, nowMs)}
                          </Text>
                        </View>
                        {invite.status === 'pending' ? (
                          <TouchableOpacity
                            style={styles.revokeBtn}
                            disabled={revokingId === invite.id}
                            onPress={() => cancelDirectInvite(invite)}
                          >
                            <Text style={styles.revokeText}>{revokingId === invite.id ? '…' : 'Cancel'}</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ))
                  )}
                </>
              ) : (
                <Text style={styles.subTitle}>Enter the invite code shared by a team captain.</Text>
              )}
            </>
          ) : (
            <View style={{ marginBottom: 8 }}>
              <Text style={styles.subTitle}>
                Enter the invite code shared by a team captain, accept a pending invite below, or browse public teams.
              </Text>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => navigation.navigate('TeamDirectory')}
              >
                <Ionicons name="search-outline" size={17} color={colors.accent} />
                <Text style={styles.secondaryText}>Browse Teams Directory</Text>
              </TouchableOpacity>
            </View>
          )}

          {incomingTeamInvites.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>Team invitations for you</Text>
              {incomingTeamInvites.map((invite) => (
                <View key={invite.id} style={styles.inviteCard}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={colors.accent} />
                  <View style={styles.inviteMeta}>
                    <Text style={styles.inviteUses}>{invite.team_name}</Text>
                    <Text style={styles.inviteExpiry}>
                      {invite.invited_by_name ? `Invited by ${invite.invited_by_name} · ` : ''}
                      {formatExpiry(invite.expires_at, nowMs)}
                    </Text>
                  </View>
                  <View style={styles.actionBtnRow}>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      disabled={respondingId === invite.id}
                      onPress={() => void respondToDirectInvite(invite, true)}
                    >
                      <Text style={styles.acceptText}>{respondingId === invite.id ? '…' : 'Accept'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.revokeBtn}
                      disabled={respondingId === invite.id}
                      onPress={() => void respondToDirectInvite(invite, false)}
                    >
                      <Text style={styles.revokeText}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          ) : null}

          {incomingLeagueInvites.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>Tournament invitations</Text>
              {incomingLeagueInvites.map((invite) => (
                <View key={invite.id} style={styles.inviteCard}>
                  <Ionicons name="trophy-outline" size={18} color={colors.accent} />
                  <View style={styles.inviteMeta}>
                    <Text style={styles.inviteUses}>{invite.league_name}</Text>
                    <Text style={styles.inviteExpiry}>
                      For {invite.team_name}
                      {invite.invited_by_name ? ` · by ${invite.invited_by_name}` : ''}
                    </Text>
                  </View>
                  <View style={styles.actionBtnRow}>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      disabled={respondingId === invite.id}
                      onPress={() => void respondToLeagueInvite(invite, true)}
                    >
                      <Text style={styles.acceptText}>{respondingId === invite.id ? '…' : 'Accept'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.revokeBtn}
                      disabled={respondingId === invite.id}
                      onPress={() => void respondToLeagueInvite(invite, false)}
                    >
                      <Text style={styles.revokeText}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          ) : null}

          <Text style={styles.sectionLabel}>Have an invite code?</Text>
          <View style={styles.row}>
            <TextInput
              style={styles.input}
              placeholder="Team invite code"
              placeholderTextColor={colors.textPlaceholder}
              value={acceptCode}
              onChangeText={setAcceptCode}
              autoCapitalize="characters"
            />
            <TouchableOpacity style={styles.smallBtn} disabled={working} onPress={() => void acceptInvite()}>
              <Text style={styles.smallBtnText}>{working ? '…' : 'Join'}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
