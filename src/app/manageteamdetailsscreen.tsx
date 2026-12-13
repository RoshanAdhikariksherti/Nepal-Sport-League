import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { CachedImage, useToast } from '@/components/ui';
import {
  GroundLocationActions,
  invalidateGroundsCache,
  loadCachedGrounds,
  matchGroundFromList,
  TeamGroundSelector,
  type GroundSelectionValue,
} from '@/components/ground/GroundLocationActions';
import { formColumn } from '@/lib/responsive';
import { addGround } from '@/lib/realtime-service';
import { isValidCoordinates } from '@/lib/ground-location';
import { normalizeGroundPricing } from '@/lib/ground-pricing';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl, uploadImage, type ImageType } from '@/lib/storage';
import { useSports, sportName } from '@/lib/sports';
import { canManageTeam, hasTeamAdminRole, teamRoleLabel } from '@/lib/team-roles';
import { cleanTeamAbout, formatCategoryTag, parseTeamGender, type TeamGenderCategory } from '@/lib/team-category';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type Team = {
  id: string;
  name: string;
  sport_id: number;
  logo_path: string | null;
  logo_updated_at: string | null;
  home_area: string;
  home_ground: string | null;
  home_lat?: number | null;
  home_lng?: number | null;
  about: string | null;
  team_size: number;
  skill: string;
  is_public: boolean;
  entity_type?: 'team' | 'club';
  is_official?: boolean;
  founded_year?: number | null;
  website?: string | null;
  my_role: string | null;
  is_platform_admin?: boolean;
};

type Member = {
  user_id: string;
  display_name: string;
  role: string;
  position: string | null;
  matches_played: number;
  rating_avg: number | null;
};

type SkillLevel = 'beginner' | 'intermediate' | 'pro';

