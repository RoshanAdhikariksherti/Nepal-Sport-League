import { friendlyError } from '@/lib/errors';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import {
  Avatar,
  Button,
  Card,
  CachedImage,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  ListRow,
  Screen,
  ScreenHeader,
  SectionTitle,
  Select,
  showConfirm,
  showToast,
  StatusPill,
  SwitchRow,
  TextArea,
  type StatusTone,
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
import { cachedRpc, invalidateRpc, invalidateTeams, invalidatePlayers } from '@/lib/queries';
import { transferCaptainRpc } from '@/lib/rpc';
import { getImageUrl, uploadImage, type ImageType } from '@/lib/storage';
import { useSports } from '@/lib/sports';
import { canManageTeam, hasTeamAdminRole, teamRoleLabel } from '@/lib/team-roles';
import { cleanTeamAbout, formatCategoryTag, parseTeamGender, type TeamGenderCategory } from '@/lib/team-category';
import { useLanguage } from '@/lib/i18n';
import { isMissingRpcSignatureError } from '@/lib/schema-compat';
import { control } from '@/theme/colors';
import { useTheme } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type Team = {
  id: string;
  name: string;
  sport_id: number;
  logo_path: string | null;
  logo_updated_at: string | null;
  cover_path: string | null;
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

/** Short freshness window for the repeatable team reads; invalidated on every mutation. */
const TEAM_READ_TTL_MS = 15_000;

/** Map a squad role to a semantic pill tone so the chip reads consistently in both themes. */
function roleTone(role: string): StatusTone {
  switch (role) {
    case 'captain':
      return 'warn';
    case 'admin':
      return 'info';
    case 'coach':
    case 'vice_captain':
      return 'success';
    default:
      return 'muted';
  }
}

export default function ManageTeamDetailsScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const toast = useToast();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => (language === 'ne' ? nepali : english), [language]);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        content: { paddingBottom: spacing.sm },
        empty: { color: colors.textMuted, textAlign: 'center', padding: spacing.xl, marginTop: spacing.xxxl, fontSize: fontSize.body },
        logoPicker: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          backgroundColor: colors.surface,
          padding: spacing.md,
          borderRadius: radii.md2,
          marginBottom: spacing.base,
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
        selectRow: { flexGrow: 0, marginBottom: spacing.xs },
        selectRowContent: { gap: spacing.sm, paddingRight: spacing.base },
        selectField: { width: control.selectRowWidth, marginBottom: spacing.md },
        selectWideField: { width: control.selectRowWidth, marginBottom: spacing.md },
        capacityRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: colors.surface,
          padding: spacing.md,
          borderRadius: radii.sm2,
          marginBottom: spacing.md,
          borderWidth: 1,
          borderColor: colors.border,
        },
        counterGroup: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
        counterVal: { color: colors.text, fontSize: fontSize.body, fontWeight: fontWeight.bold, minWidth: spacing.lg, textAlign: 'center' },
        memberCard: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          padding: spacing.sm,
          borderRadius: radii.sm2,
          marginBottom: spacing.sm,
          borderWidth: 1,
          borderColor: colors.border,
        },
        memberRow: { flex: 1, flexDirection: 'row', alignItems: 'center' },
        memberCopy: { flex: 1, marginLeft: spacing.sm },
        memberMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs, flexWrap: 'wrap' },
        memberName: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.note },
        memberRole: { color: colors.textMuted, fontSize: fontSize.label, textTransform: 'capitalize' },
        memberActions: { alignItems: 'flex-end', gap: spacing.xs },
        offline: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          backgroundColor: colors.warningSoft,
          borderRadius: radii.md,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          marginBottom: spacing.md,
        },
        offlineText: { color: colors.warningAccent, fontSize: fontSize.small, fontWeight: fontWeight.semibold, flex: 1 },
        dangerGap: { marginTop: spacing.sm },
        coverPicker: {
          backgroundColor: colors.surface,
          borderRadius: radii.md2,
          borderWidth: 1,
          borderColor: colors.border,
          marginBottom: spacing.base,
          overflow: 'hidden',
        },
        coverImage: { width: '100%', height: 140 },
        coverFallback: {
          width: '100%',
          height: 140,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        },
        coverRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
        modalCard: {
          margin: spacing.xl,
          padding: spacing.lg,
          backgroundColor: colors.surface,
          borderRadius: radii.md2,
        },
        modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center' },
        modalGap: { marginBottom: spacing.md },
      }),
    [colors, spacing, radii, fontSize, fontWeight],
  );

  const navigation = useAppNavigation();
  const { isOnline } = useNetworkStatus();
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
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverCleared, setCoverCleared] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [positionFor, setPositionFor] = useState<Member | null>(null);
  const [positionDraft, setPositionDraft] = useState('');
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aboutError, setAboutError] = useState<string | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const loadedRef = useRef(false);

  const canEdit = canManageTeam(team?.my_role) || team?.is_platform_admin === true;
  const canRunMembers = canManageTeam(team?.my_role);
  const canRunRequests = hasTeamAdminRole(team?.my_role);

  const sportMeta = sports.find((s) => s.id === team?.sport_id);
  const minTeamSize = Math.max(sportMeta?.min_team_size ?? 1, members.length || 1);
  const maxTeamSize = sportMeta?.max_team_size ?? 30;

  const logoUnlockDate = logoUpdatedAt
    ? new Date(new Date(logoUpdatedAt).getTime() + 90 * 24 * 60 * 60 * 1000)
    : null;
  const logoLocked = logoUnlockDate !== null && logoUnlockDate.getTime() > nowMs;

  const load = useCallback(
    async (active: () => boolean, forceFresh = false) => {
      if (!id || !isSupabaseConfigured) {
        if (active()) {
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      const [teamResult, squadResult, sessionResult, coordResult, groundList] = await Promise.all([
        cachedRpc<Team>('get_team_profile', { p_team_id: id }, TEAM_READ_TTL_MS, undefined, forceFresh),
        cachedRpc<Member[]>('get_team_squad', { p_team_id: id }, TEAM_READ_TTL_MS, undefined, forceFresh),
        supabase.auth.getSession(),
        supabase.from('teams').select('home_lat, home_lng').eq('id', id).maybeSingle(),
        loadCachedGrounds().catch(() => []),
      ]);
      if (teamResult.error) throw teamResult.error;
      if (squadResult.error) throw squadResult.error;
      const row = teamResult.data as Team;
      const url = row.logo_path ? await getImageUrl('team-logos', row.logo_path).catch(() => null) : null;
      const cover = row.cover_path ? await getImageUrl('team-covers', row.cover_path).catch(() => null) : null;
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
        setCoverPath(row.cover_path ?? null);
        setCoverUrl(cover);
        setCoverCleared(false);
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
        setLoadError(null);
        loadedRef.current = true;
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
          const msg = friendlyError(error);
          if (loadedRef.current) showToast.error(msg, tx('Could not load team', 'टोली लोड गर्न सकिएन'));
          else setLoadError(msg);
        }
      });
      return () => {
        active = false;
      };
    }, [load, tx]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    invalidateRpc('get_team_profile');
    invalidateRpc('get_team_squad');
    void load(() => true, true).catch(() => setRefreshing(false));
  }, [load]);

  const save = async () => {
    if (!team || !canEdit || saving) return;
    const about = category ? formatCategoryTag(category, aboutText.trim()) : aboutText.trim() || null;
    if (about && about.length > 280) {
      setAboutError(
        tx(
          `Shorten the about text to ${280 - (category ? 20 : 0)} characters.`,
          `परिचय पाठ ${280 - (category ? 20 : 0)} अक्षरसम्म छोट्याउनुहोस्।`,
        ),
      );
      return;
    }
    setAboutError(null);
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

      const baseUpdatePayload = {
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
      };
      const coverChanged = coverCleared || coverPath !== (team.cover_path ?? null);
      let coverSaved = true;

      let { error } = await supabase.rpc('update_team', {
        ...baseUpdatePayload,
        p_cover_path: coverCleared ? null : coverPath,
        p_clear_cover: coverCleared,
      });
      if (error && isMissingRpcSignatureError(error)) {
        coverSaved = false;
        const legacyUpdate = await supabase.rpc('update_team', baseUpdatePayload);
        error = legacyUpdate.error;
      }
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
      if (clubErr && !(isMissingRpcSignatureError(clubErr) && !isClub)) throw clubErr;

      invalidateRpc('get_team_profile');
      invalidateRpc('get_team_squad');
      invalidateTeams();

      if (!coverSaved && coverChanged) {
        toast.warn(
          tx(
            'Team details were updated, but cover photos require applying the latest database update.',
            'टोली विवरण अद्यावधिक भयो, तर कभर फोटोको लागि पछिल्लो डाटाबेस अपडेट आवश्यक छ।',
          ),
          tx('Team Updated', 'टोली अद्यावधिक भयो'),
        );
      } else {
        toast.success(
          tx('Team details & home ground updated!', 'टोली विवरण र घर मैदान अद्यावधिक भयो!'),
          tx('Team Updated', 'टोली अद्यावधिक भयो'),
        );
      }
    } catch (error) {
      showToast.error(friendlyError(error), tx('Could not save team', 'टोली सुरक्षित गर्न सकिएन'));
    } finally {
      setSaving(false);
    }
  };

  const chooseLogo = async () => {
    if (!team || !canEdit) return;
    if (logoLocked) {
      showToast.info(
        logoUnlockDate
          ? tx(
              `You can change the team logo again after ${logoUnlockDate.toLocaleDateString()}.`,
              `${logoUnlockDate.toLocaleDateString()} पछि तपाईं फेरि टोली लगो परिवर्तन गर्न सक्नुहुन्छ।`,
            )
          : tx('You can change the team logo again 90 days after the last change.', 'पछिल्लो परिवर्तनको ९० दिनपछि तपाईं फेरि टोली लगो परिवर्तन गर्न सक्नुहुन्छ।'),
        tx('Logo change locked', 'लगो परिवर्तन बन्द छ'),
      );
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showToast.info(
        tx('Allow photo access to choose a team logo.', 'टोली लगो रोज्न फोटो पहुँच अनुमति दिनुहोस्।'),
        tx('Photo access needed', 'फोटो पहुँच आवश्यक'),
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
      showToast.error(
        tx('Choose a JPEG, PNG, or WebP image.', 'JPEG, PNG वा WebP तस्बिर रोज्नुहोस्।'),
        tx('Unsupported image', 'असमर्थित तस्बिर'),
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
      showToast.error(friendlyError(error), tx('Could not upload logo', 'लगो अपलोड गर्न सकिएन'));
    } finally {
      setUploadingLogo(false);
    }
  };

  const chooseCover = async () => {
    if (!team || !canEdit) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showToast.info(
        tx('Allow photo access to choose a team cover.', 'टोली कभर रोज्न फोटो पहुँच अनुमति दिनुहोस्।'),
        tx('Photo access needed', 'फोटो पहुँच आवश्यक'),
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType;
    if (mimeType !== 'image/jpeg' && mimeType !== 'image/png' && mimeType !== 'image/webp') {
      showToast.error(
        tx('Choose a JPEG, PNG, or WebP image.', 'JPEG, PNG वा WebP तस्बिर रोज्नुहोस्।'),
        tx('Unsupported image', 'असमर्थित तस्बिर'),
      );
      return;
    }
    setUploadingCover(true);
    try {
      const path = await uploadImage('team-covers', team.id, asset.uri, mimeType as ImageType);
      setCoverPath(path);
      setCoverUrl(await getImageUrl('team-covers', path));
      setCoverCleared(false);
      toast.success(tx('Team cover uploaded. Tap Save to publish.', 'टोली कभर अपलोड भयो। प्रकाशित गर्न सुरक्षितमा ट्याप गर्नुहोस्।'));
    } catch (error) {
      showToast.error(friendlyError(error), tx('Could not upload cover', 'कभर अपलोड गर्न सकिएन'));
    } finally {
      setUploadingCover(false);
    }
  };

  const removeCover = () => {
    if (!team || !canEdit) return;
    setCoverPath(null);
    setCoverUrl(null);
    setCoverCleared(true);
    toast.info(tx('Team cover removed. Tap Save to publish.', 'टोली कभर हटाइयो। प्रकाशित गर्न सुरक्षितमा ट्याप गर्नुहोस्।'));
  };

  const makeCaptain = useCallback(async (member: Member) => {
    if (busy || team?.my_role !== 'captain') return;
    const ok = await showConfirm({
      title: tx('Transfer captaincy?', 'कप्तानित्व हस्तान्तरण गर्ने?'),
      message: tx(
        `Make ${member.display_name} the captain of ${team.name}? You will become a regular member.`,
        `${member.display_name} लाई ${team.name} को कप्तान बनाउने? तपाईं सामान्य सदस्य बन्नुहुन्छ।`,
      ),
      confirmText: tx('Transfer captaincy', 'कप्तानित्व हस्तान्तरण'),
      cancelText: tx('Cancel', 'रद्द'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const { error } = await transferCaptainRpc(id as string, member.user_id);
      if (error) showToast.error(friendlyError(error), tx('Could not transfer captaincy', 'कप्तानित्व हस्तान्तरण गर्न सकिएन'));
      else {
        invalidateRpc('get_team_squad');
        invalidateRpc('get_team_profile');
        invalidateTeams();
        invalidatePlayers();
        void load(() => true, true);
        toast.success(
          tx(`${member.display_name} is now the captain.`, `${member.display_name} अब कप्तान हुनुहुन्छ।`),
        );
      }
    } finally {
      setBusy(false);
    }
  }, [busy, team, id, tx, toast, load]);

  const savePosition = useCallback(async (overridePosition?: string | null) => {
    const member = positionFor;
    if (!member || busy) return;
    const rawPosition = overridePosition !== undefined ? (overridePosition ?? '') : positionDraft;
    const nextPosition = rawPosition.trim() || null;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('set_member_position', {
        p_team_id: id,
        p_user_id: member.user_id,
        p_position: nextPosition,
      });
      if (error) showToast.error(friendlyError(error), tx('Could not update position', 'स्थान अद्यावधिक गर्न सकिएन'));
      else {
        invalidateRpc('get_team_squad');
        setMembers((current) =>
          current.map((item) => (item.user_id === member.user_id ? { ...item, position: nextPosition } : item)),
        );
        setPositionFor(null);
        setPositionDraft('');
        toast.success(
          nextPosition
            ? tx(`${member.display_name} plays ${nextPosition}.`, `${member.display_name} ले ${nextPosition} खेल्नुहुन्छ।`)
            : tx('Position cleared.', 'स्थान हटाइयो।'),
        );
      }
    } finally {
      setBusy(false);
    }
  }, [positionFor, positionDraft, busy, id, tx, toast]);

  const removeMember = useCallback(async (member: Member) => {
    if (busy) return;
    const ok = await showConfirm({
      title: tx('Remove member?', 'सदस्य हटाउने?'),
      message: tx(
        `Remove ${member.display_name} from ${team?.name}?`,
        `${member.display_name} लाई ${team?.name} बाट हटाउने?`,
      ),
      confirmText: tx('Remove', 'हटाउनुहोस्'),
      cancelText: tx('Keep', 'राख्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('remove_member', {
        p_team_id: id,
        p_user_id: member.user_id,
      });
      if (error) showToast.error(friendlyError(error), tx('Could not remove member', 'सदस्य हटाउन सकिएन'));
      else {
        invalidateRpc('get_team_squad');
        invalidateRpc('get_team_profile');
        invalidatePlayers();
        setMembers((current) => current.filter((item) => item.user_id !== member.user_id));
        toast.success(tx(`${member.display_name} removed from squad.`, `${member.display_name} स्क्वाडबाट हटाइयो।`));
      }
    } finally {
      setBusy(false);
    }
  }, [id, tx, toast, team?.name, busy]);

  const changeMemberRole = useCallback(async (member: Member) => {
    if (busy) return;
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
    const ok = await showConfirm({
      title: tx(`Make ${label}?`, `${label} बनाउने?`),
      message: next === 'vice_captain'
        ? tx('The existing vice-captain will become a player.', 'विद्यमान उप-कप्तान खेलाडी बन्नेछ।')
        : next === 'coach'
          ? tx(
              'Coaches can invite players, manage join requests, and post recruitment.',
              'प्रशिक्षकले खेलाडी निमन्त्रणा गर्न, जोडिन अनुरोध व्यवस्थापन गर्न र भर्ना पोस्ट गर्न सक्छन्।',
            )
        : undefined,
      confirmText: tx(`Set as ${label}`, `${label} बनाउनुहोस्`),
      cancelText: tx('Cancel', 'रद्द'),
    });
    if (!ok) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('set_member_role', {
        p_team_id: id,
        p_user_id: member.user_id,
        p_role: next,
      });
      if (error) showToast.error(friendlyError(error), tx('Could not update role', 'भूमिका अद्यावधिक गर्न सकिएन'));
      else {
        invalidateRpc('get_team_squad');
        invalidateRpc('get_team_profile');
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
    } finally {
      setBusy(false);
    }
  }, [id, tx, toast, busy]);

  const leaveTeam = async () => {
    if (busy) return;
    const ok = await showConfirm({
      title: tx('Leave team?', 'टोली छोड्ने?'),
      message: canManageTeam(team?.my_role)
        ? tx(
            'The app will not let an admin leave until another member is made admin, so it will ask you to transfer first.',
            'अर्को सदस्य व्यवस्थापक नबनेसम्म एपले व्यवस्थापकलाई छोड्न दिँदैन, त्यसैले पहिले हस्तान्तरण गर्न भनिनेछ।',
          )
        : tx(
            `You will be removed from ${team?.name ?? 'the team'} and dropped from any upcoming lineups.`,
            `तपाईं ${team?.name ?? 'टोली'} बाट हटाइनेछनुहुन्छ र आउँदै गरेका कुनै पनि लाइनअपबाट हटाइनेछ।`,
          ),
      confirmText: tx('Leave team', 'टोली छोड्नुहोस्'),
      cancelText: tx('Stay', 'रहनुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('leave_team', { p_team_id: id });
      if (error) showToast.error(friendlyError(error), tx('Could not leave team', 'टोली छोड्न सकिएन'));
      else navigation.goBack();
    } finally {
      setBusy(false);
    }
  };

  const deleteTeam = async () => {
    if (busy) return;
    const ok = await showConfirm({
      title: tx('Delete team?', 'टोली मेटाउने?'),
      message: tx('This action is permanent. Teams with active matches cannot be deleted.', 'यो कार्य स्थायी हो। सक्रिय खेल भएका टोलीहरू मेटाउन मिल्दैन।'),
      confirmText: tx('Delete team', 'टोली मेटाउनुहोस्'),
      cancelText: tx('Keep team', 'टोली राख्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('delete_team', { p_team_id: id });
      if (error) showToast.error(friendlyError(error), tx('Could not delete team', 'टोली मेटाउन सकिएन'));
      else { invalidateTeams(); invalidatePlayers(); navigation.goBack(); }
    } finally {
      setBusy(false);
    }
  };

  const renderMember = useCallback(
    (member: Member) => {
      const roleActionLabel = member.role === 'admin'
        ? tx('Make player', 'खेलाडी बनाउनुहोस्')
        : member.role === 'coach'
          ? tx('Make VC', 'उप-कप्तान बनाउनुहोस्')
          : member.role === 'vice_captain'
            ? tx('Make admin', 'व्यवस्थापक बनाउनुहोस्')
            : tx('Make coach', 'प्रशिक्षक बनाउनुहोस्');
      return (
        <View key={member.user_id} style={styles.memberCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx(`View ${member.display_name}`, `${member.display_name} हेर्नुहोस्`)}
            style={({ pressed }) => [styles.memberRow, pressed && { opacity: 0.9 }]}
            onPress={() => navigation.navigate('SinglePlayerProfile', { id: member.user_id })}
          >
            <Avatar name={member.display_name} size="md" />
            <View style={styles.memberCopy}>
              <Text style={styles.memberName} numberOfLines={2}>{member.display_name}</Text>
              <View style={styles.memberMeta}>
                <StatusPill label={teamRoleLabel(member.role)} tone={roleTone(member.role)} />
                {member.position ? (
                  <Text style={styles.memberRole} numberOfLines={2}>{member.position}</Text>
                ) : null}
              </View>
            </View>
          </Pressable>
          {canRunMembers ? (
            <View style={styles.memberActions}>
              {team?.my_role === 'captain' && member.role !== 'captain' && member.user_id !== myId ? (
                <Button
                  variant="soft"
                  size="sm"
                  label={tx('Make captain', 'कप्तान बनाउनुहोस्')}
                  accessibilityLabel={tx(`Transfer captaincy to ${member.display_name}`, `${member.display_name} लाई कप्तानित्व हस्तान्तरण`)}
                  disabled={busy}
                  loading={busy}
                  onPress={() => void makeCaptain(member)}
                />
              ) : null}
              <Button
                variant="soft"
                size="sm"
                label={member.position ? tx('Edit position', 'स्थान सम्पादन') : tx('Set position', 'स्थान राख्नुहोस्')}
                accessibilityLabel={tx(`Set position of ${member.display_name}`, `${member.display_name} को स्थान राख्नुहोस्`)}
                disabled={busy}
                onPress={() => {
                  setPositionFor(member);
                  setPositionDraft(member.position ?? '');
                }}
              />
              {member.role !== 'captain' && member.user_id !== myId ? (
                <>
                  <Button
                    variant="soft"
                    size="sm"
                    label={roleActionLabel}
                    accessibilityLabel={tx(`Change role of ${member.display_name}`, `${member.display_name} को भूमिका परिवर्तन`)}
                    disabled={busy}
                    loading={busy}
                    onPress={() => void changeMemberRole(member)}
                  />
                  <Button
                    variant="danger"
                    size="sm"
                    label={tx('Remove', 'हटाउनुहोस्')}
                    accessibilityLabel={tx(`Remove ${member.display_name}`, `${member.display_name} हटाउनुहोस्`)}
                    disabled={busy}
                    loading={busy}
                    onPress={() => void removeMember(member)}
                  />
                </>
              ) : null}
            </View>
          ) : null}
        </View>
      );
    },
    [styles, navigation, canRunMembers, team?.my_role, myId, tx, makeCaptain, changeMemberRole, removeMember, busy],
  );

  const memberNodes = useMemo(
    () => members.map(renderMember),
    [members, renderMember],
  );

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Manage team', 'टोली विवरण व्यवस्थापन')}
          left={
            <IconButton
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
      ) : !team && loadError ? (
        <View style={[styles.content, formColumn, { flex: 1, justifyContent: 'center' }]}>
          <ErrorState
            title={tx('Could not load team', 'टोली लोड गर्न सकिएन')}
            message={loadError}
            retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
            onRetry={onRefresh}
          />
        </View>
      ) : !team ? (
        <Text style={styles.empty}>{tx('Open this screen from one of your teams.', 'यो स्क्रिन आफ्ना कुनै एक टोलीबाट खोल्नुहोस्।')}</Text>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          {!isOnline ? (
            <View style={styles.offline} accessibilityRole="alert">
              <Ionicons name="cloud-offline-outline" size={control.iconMd} color={colors.warningAccent} />
              <Text style={styles.offlineText}>
                {tx('Offline — showing cached team data.', 'अफलाइन — भण्डारित टोली डाटा देखाइँदैछ।')}
              </Text>
            </View>
          ) : null}

          <SectionTitle title={tx('Team details', 'टोली विवरण')} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx('Choose team cover image', 'टोली कभर तस्बिर रोज्नुहोस्')}
            accessibilityState={{ disabled: !canEdit || uploadingCover }}
            style={({ pressed }) => [styles.coverPicker, pressed && { opacity: 0.9 }]}
            disabled={!canEdit || uploadingCover}
            onPress={() => void chooseCover()}
          >
            {coverUrl ? (
              <CachedImage source={coverUrl} style={styles.coverImage} />
            ) : (
              <View style={styles.coverFallback}>
                <Ionicons name="image-outline" size={control.iconLg} color={colors.accent} />
              </View>
            )}
            <View style={styles.coverRow}>
              <View style={styles.logoCopy}>
                <Text style={styles.memberName} numberOfLines={2}>
                  {uploadingCover
                    ? tx('Uploading cover...', 'कभर अपलोड हुँदै...')
                    : canEdit
                      ? coverPath
                        ? tx('Change team cover', 'टोली कभर परिवर्तन')
                        : tx('Add team cover image', 'टोली कभर तस्बिर थप्नुहोस्')
                      : tx('Team cover', 'टोली कभर')}
                </Text>
                <Text style={styles.memberRole} numberOfLines={2}>
                  {canEdit
                    ? tx('Shown at the top of the team profile', 'टोली प्रोफाइलको माथि देखिने')
                    : tx('Only the team captain or an app admin can change the cover', 'केवल टोली कप्तान वा एप व्यवस्थापकले मात्र कभर परिवर्तन गर्न सक्छन्')}
                </Text>
              </View>
              {canEdit ? (
                <Ionicons name="image-outline" size={control.iconMd} color={colors.accent} />
              ) : null}
            </View>
          </Pressable>
          {canEdit && (coverPath || coverUrl) ? (
            <View style={{ alignItems: 'flex-end', marginTop: -spacing.sm, marginBottom: spacing.base }}>
              <Button
                variant="ghost"
                size="sm"
                label={tx('Remove cover image', 'कभर तस्बिर हटाउनुहोस्')}
                accessibilityLabel={tx('Remove team cover image', 'टोली कभर तस्बिर हटाउनुहोस्')}
                disabled={saving || uploadingCover}
                onPress={removeCover}
              />
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx('Choose team logo', 'टोली लगो रोज्नुहोस्')}
            accessibilityState={{ disabled: !canEdit || uploadingLogo }}
            style={({ pressed }) => [styles.logoPicker, pressed && { opacity: 0.9 }]}
            disabled={!canEdit || uploadingLogo}
            onPress={() => void chooseLogo()}
          >
            {logoUrl ? (
              <CachedImage source={logoUrl} style={styles.logo} />
            ) : (
              <View style={styles.logoPlaceholder}>
                <Ionicons name="shield-outline" size={control.iconLg} color={colors.accent} />
              </View>
            )}
            <View style={styles.logoCopy}>
              <Text style={styles.memberName} numberOfLines={2}>
                {uploadingLogo
                  ? tx('Uploading logo...', 'लगो अपलोड हुँदै...')
                  : logoLocked
                    ? tx('Logo locked', 'लगो बन्द छ')
                    : canEdit
                      ? tx('Change team logo', 'टोली लगो परिवर्तन')
                      : tx('Team logo', 'टोली लगो')}
              </Text>
              <Text style={styles.memberRole} numberOfLines={2}>
                {logoLocked && logoUnlockDate
                  ? tx(`Can be changed after ${logoUnlockDate.toLocaleDateString()}.`, `${logoUnlockDate.toLocaleDateString()} पछि परिवर्तन गर्न मिल्नेछ।`)
                  : canEdit
                    ? tx('Private image, visible to team viewers', 'निजी तस्बिर, टोली दर्शकहरूले हेर्न सक्ने')
                    : tx('Only the team captain or an app admin can change the logo', 'केवल टोली कप्तान वा एप व्यवस्थापकले मात्र लगो परिवर्तन गर्न सक्छन्')}
              </Text>
            </View>
            {canEdit && !logoLocked ? (
              <Ionicons name="camera-outline" size={control.iconMd} color={colors.accent} />
            ) : canEdit ? (
              <Ionicons name="lock-closed-outline" size={control.iconMd} color={colors.textMuted} />
            ) : null}
          </Pressable>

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
              <IconButton
                icon="remove"
                variant="soft"
                size="sm"
                accessibilityLabel={tx('Decrease squad capacity', 'स्क्वाड क्षमता घटाउनुहोस्')}
                disabled={!canEdit || teamSize <= minTeamSize}
                onPress={() => setTeamSize(Math.max(minTeamSize, teamSize - 1))}
              />
              <Text style={styles.counterVal}>{teamSize}</Text>
              <IconButton
                icon="add"
                variant="soft"
                size="sm"
                accessibilityLabel={tx('Increase squad capacity', 'स्क्वाड क्षमता बढाउनुहोस्')}
                disabled={!canEdit || teamSize >= maxTeamSize}
                onPress={() => setTeamSize(Math.min(maxTeamSize, teamSize + 1))}
              />
            </View>
          </View>

          <Input label={tx('Home area', 'घर क्षेत्र')} value={area} onChangeText={setArea} maxLength={60} editable={canEdit} />

          <TeamGroundSelector value={groundSelection} onChange={setGroundSelection} disabled={!canEdit || saving} />

          {groundSelection.groundName.trim() || isValidCoordinates(groundSelection.lat, groundSelection.lng) ? (
            <View style={{ marginBottom: spacing.md }}>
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

          <TextArea
            label={tx('About', 'परिचय')}
            value={aboutText}
            onChangeText={(text) => {
              setAboutText(text);
              if (aboutError) setAboutError(null);
            }}
            error={aboutError}
            maxLength={240}
            editable={canEdit}
          />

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
                keyboardType="url"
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
          {members.length === 0 ? (
            <EmptyState
              emoji="👥"
              title={tx('No members yet', 'अहिलेसम्म सदस्य छैनन्')}
              subtitle={tx('Invite players to start building your squad.', 'आफ्नो स्क्वाड बनाउन खेलाडीलाई निमन्त्रणा गर्नुहोस्।')}
            />
          ) : (
            memberNodes
          )}

          <SectionTitle title={tx('Danger zone', 'जोखिम क्षेत्र')} titleColor={colors.danger} />
          <Card>
            {team.my_role ? (
              <Button block variant="danger" label={tx('Leave team', 'टोली छोड्नुहोस्')} disabled={busy} loading={busy} onPress={leaveTeam} />
            ) : null}
            {canManageTeam(team.my_role) ? (
              <Button
                block
                variant="danger"
                label={tx('Delete team', 'टोली मेटाउनुहोस्')}
                style={team.my_role ? styles.dangerGap : undefined}
                disabled={busy}
                loading={busy}
                onPress={deleteTeam}
              />
            ) : null}
          </Card>
        </ScrollView>
      )}
      <Modal
        visible={positionFor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setPositionFor(null);
          setPositionDraft('');
        }}
      >
        <Pressable
          accessibilityLabel={tx('Close position editor', 'स्थान सम्पादक बन्द')}
          style={styles.modalBackdrop}
          onPress={() => {
            setPositionFor(null);
            setPositionDraft('');
          }}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.memberName} numberOfLines={2}>
              {tx(`Playing position — ${positionFor?.display_name ?? ''}`, `खेल्ने स्थान — ${positionFor?.display_name ?? ''}`)}
            </Text>
            <View style={styles.modalGap} />
            <Input
              label={tx('Position (e.g. Goalkeeper, Striker)', 'स्थान (जस्तै गोलरक्षक, स्ट्राइकर)')}
              value={positionDraft}
              onChangeText={setPositionDraft}
              maxLength={30}
              autoCapitalize="words"
            />
            <View style={styles.modalGap} />
            <Button block label={tx('Save position', 'स्थान सुरक्षित')} loading={busy} onPress={() => void savePosition()} />
            <View style={styles.dangerGap} />
            <Button
              block
              variant="outline"
              label={tx('Clear position', 'स्थान हटाउनुहोस्')}
              disabled={busy}
              onPress={() => {
                setPositionDraft('');
                void savePosition(null);
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
