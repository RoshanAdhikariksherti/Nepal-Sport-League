import { friendlyError } from '@/lib/errors';
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Button,
  Card,
  CachedImage,
  Input,
  ListRow,
  Screen,
  ScreenHeader,
  SectionTitle,
  Select,
  SwitchRow,
  TextArea,
  useToast,
} from '@/components/ui';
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
import { useSports } from '@/lib/sports';
import { canManageTeam, hasTeamAdminRole, teamRoleLabel } from '@/lib/team-roles';
import { cleanTeamAbout, formatCategoryTag, parseTeamGender, type TeamGenderCategory } from '@/lib/team-category';
import { useLanguage } from '@/lib/i18n';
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
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        content: { paddingBottom: 8 },
        empty: { ...commonStyles.empty, textAlign: 'center', marginTop: 40 },
        logoPicker: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 10,
          marginBottom: 16,
          borderWidth: 1,
          borderColor: colors.border,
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
        selectRow: { flexGrow: 0, marginBottom: 6 },
        selectRowContent: { gap: 10, paddingRight: 16 },
        selectField: { width: 150, marginBottom: 12 },
        selectWideField: { width: 178, marginBottom: 12 },
        capacityRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 8,
          marginBottom: 12,
          borderWidth: 1,
          borderColor: colors.border,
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
        memberCard: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          padding: 10,
          borderRadius: 8,
          marginBottom: 8,
          borderWidth: 1,
          borderColor: colors.border,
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
        memberActions: { alignItems: 'flex-end', gap: 4 },
        removeBtn: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 4 },
        removeText: { color: colors.danger, fontSize: 10 },
        dangerGap: { marginTop: 8 },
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
          Alert.alert(tx('Could not load team', 'टोली लोड गर्न सकिएन'), friendlyError(error));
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
      Alert.alert(
        tx('About is too long', 'परिचय धेरै लामो छ'),
        tx(
          `Shorten the about text to ${280 - (category ? 20 : 0)} characters.`,
          `परिचय पाठ ${280 - (category ? 20 : 0)} अक्षरसम्म छोट्याउनुहोस्।`,
        ),
      );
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

      toast.success(
        tx('Team details & home ground updated!', 'टोली विवरण र घर मैदान अद्यावधिक भयो!'),
        tx('Team Updated', 'टोली अद्यावधिक भयो'),
      );
    } catch (error) {
      Alert.alert(tx('Could not save team', 'टोली सुरक्षित गर्न सकिएन'), friendlyError(error));
    } finally {
      setSaving(false);
    }
  };

  const chooseLogo = async () => {
    if (!team || !canEdit) return;
    if (logoLocked) {
      Alert.alert(
        tx('Logo change locked', 'लगो परिवर्तन बन्द छ'),
        logoUnlockDate
          ? tx(
              `You can change the team logo again after ${logoUnlockDate.toLocaleDateString()}.`,
              `${logoUnlockDate.toLocaleDateString()} पछि तपाईं फेरि टोली लगो परिवर्तन गर्न सक्नुहुन्छ।`,
            )
          : tx('You can change the team logo again 90 days after the last change.', 'पछिल्लो परिवर्तनको ९० दिनपछि तपाईं फेरि टोली लगो परिवर्तन गर्न सक्नुहुन्छ।'),
      );
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        tx('Photo access needed', 'फोटो पहुँच आवश्यक'),
        tx('Allow photo access to choose a team logo.', 'टोली लगो रोज्न फोटो पहुँच अनुमति दिनुहोस्।'),
      );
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
      Alert.alert(
        tx('Unsupported image', 'असमर्थित तस्बिर'),
        tx('Choose a JPEG, PNG, or WebP image.', 'JPEG, PNG वा WebP तस्बिर रोज्नुहोस्।'),
      );
      return;
    }
    setUploadingLogo(true);
    try {
      const path = await uploadImage('team-logos', team.id, asset.uri, mimeType as ImageType);
      setLogoPath(path);
      setLogoUrl(await getImageUrl('team-logos', path));
      setLogoUpdatedAt(new Date().toISOString());
      toast.success(tx('Team logo uploaded. Tap Save to publish.', 'टोली लगो अपलोड भयो। प्रकाशित गर्न सुरक्षितमा ट्याप गर्नुहोस्।'));
    } catch (error) {
      Alert.alert(tx('Could not upload logo', 'लगो अपलोड गर्न सकिएन'), friendlyError(error));
    } finally {
      setUploadingLogo(false);
    }
  };

  const removeMember = (member: Member) =>
    Alert.alert(
      tx('Remove member?', 'सदस्य हटाउने?'),
      tx(
        `Remove ${member.display_name} from ${team?.name}?`,
        `${member.display_name} लाई ${team?.name} बाट हटाउने?`,
      ),
      [
        { text: tx('Keep', 'राख्नुहोस्'), style: 'cancel' },
        {
          text: tx('Remove', 'हटाउनुहोस्'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const { error } = await supabase.rpc('remove_member', {
                p_team_id: id,
                p_user_id: member.user_id,
              });
              if (error) Alert.alert(tx('Could not remove member', 'सदस्य हटाउन सकिएन'), friendlyError(error));
              else {
                setMembers((current) => current.filter((item) => item.user_id !== member.user_id));
                toast.success(tx(`${member.display_name} removed from squad.`, `${member.display_name} स्क्वाडबाट हटाइयो।`));
              }
            })();
          },
        },
      ],
    );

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
      next === 'admin'
        ? tx('Admin', 'व्यवस्थापक')
        : next === 'coach'
          ? tx('Coach', 'प्रशिक्षक')
          : next === 'vice_captain'
            ? tx('Vice-captain', 'उप-कप्तान')
            : tx('Player', 'खेलाडी');
    Alert.alert(
      tx(`Make ${label}?`, `${label} बनाउने?`),
      next === 'vice_captain'
        ? tx('The existing vice-captain will become a player.', 'विद्यमान उप-कप्तान खेलाडी बन्नेछ।')
        : next === 'coach'
          ? tx(
              'Coaches can invite players, manage join requests, and post recruitment.',
              'प्रशिक्षकले खेलाडी निमन्त्रणा गर्न, जोडिन अनुरोध व्यवस्थापन गर्न र भर्ना पोस्ट गर्न सक्छन्।',
            )
          : undefined,
      [
        { text: tx('Cancel', 'रद्द'), style: 'cancel' },
        {
          text: tx(`Set as ${label}`, `${label} बनाउनुहोस्`),
          onPress: () => {
            void (async () => {
              const { error } = await supabase.rpc('set_member_role', {
                p_team_id: id,
                p_user_id: member.user_id,
                p_role: next,
              });
              if (error) Alert.alert(tx('Could not update role', 'भूमिका अद्यावधिक गर्न सकिएन'), friendlyError(error));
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
                toast.success(tx(`${member.display_name} is now ${label}.`, `${member.display_name} अब ${label} हुनुहुन्छ।`));
              }
            })();
          },
        },
      ],
    );
  };

  const leaveTeam = () =>
    Alert.alert(
      tx('Leave team?', 'टोली छोड्ने?'),
      canManageTeam(team?.my_role)
        ? tx(
            'The app will not let an admin leave until another member is made admin, so it will ask you to transfer first.',
            'अर्को सदस्य व्यवस्थापक नबनेसम्म एपले व्यवस्थापकलाई छोड्न दिँदैन, त्यसैले पहिले हस्तान्तरण गर्न भनिनेछ।',
          )
        : tx(
            `You will be removed from ${team?.name ?? 'the team'} and dropped from any upcoming lineups.`,
            `तपाईं ${team?.name ?? 'टोली'} बाट हटाइनेछनुहुन्छ र आउँदै गरेका कुनै पनि लाइनअपबाट हटाइनेछ।`,
          ),
      [
        { text: tx('Stay', 'रहनुहोस्'), style: 'cancel' },
        {
          text: tx('Leave team', 'टोली छोड्नुहोस्'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const { error } = await supabase.rpc('leave_team', { p_team_id: id });
              if (error) Alert.alert(tx('Could not leave team', 'टोली छोड्न सकिएन'), friendlyError(error));
              else navigation.goBack();
            })();
          },
        },
      ],
    );

  const deleteTeam = () =>
    Alert.alert(
      tx('Delete team?', 'टोली मेटाउने?'),
      tx('This action is permanent. Teams with active matches cannot be deleted.', 'यो कार्य स्थायी हो। सक्रिय खेल भएका टोलीहरू मेटाउन मिल्दैन।'),
      [
        { text: tx('Keep team', 'टोली राख्नुहोस्'), style: 'cancel' },
        {
          text: tx('Delete team', 'टोली मेटाउनुहोस्'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const { error } = await supabase.rpc('delete_team', { p_team_id: id });
              if (error) Alert.alert(tx('Could not delete team', 'टोली मेटाउन सकिएन'), friendlyError(error));
              else navigation.goBack();
            })();
          },
        },
      ],
    );

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Manage team', 'टोली विवरण व्यवस्थापन')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
          }
          right={
            canEdit ? (
              <Button
                size="sm"
                label={saving ? tx('Saving...', 'सुरक्षित हुँदै...') : tx('Save', 'सुरक्षित')}
                loading={saving}
                disabled={loading}
                onPress={() => void save()}
              />
            ) : null
          }
        />
      }
    >
      {loading ? (
        <FormSkeleton rows={6} />
      ) : !team ? (
        <Text style={styles.empty}>{tx('Open this screen from one of your teams.', 'यो स्क्रिन आफ्ना कुनै एक टोलीबाट खोल्नुहोस्।')}</Text>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          <SectionTitle title={tx('Team details', 'टोली विवरण')} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx('Choose team logo', 'टोली लगो रोज्नुहोस्')}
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
                  ? tx('Uploading logo...', 'लगो अपलोड हुँदै...')
                  : logoLocked
                    ? tx('Logo locked', 'लगो बन्द छ')
                    : canEdit
                      ? tx('Change team logo', 'टोली लगो परिवर्तन')
                      : tx('Team logo', 'टोली लगो')}
              </Text>
              <Text style={styles.memberRole}>
                {logoLocked && logoUnlockDate
                  ? tx(`Can be changed after ${logoUnlockDate.toLocaleDateString()}.`, `${logoUnlockDate.toLocaleDateString()} पछि परिवर्तन गर्न मिल्नेछ।`)
                  : canEdit
                    ? tx('Private image, visible to team viewers', 'निजी तस्बिर, टोली दर्शकहरूले हेर्न सक्ने')
                    : tx('Only the team captain or an app admin can change the logo', 'केवल टोली कप्तान वा एप व्यवस्थापकले मात्र लगो परिवर्तन गर्न सक्छन्')}
              </Text>
            </View>
            {canEdit && !logoLocked ? (
              <Ionicons name="camera-outline" size={20} color={colors.accent} />
            ) : canEdit ? (
              <Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} />
            ) : null}
          </TouchableOpacity>

          <Input label={tx('Team name', 'टोली नाम')} value={name} onChangeText={setName} maxLength={40} editable={canEdit} />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.selectRow}
            contentContainerStyle={styles.selectRowContent}
          >
            <Select
              label={tx('Sport', 'खेल')}
              style={styles.selectField}
              disabled
              value={String(team.sport_id)}
              options={sports.map((s) => ({ value: String(s.id), label: s.name }))}
              onChange={() => {}}
            />
            <Select
              label={tx('Skill level', 'सीप स्तर')}
              placeholder={tx('Select skill', 'सीप रोज्नुहोस्')}
              style={styles.selectField}
              disabled={!canEdit}
              value={skill}
              options={[
                { value: 'beginner', label: tx('Beginner', 'नयाँ') },
                { value: 'intermediate', label: tx('Intermediate', 'मध्यम') },
                { value: 'pro', label: tx('Pro', 'उन्नत') },
              ]}
              onChange={(v) => setSkill(v as SkillLevel)}
            />
            <Select
              label={tx('Division / Gender', 'विभाग / लिङ्ग')}
              placeholder={tx('Select division', 'विभाग रोज्नुहोस्')}
              style={styles.selectWideField}
              disabled={!canEdit}
              value={category}
              options={[
                { value: 'men', label: tx("Men's", 'पुरुष'), icon: 'male' },
                { value: 'women', label: tx("Women's", 'महिला'), icon: 'female' },
                { value: 'coed', label: tx('Co-ed / Mixed', 'मिश्रित'), icon: 'people' },
              ]}
              onChange={(v) => setCategory(v as TeamGenderCategory)}
            />
          </ScrollView>

          <View style={styles.capacityRow}>
            <View>
              <Text style={styles.memberName}>{tx('Squad capacity', 'स्क्वाड क्षमता')}</Text>
              <Text style={styles.memberRole}>
                {members.length} {tx('current members', 'वर्तमान सदस्य')} · {tx('Range', 'दायरा')} {minTeamSize}–{maxTeamSize}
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

          <Input label={tx('Home area', 'घर क्षेत्र')} value={area} onChangeText={setArea} maxLength={60} editable={canEdit} />

          <TeamGroundSelector value={groundSelection} onChange={setGroundSelection} disabled={!canEdit || saving} />

          {groundSelection.groundName.trim() || isValidCoordinates(groundSelection.lat, groundSelection.lng) ? (
            <View style={{ marginBottom: 12 }}>
              <GroundLocationActions
                groundId={groundSelection.groundId}
                groundName={groundSelection.groundName || tx(`${name} Home Ground`, `${name} घर मैदान`)}
                areaLabel={area}
                lat={groundSelection.lat}
                lng={groundSelection.lng}
                compact
              />
            </View>
          ) : null}

          <TextArea label={tx('About', 'परिचय')} value={aboutText} onChangeText={setAboutText} maxLength={240} editable={canEdit} />

          <SwitchRow
            label={tx('Public team', 'सार्वजनिक टोली')}
            sublabel={tx('Visible in team search', 'टोली खोजमा देखिने')}
            value={isPublic}
            onValueChange={setIsPublic}
            disabled={!canEdit}
          />
          <SwitchRow
            label={tx('Official Sports Club', 'आधिकारिक खेल क्लब')}
            sublabel={tx('Display official club badge & profile', 'आधिकारिक क्लब ब्याज र प्रोफाइल देखाउनुहोस्')}
            value={isClub}
            onValueChange={setIsClub}
            disabled={!canEdit}
          />
          {isClub ? (
            <>
              <Input
                label={tx('Founded year', 'स्थापना वर्ष')}
                value={foundedYear}
                onChangeText={setFoundedYear}
                placeholder={tx('e.g. 2018', 'जस्तै २०१८')}
                keyboardType="number-pad"
                maxLength={4}
                editable={canEdit}
              />
              <Input
                label={tx('Club website / social URL', 'क्लब वेबसाइट / सोसल URL')}
                value={website}
                onChangeText={setWebsite}
                placeholder="https://..."
                autoCapitalize="none"
                maxLength={120}
                editable={canEdit}
              />
            </>
          ) : null}

          {canRunRequests ? (
            <>
              <SectionTitle title={tx('Squad growth & recruitment', 'स्क्वाड वृद्धि र भर्ना')} />
              <ListRow
                title={tx('Invite squad members & connect players', 'स्क्वाड सदस्य निमन्त्रणा गर्नुहोस् र खेलाडी जोड्नुहोस्')}
                onPress={() => navigation.navigate('TeamInvite', { teamId: team.id })}
              />
              <ListRow
                title={tx('Review team and match requests', 'टोली र खेल अनुरोधहरू समीक्षा')}
                onPress={() => navigation.navigate('JoinRequests', { teamId: team.id })}
              />
              <ListRow
                title={tx('Post recruitment / open spots', 'भर्ना / खुला स्थान पोस्ट')}
                onPress={() => navigation.navigate('PostOpenSpots', { teamId: team.id, mode: 'recruitment' })}
              />
              <ListRow
                title={tx('Team updates & posts', 'टोली अपडेट र पोस्ट')}
                onPress={() => navigation.navigate('TeamPostsFeed', { teamId: team.id })}
              />
            </>
          ) : null}

          <SectionTitle title={`${tx('Members', 'सदस्यहरू')} (${members.length})`} />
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
                <View style={styles.memberActions}>
                  <TouchableOpacity style={styles.removeBtn} onPress={() => changeMemberRole(member)}>
                    <Text style={[styles.removeText, { color: colors.accent }]}>
                      {member.role === 'admin'
                        ? tx('Make player', 'खेलाडी बनाउनुहोस्')
                        : member.role === 'coach'
                          ? tx('Make VC', 'उप-कप्तान बनाउनुहोस्')
                          : member.role === 'vice_captain'
                            ? tx('Make admin', 'व्यवस्थापक बनाउनुहोस्')
                            : tx('Make coach', 'प्रशिक्षक बनाउनुहोस्')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.removeBtn} onPress={() => removeMember(member)}>
                    <Text style={styles.removeText}>{tx('Remove', 'हटाउनुहोस्')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </TouchableOpacity>
          ))}

          <SectionTitle title={tx('Danger zone', 'जोखिम क्षेत्र')} titleColor={colors.danger} />
          <Card>
            {team.my_role ? (
              <Button block variant="danger" label={tx('Leave team', 'टोली छोड्नुहोस्')} onPress={leaveTeam} />
            ) : null}
            {canManageTeam(team.my_role) ? (
              <Button
                block
                variant="danger"
                label={tx('Delete team', 'टोली मेटाउनुहोस्')}
                style={team.my_role ? styles.dangerGap : undefined}
                onPress={deleteTeam}
              />
            ) : null}
          </Card>
        </ScrollView>
      )}
    </Screen>
  );
}