export default function ManageTeamDetailsScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: commonStyles.header,
        headerTitle: commonStyles.headerTitle,
        saveText: commonStyles.avatarText,
        content: { padding: 16, paddingBottom: 32 },
        loader: commonStyles.loader,
        empty: commonStyles.empty,
        sectionTitle: { color: colors.accent, fontSize: 14, fontWeight: 'bold', marginTop: 12, marginBottom: 8 },
        logoPicker: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 10,
          marginBottom: 16,
        },
        logo: { width: 48, height: 48, borderRadius: 24 },
        logoPlaceholder: {
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        },
        logoCopy: { flex: 1 },
        label: { color: colors.textSecondary, fontSize: 12, marginBottom: 4 },
        input: { backgroundColor: colors.surface, color: colors.text, padding: 10, borderRadius: 8, marginBottom: 12 },
        multiline: { minHeight: 70, textAlignVertical: 'top' },
        chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
        chip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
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
        switchRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 8,
          marginBottom: 12,
        },
        counterGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        counterBtn: {
          width: 30,
          height: 30,
          borderRadius: 15,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        },
        counterVal: { color: colors.text, fontSize: 14, fontWeight: 'bold', minWidth: 24, textAlign: 'center' },
        actionRowBtn: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 8,
          marginBottom: 8,
        },
        actionRowText: { color: colors.text, fontSize: 13, fontWeight: '600' },
        memberCard: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          padding: 10,
          borderRadius: 8,
          marginBottom: 8,
        },
        avatar: {
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: colors.surfaceAlt,
          justifyContent: 'center',
          alignItems: 'center',
        },
        avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 11 },
        memberCopy: { flex: 1, marginLeft: 10 },
        memberName: { color: colors.text, fontWeight: 'bold', fontSize: 13 },
        memberRole: { color: colors.textMuted, fontSize: 10, textTransform: 'capitalize' },
        removeBtn: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 4 },
        removeText: { color: colors.danger, fontSize: 10 },
        dangerTitle: { color: colors.danger, fontSize: 13, fontWeight: 'bold', marginTop: 16, marginBottom: 6 },
        deleteTeamBtn: { backgroundColor: colors.surfaceNeutral, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
        deleteTeamText: { color: colors.danger, fontWeight: 'bold' },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [team, setTeam] = useState<Team | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [skill, setSkill] = useState<SkillLevel>('intermediate');
  const [teamSize, setTeamSize] = useState(11);
  const [aboutText, setAboutText] = useState('');
  const [category, setCategory] = useState<TeamGenderCategory | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [isClub, setIsClub] = useState(false);
  const [foundedYear, setFoundedYear] = useState('');
  const [website, setWebsite] = useState('');
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoUpdatedAt, setLogoUpdatedAt] = useState<string | null>(null);
  const [groundSelection, setGroundSelection] = useState<GroundSelectionValue>({
    groundId: null,
    groundName: '',
    lat: null,
    lng: null,
    ownershipType: 'public',
    hourlyRateNpr: '',
    registerGround: false,
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [myId, setMyId] = useState<string | null>(null);

  const canEdit = canManageTeam(team?.my_role) || team?.is_platform_admin === true;
  const canRunMembers = canManageTeam(team?.my_role);
  const canRunRequests = hasTeamAdminRole(team?.my_role);

  const sportMeta = sports.find((s) => s.id === team?.sport_id);
  const minTeamSize = Math.max(sportMeta?.min_team_size ?? 2, members.length || 2);
  const maxTeamSize = sportMeta?.max_team_size ?? 30;

  const logoUnlockDate = logoUpdatedAt
    ? new Date(new Date(logoUpdatedAt).getTime() + 90 * 24 * 60 * 60 * 1000)
    : null;
  const logoLocked = logoUnlockDate !== null && logoUnlockDate.getTime() > nowMs;

  const load = useCallback(
    async (active: () => boolean) => {
      if (!id || !isSupabaseConfigured) {
        if (active()) {
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      const [teamResult, squadResult, sessionResult, coordResult, groundList] = await Promise.all([
        supabase.rpc('get_team_profile', { p_team_id: id }),
        supabase.rpc('get_team_squad', { p_team_id: id }),
        supabase.auth.getSession(),
        supabase.from('teams').select('home_lat, home_lng').eq('id', id).maybeSingle(),
        loadCachedGrounds().catch(() => []),
      ]);
      if (teamResult.error) throw teamResult.error;
      if (squadResult.error) throw squadResult.error;
      const row = teamResult.data as Team;
      const url = row.logo_path ? await getImageUrl('team-logos', row.logo_path).catch(() => null) : null;
      const matchedGround = matchGroundFromList(groundList, null, row.home_ground);
      const rawLat = coordResult.data?.home_lat != null ? Number(coordResult.data.home_lat) : matchedGround?.lat ?? null;
      const rawLng = coordResult.data?.home_lng != null ? Number(coordResult.data.home_lng) : matchedGround?.lng ?? null;

      if (active()) {
        setTeam({ ...row, home_lat: rawLat, home_lng: rawLng });
        setName(row.name);
        setArea(row.home_area);
        setSkill((row.skill as SkillLevel) || 'intermediate');
        setTeamSize(row.team_size);
        setCategory(parseTeamGender(row.about));
        setAboutText(cleanTeamAbout(row.about));
        setIsPublic(row.is_public);
        setIsClub(row.entity_type === 'club');
        setFoundedYear(row.founded_year ? String(row.founded_year) : '');
        setWebsite(row.website ?? '');
        setLogoPath(row.logo_path);
        setLogoUrl(url);
        setLogoUpdatedAt(row.logo_updated_at ?? null);
        setGroundSelection({
          groundId: matchedGround?.id ?? null,
          groundName: row.home_ground ?? '',
          lat: rawLat != null && Number.isFinite(Number(rawLat)) ? Number(rawLat) : null,
          lng: rawLng != null && Number.isFinite(Number(rawLng)) ? Number(rawLng) : null,
          ownershipType: matchedGround ? normalizeGroundPricing(matchedGround).ownershipType : 'public',
          hourlyRateNpr:
            matchedGround && normalizeGroundPricing(matchedGround).hourlyRateNpr
              ? String(normalizeGroundPricing(matchedGround).hourlyRateNpr)
              : '',
          registerGround: false,
        });
        setNowMs(Date.now());
        setMyId(sessionResult.data.session?.user.id ?? null);
        setMembers((squadResult.data ?? []) as Member[]);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void load(() => active).catch((error: unknown) => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
          Alert.alert('Could not load team', friendlyError(error));
        }
      });
      return () => {
        active = false;
      };
    }, [load]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load(() => true).catch(() => setRefreshing(false));
  }, [load]);

  const save = async () => {
    if (!team || !canEdit) return;
    const about = category ? formatCategoryTag(category, aboutText.trim()) : aboutText.trim() || null;
    if (about && about.length > 280) {
      Alert.alert('About is too long', `Shorten the about text to ${280 - (category ? 20 : 0)} characters.`);
      return;
    }
    setSaving(true);
    try {
      const hasCoords = isValidCoordinates(groundSelection.lat, groundSelection.lng);
      const cleanGround = groundSelection.groundName.trim();
      if (!groundSelection.groundId && groundSelection.registerGround && hasCoords && cleanGround.length >= 2) {
        const parsedRate = groundSelection.hourlyRateNpr
          ? Number.parseInt(groundSelection.hourlyRateNpr, 10)
          : null;
        await addGround({
          name: cleanGround,
          areaLabel: area.trim(),
          lat: groundSelection.lat as number,
          lng: groundSelection.lng as number,
          isPaid: groundSelection.ownershipType === 'private',
          ownershipType: groundSelection.ownershipType,
          hourlyRateNpr:
            groundSelection.ownershipType === 'private' && parsedRate && parsedRate > 0 ? parsedRate : null,
        }).catch(() => undefined);
        invalidateGroundsCache();
      }

      const { error } = await supabase.rpc('update_team', {
        p_team_id: team.id,
        p_name: name.trim(),
        p_home_area: area.trim(),
        p_about: about,
        p_team_size: teamSize,
        p_is_public: isPublic,
        p_logo_path: logoPath,
        p_home_lat: hasCoords ? Number((groundSelection.lat as number).toFixed(2)) : null,
        p_home_lng: hasCoords ? Number((groundSelection.lng as number).toFixed(2)) : null,
        p_skill: skill,
        p_home_ground: cleanGround || null,
      });
      if (error) throw error;

      const parsedYear = foundedYear.trim() ? Number.parseInt(foundedYear.trim(), 10) : null;
      const validYear = parsedYear && parsedYear >= 1900 && parsedYear <= 2100 ? parsedYear : null;
      const { error: clubErr } = await supabase.rpc('set_team_club_profile', {
        p_team_id: team.id,
        p_entity_type: isClub ? 'club' : 'team',
        p_is_official: isClub,
        p_founded_year: isClub ? validYear : null,
        p_website: isClub ? website.trim() || null : null,
      });
      if (clubErr) throw clubErr;

      toast.success('Team details & home ground updated!', 'Team Updated');
    } catch (error) {
      Alert.alert('Could not save team', friendlyError(error));
    } finally {
      setSaving(false);
    }
  };

  const chooseLogo = async () => {
    if (!team || !canEdit) return;
    if (logoLocked) {
      Alert.alert(
        'Logo change locked',
        logoUnlockDate
          ? `You can change the team logo again after ${logoUnlockDate.toLocaleDateString()}.`
          : 'You can change the team logo again 90 days after the last change.',
      );
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access to choose a team logo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType;
    if (mimeType !== 'image/jpeg' && mimeType !== 'image/png' && mimeType !== 'image/webp') {
      Alert.alert('Unsupported image', 'Choose a JPEG, PNG, or WebP image.');
      return;
    }
    setUploadingLogo(true);
    try {
      const path = await uploadImage('team-logos', team.id, asset.uri, mimeType as ImageType);
      setLogoPath(path);
      setLogoUrl(await getImageUrl('team-logos', path));
      setLogoUpdatedAt(new Date().toISOString());
      toast.success('Team logo uploaded. Tap Save to publish.');
    } catch (error) {
      Alert.alert('Could not upload logo', friendlyError(error));
    } finally {
      setUploadingLogo(false);
    }
  };

  const removeMember = (member: Member) =>
    Alert.alert('Remove member?', `Remove ${member.display_name} from ${team?.name}?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const { error } = await supabase.rpc('remove_member', {
              p_team_id: id,
              p_user_id: member.user_id,
            });
            if (error) Alert.alert('Could not remove member', friendlyError(error));
            else {
              setMembers((current) => current.filter((item) => item.user_id !== member.user_id));
              toast.success(`${member.display_name} removed from squad.`);
            }
          })();
        },
      },
    ]);

  const changeMemberRole = (member: Member) => {
    const next: 'admin' | 'coach' | 'vice_captain' | 'player' =
      member.role === 'player'
        ? 'coach'
        : member.role === 'coach'
          ? 'vice_captain'
          : member.role === 'vice_captain'
            ? 'admin'
            : 'player';
    const label =
      next === 'admin' ? 'Admin' : next === 'coach' ? 'Coach' : next === 'vice_captain' ? 'Vice-captain' : 'Player';
    Alert.alert(
      `Make ${label}?`,
      next === 'vice_captain'
        ? 'The existing vice-captain will become a player.'
        : next === 'coach'
          ? 'Coaches can invite players, manage join requests, and post recruitment.'
          : undefined,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Set as ${label}`,
          onPress: () => {
            void (async () => {
              const { error } = await supabase.rpc('set_member_role', {
                p_team_id: id,
                p_user_id: member.user_id,
                p_role: next,
              });
              if (error) Alert.alert('Could not update role', friendlyError(error));
              else {
                setMembers((current) =>
                  current.map((item) =>
                    item.user_id === member.user_id
                      ? { ...item, role: next }
                      : next === 'vice_captain' && item.role === 'vice_captain'
                        ? { ...item, role: 'player' }
                        : item,
                  ),
                );
                toast.success(`${member.display_name} is now ${label}.`);
              }
            })();
          },
        },
      ],
    );
  };

  const leaveTeam = () =>
    Alert.alert(
      'Leave team?',
      canManageTeam(team?.my_role)
        ? 'The app will not let an admin leave until another member is made admin, so it will ask you to transfer first.'
        : `You will be removed from ${team?.name ?? 'the team'} and dropped from any upcoming lineups.`,
      [
        { text: 'Stay', style: 'cancel' },
        {
          text: 'Leave team',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const { error } = await supabase.rpc('leave_team', { p_team_id: id });
              if (error) Alert.alert('Could not leave team', friendlyError(error));
              else navigation.goBack();
            })();
          },
        },
      ],
    );

  const deleteTeam = () =>
    Alert.alert('Delete team?', 'This action is permanent. Teams with active matches cannot be deleted.', [
      { text: 'Keep team', style: 'cancel' },
      {
        text: 'Delete team',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const { error } = await supabase.rpc('delete_team', { p_team_id: id });
            if (error) Alert.alert('Could not delete team', friendlyError(error));
            else navigation.goBack();
          })();
        },
      },
    ]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Manage team</Text>
        {canEdit ? (
          <TouchableOpacity onPress={() => void save()} disabled={saving || loading}>
            <Text style={styles.saveText}>{saving ? 'Saving...' : 'Save'}</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 36 }} />
        )}
      </View>
      {loading ? (
        <FormSkeleton rows={6} />
      ) : !team ? (
        <Text style={styles.empty}>Open this screen from one of your teams.</Text>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          <Text style={styles.sectionTitle}>Team details</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Choose team logo"
            style={styles.logoPicker}
            disabled={!canEdit || uploadingLogo}
            onPress={() => void chooseLogo()}
          >
            {logoUrl ? (
              <CachedImage source={logoUrl} style={styles.logo} />
            ) : (
              <View style={styles.logoPlaceholder}>
                <Ionicons name="shield-outline" size={28} color={colors.accent} />
              </View>
            )}
            <View style={styles.logoCopy}>
              <Text style={styles.memberName}>
                {uploadingLogo
                  ? 'Uploading logo...'
                  : logoLocked
                    ? 'Logo locked'
                    : canEdit
                      ? 'Change team logo'
                      : 'Team logo'}
              </Text>
              <Text style={styles.memberRole}>
                {logoLocked && logoUnlockDate
                  ? `Can be changed after ${logoUnlockDate.toLocaleDateString()}.`
                  : canEdit
                    ? 'Private image, visible to team viewers'
                    : 'Only the team captain or an app admin can change the logo'}
              </Text>
            </View>
            {canEdit && !logoLocked ? (
              <Ionicons name="camera-outline" size={20} color={colors.accent} />
            ) : canEdit ? (
              <Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} />
            ) : null}
          </TouchableOpacity>

          <Text style={styles.label}>Team name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={40} editable={canEdit} />

          <Text style={styles.label}>Sport</Text>
          <TextInput style={styles.input} value={sportName(sports, team.sport_id)} editable={false} />

          <Text style={styles.label}>Skill level</Text>
          <View style={styles.chipRow}>
            {(['beginner', 'intermediate', 'pro'] as const).map((lvl) => {
              const active = skill === lvl;
              return (
                <TouchableOpacity
                  key={lvl}
                  style={[styles.chip, active && styles.chipActive]}
                  disabled={!canEdit}
                  onPress={() => setSkill(lvl)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {lvl.charAt(0).toUpperCase() + lvl.slice(1)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Division</Text>
          <View style={styles.chipRow}>
            {[
              { id: 'men' as const, label: "Men's" },
              { id: 'women' as const, label: "Women's" },
              { id: 'coed' as const, label: 'Co-ed / Mixed' },
            ].map((cat) => {
              const active = category === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[styles.chip, active && styles.chipActive]}
                  disabled={!canEdit}
                  onPress={() => setCategory(cat.id)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.switchRow}>
            <View>
              <Text style={styles.memberName}>Squad capacity</Text>
              <Text style={styles.memberRole}>
                {members.length} current members · Range {minTeamSize}–{maxTeamSize}
              </Text>
            </View>
            <View style={styles.counterGroup}>
              <TouchableOpacity
                style={styles.counterBtn}
                disabled={!canEdit || teamSize <= minTeamSize}
                onPress={() => setTeamSize(Math.max(minTeamSize, teamSize - 1))}
              >
                <Ionicons name="remove" size={16} color={colors.accent} />
              </TouchableOpacity>
              <Text style={styles.counterVal}>{teamSize}</Text>
              <TouchableOpacity
                style={styles.counterBtn}
                disabled={!canEdit || teamSize >= maxTeamSize}
                onPress={() => setTeamSize(Math.min(maxTeamSize, teamSize + 1))}
              >
                <Ionicons name="add" size={16} color={colors.accent} />
              </TouchableOpacity>
            </View>
          </View>

          <Text style={styles.label}>Home area</Text>
          <TextInput style={styles.input} value={area} onChangeText={setArea} maxLength={60} editable={canEdit} />

          <TeamGroundSelector value={groundSelection} onChange={setGroundSelection} disabled={!canEdit || saving} />

          {groundSelection.groundName.trim() || isValidCoordinates(groundSelection.lat, groundSelection.lng) ? (
            <View style={{ marginBottom: 12 }}>
              <GroundLocationActions
                groundId={groundSelection.groundId}
                groundName={groundSelection.groundName || `${name} Home Ground`}
                areaLabel={area}
                lat={groundSelection.lat}
                lng={groundSelection.lng}
                compact
              />
            </View>
          ) : null}

          <Text style={styles.label}>About</Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={aboutText}
            onChangeText={setAboutText}
            maxLength={240}
            multiline
            editable={canEdit}
          />

          <View style={styles.switchRow}>
            <View>
              <Text style={styles.memberName}>Public team</Text>
              <Text style={styles.memberRole}>Visible in team search</Text>
            </View>
            <Switch
              value={isPublic}
              onValueChange={setIsPublic}
              disabled={!canEdit}
              trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
              thumbColor={isPublic ? colors.onPrimary : colors.textMuted}
            />
          </View>
          <View style={styles.switchRow}>
            <View>
              <Text style={styles.memberName}>Official Sports Club</Text>
              <Text style={styles.memberRole}>Display official club badge &amp; profile</Text>
            </View>
            <Switch
              value={isClub}
              onValueChange={setIsClub}
              disabled={!canEdit}
              trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
              thumbColor={isClub ? colors.onPrimary : colors.textMuted}
            />
          </View>
          {isClub ? (
            <>
              <Text style={styles.label}>Founded year</Text>
              <TextInput
                style={styles.input}
                value={foundedYear}
                onChangeText={setFoundedYear}
                placeholder="e.g. 2018"
                placeholderTextColor={colors.textPlaceholder}
                keyboardType="number-pad"
                maxLength={4}
                editable={canEdit}
              />
              <Text style={styles.label}>Club website / social URL</Text>
              <TextInput
                style={styles.input}
                value={website}
                onChangeText={setWebsite}
                placeholder="https://..."
                placeholderTextColor={colors.textPlaceholder}
                autoCapitalize="none"
                maxLength={120}
                editable={canEdit}
              />
            </>
          ) : null}

          {canRunRequests ? (
            <>
              <Text style={styles.sectionTitle}>Squad growth &amp; recruitment</Text>
              <TouchableOpacity
                style={styles.actionRowBtn}
                onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}
              >
                <Text style={styles.actionRowText}>Invite squad members &amp; connect players</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionRowBtn}
                onPress={() => navigation.navigate('JoinRequests', { teamId: team.id })}
              >
                <Text style={styles.actionRowText}>Review team and match requests</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionRowBtn}
                onPress={() => navigation.navigate('PostOpenSpots', { teamId: team.id, mode: 'recruitment' })}
              >
                <Text style={styles.actionRowText}>Post recruitment / open spots</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionRowBtn}
                onPress={() => navigation.navigate('TeamPostsFeed', { teamId: team.id })}
              >
                <Text style={styles.actionRowText}>Team updates &amp; posts</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.accent} />
              </TouchableOpacity>
            </>
          ) : null}

          <Text style={styles.sectionTitle}>Members ({members.length})</Text>
          {members.map((member) => (
            <TouchableOpacity
              key={member.user_id}
              style={styles.memberCard}
              onPress={() => navigation.navigate('SinglePlayerProfile', { id: member.user_id })}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {member.display_name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase())
                    .join('')}
                </Text>
              </View>
              <View style={styles.memberCopy}>
                <Text style={styles.memberName}>{member.display_name}</Text>
                <Text style={styles.memberRole}>
                  {teamRoleLabel(member.role)}
                  {member.position ? ` · ${member.position}` : ''}
                </Text>
              </View>
              {canRunMembers && member.role !== 'captain' && member.user_id !== myId ? (
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <TouchableOpacity style={styles.removeBtn} onPress={() => changeMemberRole(member)}>
                    <Text style={[styles.removeText, { color: colors.accent }]}>
                      {member.role === 'admin'
                        ? 'Make player'
                        : member.role === 'coach'
                          ? 'Make VC'
                          : member.role === 'vice_captain'
                            ? 'Make admin'
                            : 'Make coach'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.removeBtn} onPress={() => removeMember(member)}>
                    <Text style={styles.removeText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </TouchableOpacity>
          ))}

          <>
            <Text style={styles.dangerTitle}>Danger zone</Text>
            {team.my_role ? (
              <TouchableOpacity style={styles.deleteTeamBtn} onPress={leaveTeam}>
                <Text style={styles.deleteTeamText}>Leave team</Text>
              </TouchableOpacity>
            ) : null}
            {canManageTeam(team.my_role) ? (
              <TouchableOpacity style={[styles.deleteTeamBtn, { marginTop: 8 }]} onPress={deleteTeam}>
                <Text style={styles.deleteTeamText}>Delete team</Text>
              </TouchableOpacity>
            ) : null}
          </>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
