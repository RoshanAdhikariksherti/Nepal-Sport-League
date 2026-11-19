import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, Share, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type TeamInvite = {
  id: string;
  expires_at: string;
  max_uses: number;
  uses: number;
  revoked: boolean;
  created_at: string;
};

export default function TeamInviteScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    loader: commonStyles.loader,
    content: { padding: 16 },
    subTitle: { color: colors.textMuted, fontSize: 13, marginBottom: 20 },
    sectionLabel: { color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginTop: 14, marginBottom: 8 },
    codeBox: { backgroundColor: colors.surface, padding: 12, borderRadius: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    code: { color: colors.accent, fontSize: 14, flex: 1 },
    copyBtn: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
    copyText: { color: colors.text, fontSize: 11 },
    primaryBtn: { backgroundColor: colors.accent, borderRadius: 8, padding: 13, alignItems: 'center' },
    primaryText: commonStyles.primaryButtonText,
    secondaryBtn: { backgroundColor: colors.surfaceAlt, borderRadius: 8, padding: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 8 },
    secondaryText: commonStyles.avatarText,
    row: { flexDirection: 'row', gap: 8 },
    input: { flex: 1, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 12, borderRadius: 8, minHeight: 44 },
    smallBtn: { backgroundColor: colors.accent, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8 },
    smallBtnText: commonStyles.primaryButtonText,
    // Invite list
    inviteCard: { backgroundColor: colors.surface, borderRadius: 8, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
    inviteMeta: { flex: 1 },
    inviteUses: { color: colors.text, fontSize: 12, fontWeight: '600' },
    inviteExpiry: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
    revokeBtn: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
    revokeText: { color: colors.danger, fontSize: 11 },
    emptyInvites: { color: colors.textMuted, fontSize: 12, fontStyle: 'italic', marginBottom: 8 },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { teamId: routeTeamId } = useLocalSearchParams<{ teamId?: string }>();
  const [teamId, setTeamId] = useState(routeTeamId ?? '');
  const [teamName, setTeamName] = useState('Your team');
  const [inviteCode, setInviteCode] = useState('');
  const [acceptCode, setAcceptCode] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [activeInvites, setActiveInvites] = useState<TeamInvite[]>([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);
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

  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      const id = routeTeamId ?? '';
      if (!id || !isSupabaseConfigured) { if (active) setLoading(false); return; }
      try {
        const [profileResult, { data: authData }] = await Promise.all([
          supabase.rpc('get_team_profile', { p_team_id: id }),
          supabase.auth.getUser(),
        ]);
        if (profileResult.error) throw profileResult.error;
        const profile = profileResult.data as { name: string; my_role: string | null };
        const myRole = profile.my_role;
        const admin = myRole === 'admin' || myRole === 'captain' || myRole === 'vice_captain';
        if (active) {
          setTeamId(id);
          setTeamName(profile.name);
          setIsAdmin(admin);
          setNowMs(Date.now());
        }
        // Load active invites only for admins
        if (admin && authData.user) {
          const { data: invites, error: invErr } = await supabase.rpc('list_team_invites', { p_team_id: id });
          if (!invErr && active) {
            setActiveInvites((invites ?? []) as TeamInvite[]);
          }
        }
      } catch (error) {
        if (active) Alert.alert('Could not load team', friendlyError(error));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [routeTeamId]));

  const createInvite = async () => {
    if (!teamId || working) return;
    if (!(await requireVerifiedPhone())) return;
    setWorking(true);
    const { data, error } = await supabase.rpc('create_team_invite', { p_team_id: teamId, p_ttl_hours: 72, p_max_uses: 10 });
    setWorking(false);
    if (error) { Alert.alert('Could not create invite', friendlyError(error)); return; }
    setInviteCode(String(data));
    toast.success('Invite code created! Tap copy to share with your teammates.', 'Invite Ready');
    // Refresh invite list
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
              if (error) { Alert.alert('Could not revoke invite', friendlyError(error)); return; }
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
    const { error } = await supabase.rpc('accept_team_invite', { p_code: code });
    setWorking(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not accept invite');
      Alert.alert('Could not accept invite', errMsg);
      return;
    }
    toast.success('You have joined the team successfully!', 'Invite Accepted');
    navigation.navigate('TeamManagement');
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
      if (error.message.includes('verify_phone')) { await requireVerifiedPhone(); return; }
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not invite player');
      Alert.alert('Could not invite player', errMsg);
      return;
    }
    setPhone('');
    toast.success('Invitation sent to player!', 'Invite Created');
    Alert.alert('Invite created', 'The player can accept the invitation after signing in with this number.');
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
        <ScrollView contentContainerStyle={[styles.content, formColumn]}>
          {teamId ? (
            <>
              <Text style={styles.subTitle}>{teamName}</Text>

              {/* --- Create invite code (admin only) --- */}
              {isAdmin ? (
                <>
                  <Text style={styles.sectionLabel}>Invite players with a code</Text>
                  {inviteCode ? (
                    <View style={styles.codeBox}>
                      <Text selectable style={styles.code}>{inviteCode}</Text>
                      <TouchableOpacity
                        style={styles.copyBtn}
                        onPress={() => { void Clipboard.setStringAsync(inviteCode); Alert.alert('Copied', 'Invite code copied.'); }}
                      >
                        <Text style={styles.copyText}>Copy</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity style={styles.primaryBtn} disabled={working} onPress={() => void createInvite()}>
                      <Text style={styles.primaryText}>{working ? 'Creating…' : 'Create 72-hour invite code'}</Text>
                    </TouchableOpacity>
                  )}
                  {inviteCode ? (
                    <TouchableOpacity
                      style={styles.secondaryBtn}
                      onPress={() => void Share.share({ message: `Join ${teamName} in Nepal Sport League with invite code: ${inviteCode}` })}
                    >
                      <Ionicons name="share-social-outline" size={18} color={colors.accent} />
                      <Text style={styles.secondaryText}>Share code</Text>
                    </TouchableOpacity>
                  ) : null}

                  {/* --- Active invite list --- */}
                  <Text style={styles.sectionLabel}>Active invites</Text>
                  {activeInvites.length === 0 ? (
                    <Text style={styles.emptyInvites}>No active invite codes.</Text>
                  ) : (
                    activeInvites.map((invite) => (
                      <View key={invite.id} style={styles.inviteCard}>
                        <Ionicons name="ticket-outline" size={18} color={colors.accent} />
                        <View style={styles.inviteMeta}>
                          <Text style={styles.inviteUses}>{invite.uses} / {invite.max_uses} uses</Text>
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

                  {/* --- Invite by phone --- */}
                  <Text style={styles.sectionLabel}>Invite by phone</Text>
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
                </>
              ) : (
                <Text style={styles.subTitle}>Enter the invite code shared by a team captain.</Text>
              )}
            </>
          ) : (
            <Text style={styles.subTitle}>Enter the invite code shared by a team captain.</Text>
          )}

          {/* --- Accept invite code (always visible) --- */}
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
