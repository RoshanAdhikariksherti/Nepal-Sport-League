import { friendlyError } from '@/lib/errors';
import { useCallback, useRef, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  ListRow,
  Screen,
  ScreenHeader,
  SectionTitle,
  StatusPill,
  showConfirm,
  showToast,
  TextArea,
  useToast,
  type StatusTone,
} from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { getImageUrl } from '@/lib/storage';
import { useThemeColors } from '@/theme/theme-context';
import { radii, spacing, control } from '@/theme/colors';
import { FormSkeleton } from '@/components/shimmer';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { buildTeamInviteShareMessage } from '@/lib/share-links';
import { useLanguage } from '@/lib/i18n';
import { skillLabel } from '@/lib/skill-label';
import { useNetworkStatus } from '@/hooks/use-network-status';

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
        subTitle: { color: colors.textMuted, fontSize: 13, marginBottom: spacing.base },
        codeBox: {
          backgroundColor: colors.surface,
          padding: spacing.md,
          borderRadius: radii.sm2,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.border,
        },
        code: { color: colors.accent, fontSize: 14, flex: 1 },
        row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' },
        bannerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
        bannerTitle: { color: colors.accent, fontSize: 13, fontWeight: '700' },
        bannerBody: { color: colors.textSecondary, fontSize: 12, marginTop: spacing.xs, lineHeight: 17 },
        emptyInvites: { color: colors.textMuted, fontSize: 12, fontStyle: 'italic', marginBottom: spacing.sm },
        cardGap: { marginBottom: spacing.sm },
        flex1: { flex: 1 },
        mtSm: { marginTop: spacing.sm },
        mbSm: { marginBottom: spacing.sm },
        statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
        offlineBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.base,
          paddingVertical: spacing.sm,
          backgroundColor: colors.warningSoft,
        },
        offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { language, tx } = useLanguage();
  const { teamId: routeTeamId, code: routeCode, newTeam } = useLocalSearchParams<{
    teamId?: string;
    code?: string;
    newTeam?: string;
  }>();
  const [teamId, setTeamId] = useState(routeTeamId ?? '');
  const [teamName, setTeamName] = useState(tx('Your team', 'तपाईंको टोली'));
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [activeInvites, setActiveInvites] = useState<TeamInvite[]>([]);
  const [directInvites, setDirectInvites] = useState<DirectTeamInvite[]>([]);
  const [incomingTeamInvites, setIncomingTeamInvites] = useState<IncomingTeamInvite[]>([]);
  const [incomingLeagueInvites, setIncomingLeagueInvites] = useState<IncomingLeagueInvite[]>([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const userIdRef = useRef<string | null>(null);

  const requireVerifiedPhone = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.phone_confirmed_at) {
      const ok = await showConfirm({
        title: tx('Verify your phone first', 'पहिले आफ्नो फोन प्रमाणित गर्नुहोस्'),
        message: tx('You need a verified phone number before inviting friends.', 'साथीहरूलाई निमन्त्रणा गर्नुअघि तपाईंलाई प्रमाणित फोन नम्बर चाहिन्छ।'),
        confirmText: tx('Verify phone', 'फोन प्रमाणित गर्नुहोस्'),
        cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      });
      if (!ok) return false;
      navigation.navigate('VerifyWhatsApp');
      return false;
    }
    return true;
  };

  const loadIncomingInvites = useCallback(async (isActive: () => boolean) => {
    const [teamInvRes, leagueInvRes] = await Promise.all([
      cachedRpc<IncomingTeamInvite[]>('list_my_team_invites'),
      cachedRpc<IncomingLeagueInvite[]>('list_my_league_invites'),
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
    const { data, error } = await cachedRpc<DirectTeamInvite[]>('list_team_member_invites', { p_team_id: targetTeamId });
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
          userIdRef.current = authData.user.id;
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
            cachedRpc<TeamInvite[]>('list_team_invites', { p_team_id: id }),
            loadDirectInvites(id, isActive),
          ]);
          if (!invErr && isActive()) {
            setActiveInvites((invites ?? []) as TeamInvite[]);
          }
        }
        if (isActive()) setLoadError(null);
      } catch (error) {
        if (isActive()) {
          setLoadError(friendlyError(error));
          showToast.error(friendlyError(error), tx('Could not load team', 'टोली लोड गर्न सकिएन'));
        }
      } finally {
        if (isActive()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [routeTeamId, loadDirectInvites, loadIncomingInvites, tx],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadAll(() => active);
      // Live direct invites for the team being viewed: `team_member_invites` is in the
      // realtime publication. Scoped by team_id, and we refetch via the RLS-scoped loadAll
      // rather than reading the payload, so no cross-team invite data reaches the client.
      let scheduled: ReturnType<typeof debounce> | null = null;
      let channel: ReturnType<typeof supabase.channel> | null = null;
      if (isSupabaseConfigured && routeTeamId) {
        scheduled = debounce(() => {
          if (active) {
            invalidateRpc('list_team_invites');
            invalidateRpc('list_team_member_invites');
            void loadAll(() => true);
          }
        }, 900);
        channel = supabase
          .channel(`team-invites:${routeTeamId}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'team_member_invites', filter: `team_id=eq.${routeTeamId}` }, () => { scheduled?.run(); })
          .subscribe(realtimeStatusLogger('team-invites'));
      }
      // Live incoming invites for the current user (across all teams).
      let incomingScheduled: ReturnType<typeof debounce> | null = null;
      let incomingChannel: ReturnType<typeof supabase.channel> | null = null;
      const uid = userIdRef.current;
      if (isSupabaseConfigured && uid) {
        incomingScheduled = debounce(() => {
          if (active) {
            invalidateRpc('list_my_team_invites');
            invalidateRpc('list_my_league_invites');
            void loadIncomingInvites(() => true);
          }
        }, 900);
        incomingChannel = supabase
          .channel(`team-invites-incoming:${uid}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'team_member_invites', filter: `invited_user=eq.${uid}` }, () => { incomingScheduled?.run(); })
          .subscribe(realtimeStatusLogger('team-invites-incoming'));
      }
      return () => {
        active = false;
        scheduled?.cancel();
        incomingScheduled?.cancel();
        if (channel) void supabase.removeChannel(channel);
        if (incomingChannel) void supabase.removeChannel(incomingChannel);
      };
    }, [loadAll, loadIncomingInvites, routeTeamId]),
  );

  const reload = useCallback(() => {
    invalidateRpc('list_team_invites');
    invalidateRpc('list_team_member_invites');
    invalidateRpc('list_my_team_invites');
    invalidateRpc('list_my_league_invites');
    setLoadError(null);
    void loadAll(() => true);
  }, [loadAll]);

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
      toast.error(friendlyError(error), tx('Search failed', 'खोज असफल'));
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
      toast.error(friendlyError(error), tx('Could not invite player', 'खेलाडीलाई निमन्त्रणा गर्न सकिएन'));
      return;
    }
    setInvitedUserIds((prev) => ({ ...prev, [player.id]: true }));
    invalidateRpc('list_team_member_invites');
    await loadDirectInvites(teamId, () => true);
    toast.success(
      tx(`Invited ${player.display_name} to ${teamName}!`, `${teamName} मा ${player.display_name} लाई निमन्त्रणा गरियो!`),
      tx('Invitation Sent', 'निमन्त्रणा पठाइयो'),
    );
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
      showToast.error(friendlyError(error), tx('Could not create invite', 'निमन्त्रणा बनाउन सकिएन'));
      return;
    }
    setInviteCode(String(data));
    toast.success(
      tx('Squad invite code created! Share it with all your players.', 'खेलाडी निमन्त्रणा कोड बन्यो! सबै खेलाडीसँग शेयर गर्नुहोस्।'),
      tx('Invite Ready', 'निमन्त्रणा तयार'),
    );
    invalidateRpc('list_team_invites');
    const { data: invites } = await cachedRpc<TeamInvite[]>('list_team_invites', { p_team_id: teamId });
    if (invites) setActiveInvites(invites as TeamInvite[]);
  };

  const revokeInvite = async (invite: TeamInvite) => {
    const ok = await showConfirm({
      title: tx('Revoke invite?', 'निमन्त्रणा रद्द गर्ने?'),
      message: tx(
        `This code has been used ${invite.uses} of ${invite.max_uses} times. Revoking will immediately invalidate it.`,
        `यो कोड ${invite.max_uses} मध्ये ${invite.uses} पटक प्रयोग भएको छ। रद्द गर्दा तुरुन्तै अमान्य हुनेछ।`,
      ),
      confirmText: tx('Revoke', 'रद्द गर्नुहोस्'),
      cancelText: tx('Cancel', 'बन्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setRevokingId(invite.id);
    const { error } = await supabase.rpc('revoke_team_invite', { p_invite_id: invite.id });
    setRevokingId(null);
    if (error) {
      showToast.error(friendlyError(error), tx('Could not revoke invite', 'निमन्त्रणा रद्द गर्न सकिएन'));
      return;
    }
    setActiveInvites((current) => current.filter((item) => item.id !== invite.id));
    invalidateRpc('list_team_invites');
    toast.success(tx('Invite revoked.', 'निमन्त्रणा रद्द भयो।'), tx('Done', 'भयो'));
  };

  const acceptInvite = async () => {
    const code = acceptCode.trim();
    if (!code) {
      toast.warn(
        tx('Paste the team invite code you received.', 'तपाईंले पाएको टोली निमन्त्रणा कोड टाँस्नुहोस्।'),
        tx('Enter an invite code', 'निमन्त्रणा कोड लेख्नुहोस्'),
      );
      return;
    }
    setWorking(true);
    const { data, error } = await supabase.rpc('accept_team_invite', { p_code: code });
    setWorking(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, tx('Could not accept invite', 'निमन्त्रणा स्वीकार गर्न सकिएन'));
      return;
    }
    if (!data) {
      const msg = tx(
        'That invite code is invalid, expired, revoked, or no longer available.',
        'त्यो निमन्त्रणा कोड अमान्य, म्याद सकिएको, रद्द गरिएको वा अब उपलब्ध छैन।',
      );
      toast.error(msg, tx('Invalid Invite Code', 'अमान्य निमन्त्रणा कोड'));
      return;
    }
    toast.success(
      tx('You have joined the team successfully!', 'तपाईं सफलतापूर्वक टोलीमा जोडिनुभयो!'),
      tx('Invite Accepted', 'निमन्त्रणा स्वीकार भयो'),
    );
    navigation.navigate('MyTeams');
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
      showToast.error(friendlyError(error), tx('Could not update invite', 'निमन्त्रणा अद्यावधिक गर्न सकिएन'));
      return;
    }
    setIncomingTeamInvites((current) => current.filter((item) => item.id !== invite.id));
    invalidateRpc('list_my_team_invites');
    toast.success(
      accept
        ? tx(`Joined ${invite.team_name}!`, `तपाईं ${invite.team_name} मा जोडिनुभयो!`)
        : tx(`Declined invitation from ${invite.team_name}.`, `${invite.team_name} को निमन्त्रणा अस्वीकार गर्नुभयो।`),
      accept ? tx('Invite Accepted', 'निमन्त्रणा स्वीकार भयो') : tx('Invite Declined', 'निमन्त्रणा अस्वीकार भयो'),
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
      showToast.error(
        friendlyError(error),
        tx('Could not update tournament invite', 'टुर्नामेन्ट निमन्त्रणा अद्यावधिक गर्न सकिएन'),
      );
      return;
    }
    setIncomingLeagueInvites((current) => current.filter((item) => item.id !== invite.id));
    invalidateRpc('list_my_league_invites');
    toast.success(
      accept
        ? tx(`${invite.team_name} joined ${invite.league_name}!`, `${invite.team_name} ले ${invite.league_name} मा भाग लियो!`)
        : tx(`Declined ${invite.league_name} invitation.`, `${invite.league_name} को निमन्त्रणा अस्वीकार गर्नुभयो।`),
      accept ? tx('Tournament Joined', 'टुर्नामेन्टमा जोडियो') : tx('Invite Declined', 'निमन्त्रणा अस्वीकार भयो'),
    );
  };

  const cancelDirectInvite = async (invite: DirectTeamInvite) => {
    const ok = await showConfirm({
      title: tx('Cancel invitation?', 'निमन्त्रणा रद्द गर्ने?'),
      message: tx(`Cancel the pending invitation for ${invite.display}?`, `${invite.display} का लागि बाँकी निमन्त्रणा रद्द गर्ने?`),
      confirmText: tx('Cancel Invite', 'निमन्त्रणा रद्द गर्नुहोस्'),
      cancelText: tx('Keep', 'राख्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setRevokingId(invite.id);
    const { error } = await supabase.rpc('cancel_team_member_invite', { p_invite_id: invite.id });
    setRevokingId(null);
    if (error) {
      showToast.error(friendlyError(error), tx('Could not cancel invite', 'निमन्त्रणा रद्द गर्न सकिएन'));
      return;
    }
    setDirectInvites((current) =>
      current.map((item) => (item.id === invite.id ? { ...item, status: 'cancelled' } : item)),
    );
    invalidateRpc('list_team_member_invites');
    toast.success(tx('Direct invitation cancelled.', 'प्रत्यक्ष निमन्त्रणा रद्द भयो।'), tx('Cancelled', 'रद्द भयो'));
  };

  const invitePhone = async () => {
    if (!teamId) return;
    if (!(await requireVerifiedPhone())) return;
    const normalized = phone.trim();
    if (!/^\+?[0-9][0-9\s-]{7,17}$/.test(normalized)) {
      toast.warn(
        tx('Enter a valid phone number with country code.', 'कन्ट्री कोड सहित मान्य फोन नम्बर लेख्नुहोस्।'),
        tx('Check phone number', 'फोन नम्बर जाँच्नुहोस्'),
      );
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
      toast.error(errMsg, tx('Could not invite player', 'खेलाडीलाई निमन्त्रणा गर्न सकिएन'));
      return;
    }
    setPhone('');
    invalidateRpc('list_team_member_invites');
    await loadDirectInvites(teamId, () => true);
    toast.success(tx('Invitation sent to player!', 'खेलाडीलाई निमन्त्रणा पठाइयो!'), tx('Invite Created', 'निमन्त्रणा बन्यो'));
    showToast.success(
      tx('The player can accept the invitation after signing in with this number.', 'यही नम्बरबाट साइन इन गरेपछि खेलाडीले निमन्त्रणा स्वीकार गर्न सक्छ।'),
      tx('Invite created', 'निमन्त्रणा बन्यो'),
    );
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
      showToast.warn(
        tx(
          'Enter one or more valid phone numbers separated by commas or new lines.',
          'कमा वा नयाँ लाइनले छुट्याइएको एक वा बढी मान्य फोन नम्बर लेख्नुहोस्।',
        ),
        tx('Check phone numbers', 'फोन नम्बरहरू जाँच्नुहोस्'),
      );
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
      invalidateRpc('list_team_member_invites');
      await loadDirectInvites(teamId, () => true);
      toast.success(
        tx(`Invited ${sent} player${sent === 1 ? '' : 's'} to ${teamName}!`, `${teamName} मा ${sent} खेलाडीलाई निमन्त्रणा गरियो!`),
        tx('Squad Invites Sent', 'खेलाडी निमन्त्रणा पठाइयो'),
      );
    }
    if (failed > 0) {
      showToast.error(
        tx(
          `${sent} invited, ${failed} could not be invited (already invited or invalid).`,
          `${sent} लाई निमन्त्रणा गरियो, ${failed} लाई गर्न सकिएन (पहिले नै निमन्त्रित वा अमान्य)।`,
        ),
        tx('Batch invite summary', 'थोक निमन्त्रणा सारांश'),
      );
    }
  };

  const formatExpiry = (expiresAt: string, currentMs: number) => {
    const diff = new Date(expiresAt).getTime() - (currentMs || new Date(expiresAt).getTime());
    if (diff <= 0) return tx('Expired', 'म्याद सकियो');
    const hours = Math.round(diff / 3_600_000);
    if (hours < 24) return tx(`Expires in ${hours}h`, `${hours} घण्टामा म्याद सकिन्छ`);
    return tx(`Expires ${new Date(expiresAt).toLocaleDateString()}`, `${new Date(expiresAt).toLocaleDateString()} मा म्याद सकिन्छ`);
  };

  const directStatusMeta = (status: string): { label: string; tone: StatusTone } => {
    switch (status) {
      case 'pending':
        return { label: tx('Pending', 'बाँकी'), tone: 'warn' };
      case 'accepted':
        return { label: tx('Accepted', 'स्वीकार'), tone: 'success' };
      case 'declined':
        return { label: tx('Declined', 'अस्वीकार'), tone: 'muted' };
      case 'expired':
        return { label: tx('Expired', 'समय सकिएको'), tone: 'muted' };
      case 'revoked':
      case 'cancelled':
        return { label: tx('Revoked', 'रद्द'), tone: 'danger' };
      default:
        return { label: status, tone: 'muted' };
    }
  };

  return (
    <Screen
      header={
        <ScreenHeader
          title={teamId ? tx('Team invitations', 'टोली निमन्त्रणा') : tx('Join a team', 'टोलीमा जोडिनुहोस्')}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
          }
        />
      }
      scrollViewProps={{
        keyboardShouldPersistTaps: 'handled',
        refreshControl: (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              reload();
            }}
            tintColor={colors.accent}
          />
        ),
      }}
    >
      {!isOnline ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconMd} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached invitations.', 'अफलाइन — भण्डारित निमन्त्रणाहरू देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      {loading ? (
        <FormSkeleton rows={4} />
      ) : (
        <View style={formColumn}>
          {loadError ? (
            <ErrorState
              title={tx('Could not load invitations', 'निमन्त्रणाहरू लोड गर्न सकिएन')}
              message={loadError}
              retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
              onRetry={reload}
              style={styles.mbSm}
            />
          ) : null}
          {teamId ? (
            <>
              <Text style={styles.subTitle}>{teamName}</Text>

              {newTeam === '1' ? (
                <Card variant="accent" style={styles.cardGap}>
                  <View style={styles.bannerRow}>
                    <Ionicons name="rocket-outline" size={control.iconMd} color={colors.accent} />
                    <View style={styles.flex1}>
                      <Text style={styles.bannerTitle}>{tx('Team created! Invite your squad now', 'टोली बन्यो! अहिले आफ्ना खेलाडीलाई निमन्त्रणा गर्नुहोस्')}</Text>
                      <Text style={styles.bannerBody}>
                        {tx(
                          'Generate a squad invite link or invite players directly so your whole team is connected on NSL.',
                          'NSL मा समग्र टोली जोडिन खेलाडी निमन्त्रणा लिङ्क बनाउनुहोस् वा सिधै खेलाडीलाई निमन्त्रणा गर्नुहोस्।',
                        )}
                      </Text>
                    </View>
                  </View>
                </Card>
              ) : myRole === 'coach' ? (
                <Card variant="accent" style={styles.cardGap}>
                  <View style={styles.bannerRow}>
                    <Ionicons name="clipboard-outline" size={control.iconMd} color={colors.accent} />
                    <View style={styles.flex1}>
                      <Text style={styles.bannerTitle}>{tx('Coach Mode · Connect Your Players', 'प्रशिक्षक मोड · आफ्ना खेलाडी जोड्नुहोस्')}</Text>
                      <Text style={styles.bannerBody}>
                        {tx(
                          'Share your squad invite link or invite players below to bring them onto NSL.',
                          'NSL मा ल्याउन तल आफ्नो खेलाडी निमन्त्रणा लिङ्क शेयर गर्नुहोस् वा खेलाडीलाई निमन्त्रणा गर्नुहोस्।',
                        )}
                      </Text>
                    </View>
                  </View>
                </Card>
              ) : null}

              {isAdmin ? (
                <>
                  <SectionTitle title={tx('Invite all squad members (link & code)', 'सबै खेलाडीलाई निमन्त्रणा गर्नुहोस् (लिङ्क र कोड)')} />
                  {inviteCode ? (
                    <View style={styles.codeBox}>
                      <Text selectable style={styles.code}>
                        {inviteCode}
                      </Text>
                      <Button
                        size="sm"
                        variant="soft"
                        label={tx('Copy', 'कपी गर्नुहोस्')}
                        onPress={() => {
                          void Clipboard.setStringAsync(inviteCode);
                          toast.success(tx('Invite code copied.', 'निमन्त्रणा कोड कपी भयो।'));
                        }}
                      />
                    </View>
                  ) : (
                    <Button
                      block
                      loading={working}
                      label={working ? tx('Creating…', 'बनाउँदै…') : tx('Create squad invite link (25 uses)', 'खेलाडी निमन्त्रणा लिङ्क बनाउनुहोस् (२५ प्रयोग)')}
                      onPress={() => void createInvite()}
                    />
                  )}
                  {inviteCode ? (
                    <Button
                      block
                      variant="soft"
                      icon="share-social-outline"
                      label={tx('Share squad invite link', 'खेलाडी निमन्त्रणा लिङ्क शेयर गर्नुहोस्')}
                      style={styles.mtSm}
                      onPress={() =>
                        void Share.share({
                          message: buildTeamInviteShareMessage({
                            teamName,
                            inviteCode,
                            isCoachInvite: myRole === 'coach',
                          }),
                        })
                      }
                    />
                  ) : null}

                  <SectionTitle title={tx('Search & invite NSL players', 'NSL खेलाडी खोज्नुहोस् र निमन्त्रणा गर्नुहोस्')} />
                  <View style={styles.row}>
                    <View style={styles.flex1}>
                      <Input
                        placeholder={tx('Search registered players by name...', 'नामबाट दर्ता भएका खेलाडी खोज्नुहोस्...')}
                        value={playerQuery}
                        onChangeText={setPlayerQuery}
                        onSubmitEditing={() => void searchPlayers()}
                        returnKeyType="search"
                      />
                    </View>
                    <Button
                      size="sm"
                      label={tx('Find', 'खोत्नुहोस्')}
                      loading={searchingPlayers}
                      disabled={!playerQuery.trim()}
                      onPress={() => void searchPlayers()}
                    />
                  </View>
                  {playerResults.length === 0 ? (
                    <EmptyState
                      emoji="🔍"
                      title={tx('No players found', 'कुनै खेलाडी भेटिएन')}
                      subtitle={tx('Search by name to find NSL players to invite.', 'निमन्त्रणा गर्न नामबाट NSL खेलाडी खोज्नुहोस्।')}
                    />
                  ) : playerResults.map((p) => {
                    const alreadyInvited = Boolean(invitedUserIds[p.id]);
                    return (
                      <ListRow
                        key={p.id}
                        avatar={<Avatar name={p.display_name} imageUrl={p.avatar_url} size="sm" />}
                        title={p.display_name}
                        subtitle={[p.position, skillLabel(p.skill, language), p.area_label].filter(Boolean).join(' · ') || tx('NSL Player', 'NSL खेलाडी')}
                        actions={
                          <Button
                            size="sm"
                            variant={alreadyInvited ? 'ghost' : 'primary'}
                            label={alreadyInvited ? tx('Invited', 'निमन्त्रित') : tx('Invite', 'निमन्त्रणा')}
                            loading={invitingUserId === p.id}
                            disabled={alreadyInvited || invitingUserId !== null}
                            onPress={() => void inviteRegisteredPlayer(p)}
                          />
                        }
                        onPress={() => navigation.navigate('SinglePlayerProfile', { id: p.id })}
                      />
                    );
                  })}

                  <SectionTitle title={tx('Active invites', 'सक्रिय निमन्त्रणा')} />
                  {activeInvites.length === 0 ? (
                    <Text style={styles.emptyInvites}>{tx('No active invite codes.', 'कुनै सक्रिय निमन्त्रणा कोड छैन।')}</Text>
                  ) : (
                    activeInvites.map((invite) => (
                      <ListRow
                        key={invite.id}
                        avatar={<Ionicons name="ticket-outline" size={control.iconMd} color={colors.accent} />}
                        title={tx(`${invite.uses} / ${invite.max_uses} uses`, `${invite.max_uses} मध्ये ${invite.uses} प्रयोग`)}
                        subtitle={formatExpiry(invite.expires_at, nowMs)}
                        actions={
                          <Button
                            size="sm"
                            variant="danger"
                            label={tx('Revoke', 'रद्द गर्नुहोस्')}
                            disabled={revokingId === invite.id}
                            onPress={() => void revokeInvite(invite)}
                          />
                        }
                      />
                    ))
                  )}

                  <SectionTitle title={tx('Invite a player by phone', 'फोनबाट खेलाडीलाई निमन्त्रणा')} />
                  <View style={styles.row}>
                    <View style={styles.flex1}>
                      <Input
                        placeholder="+977 98XXXXXXXX"
                        keyboardType="phone-pad"
                        value={phone}
                        onChangeText={setPhone}
                        maxLength={20}
                      />
                    </View>
                    <Button size="sm" label={tx('Invite', 'निमन्त्रणा')} loading={working} onPress={() => void invitePhone()} />
                  </View>

                  <SectionTitle title={tx('Bulk invite players (comma or line separated)', 'थोक खेलाडी निमन्त्रणा (कमा वा लाइनले छुट्याइएको)')} />
                  <TextArea
                    placeholder={'+977 98XXXXXXXX\n+977 98YYYYYYYY'}
                    value={bulkPhones}
                    onChangeText={setBulkPhones}
                    maxLength={500}
                  />
                  <Button
                    block
                    variant="soft"
                    icon="people-outline"
                    label={working ? tx('Sending…', 'पठाउँदै…') : tx('Send batch invites', 'थोक निमन्त्रणा पठाउनुहोस्')}
                    loading={working}
                    style={styles.mtSm}
                    onPress={() => void inviteBulkPhones()}
                  />

                  <SectionTitle title={tx('Direct invitations', 'प्रत्यक्ष निमन्त्रणा')} />
                  {directInvites.length === 0 ? (
                    <Text style={styles.emptyInvites}>{tx('No direct invitations sent yet.', 'अहिलेसम्म कुनै प्रत्यक्ष निमन्त्रणा पठाइएको छैन।')}</Text>
                  ) : (
                    directInvites.map((invite) => {
                      const meta = directStatusMeta(invite.status);
                      return (
                        <ListRow
                          key={invite.id}
                          avatar={
                            <Ionicons
                              name={invite.kind === 'user' ? 'person-outline' : 'call-outline'}
                              size={control.iconMd}
                              color={colors.accent}
                            />
                          }
                          title={invite.display}
                          subtitle={formatExpiry(invite.expires_at, nowMs)}
                          actions={
                            <View style={styles.statusRow}>
                              <StatusPill label={meta.label} tone={meta.tone} />
                              {invite.status === 'pending' ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  label={tx('Cancel', 'रद्द गर्नुहोस्')}
                                  disabled={revokingId === invite.id}
                                  onPress={() => void cancelDirectInvite(invite)}
                                />
                              ) : null}
                            </View>
                          }
                        />
                      );
                    })
                  )}
                </>
              ) : (
                <Text style={styles.subTitle}>{tx('Enter the invite code shared by a team captain.', 'टोली कप्तानले शेयर गरेको निमन्त्रणा कोड लेख्नुहोस्।')}</Text>
              )}
            </>
          ) : (
            <View style={styles.mbSm}>
              <Text style={styles.subTitle}>
                {tx(
                  'Enter the invite code shared by a team captain, accept a pending invite below, or browse public teams.',
                  'टोली कप्तानले शेयर गरेको कोड लेख्नुहोस्, तल बाँकी निमन्त्रणा स्वीकार गर्नुहोस्, वा सार्वजनिक टोलीहरू हेर्नुहोस्।',
                )}
              </Text>
              <Button
                block
                variant="soft"
                icon="search-outline"
                label={tx('Browse Teams Directory', 'टोली निर्देशिका हेर्नुहोस्')}
                onPress={() => navigation.navigate('TeamDirectory')}
              />
            </View>
          )}

          {incomingTeamInvites.length > 0 ? (
            <>
              <SectionTitle title={tx('Team invitations for you', 'तपाईंका लागि टोली निमन्त्रणा')} />
              {incomingTeamInvites.map((invite) => (
                <ListRow
                  key={invite.id}
                  avatar={<Ionicons name="shield-checkmark-outline" size={control.iconMd} color={colors.accent} />}
                  title={invite.team_name}
                  subtitle={
                    (invite.invited_by_name
                      ? tx(`Invited by ${invite.invited_by_name} · `, `${invite.invited_by_name} ले निमन्त्रणा गर्नुभयो · `)
                      : '') + formatExpiry(invite.expires_at, nowMs)
                  }
                  actions={
                    <>
                      <Button
                        size="sm"
                        label={tx('Accept', 'स्वीकार')}
                        loading={respondingId === invite.id}
                        disabled={respondingId !== null}
                        onPress={() => void respondToDirectInvite(invite, true)}
                      />
                      <Button
                        size="sm"
                        variant="danger"
                        label={tx('Decline', 'अस्वीकार')}
                        disabled={respondingId !== null}
                        onPress={() => void respondToDirectInvite(invite, false)}
                      />
                    </>
                  }
                />
              ))}
            </>
          ) : null}

          {incomingLeagueInvites.length > 0 ? (
            <>
              <SectionTitle title={tx('Tournament invitations', 'टुर्नामेन्ट निमन्त्रणा')} />
              {incomingLeagueInvites.map((invite) => (
                <ListRow
                  key={invite.id}
                  avatar={<Ionicons name="trophy-outline" size={control.iconMd} color={colors.accent} />}
                  title={invite.league_name}
                  subtitle={
                    tx(`For ${invite.team_name}`, `${invite.team_name} का लागि`) +
                    (invite.invited_by_name
                      ? tx(` · by ${invite.invited_by_name}`, ` · ${invite.invited_by_name}  बाट`)
                      : '')
                  }
                  actions={
                    <>
                      <Button
                        size="sm"
                        label={tx('Accept', 'स्वीकार')}
                        loading={respondingId === invite.id}
                        disabled={respondingId !== null}
                        onPress={() => void respondToLeagueInvite(invite, true)}
                      />
                      <Button
                        size="sm"
                        variant="danger"
                        label={tx('Decline', 'अस्वीकार')}
                        disabled={respondingId !== null}
                        onPress={() => void respondToLeagueInvite(invite, false)}
                      />
                    </>
                  }
                />
              ))}
            </>
          ) : null}

          <SectionTitle title={tx('Have an invite code?', 'निमन्त्रणा कोड छ?')} />
          <View style={styles.row}>
            <View style={styles.flex1}>
              <Input
                placeholder={tx('Team invite code', 'टोली निमन्त्रणा कोड')}
                value={acceptCode}
                onChangeText={setAcceptCode}
                autoCapitalize="characters"
              />
            </View>
            <Button size="sm" label={working ? '…' : tx('Join', 'जोडिनुहोस्')} loading={working} onPress={() => void acceptInvite()} />
          </View>
        </View>
      )}
    </Screen>
  );
}
