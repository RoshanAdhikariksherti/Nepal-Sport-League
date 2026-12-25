import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Button,
  CachedImage,
  Card,
  IconButton,
  Input,
  Screen,
  ScreenHeader,
  TextArea,
  useToast,
  showToast,
  showConfirm,
} from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { getImageUrl, uploadImage, type ImageType } from '@/lib/storage';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { fontSize, radii, spacing } from '@/theme/colors';
import { FormSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';
import {
  getSchemaCapability,
  isMissingColumnError,
  isMissingRpcSignatureError,
  setSchemaCapability,
} from '@/lib/schema-compat';

type FieldErrors = {
  name?: string;
  bio?: string;
  area?: string;
};

export default function EditUserProfileScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const toast = useToast();
  const navigation = useAppNavigation();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [area, setArea] = useState('');
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUpdatedAt, setAvatarUpdatedAt] = useState<string | null>(null);
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverUpdatedAt, setCoverUpdatedAt] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Player status tracking
  const [isPlayer, setIsPlayer] = useState(false);
  const [playerSportsCount, setPlayerSportsCount] = useState(0);

  // Snapshot for unsaved-changes guard
  const [initialState, setInitialState] = useState<{
    name: string;
    bio: string;
    area: string;
    avatarPath: string | null;
    coverPath: string | null;
  }>({ name: '', bio: '', area: '', avatarPath: null, coverPath: null });

  const unlockDate = avatarUpdatedAt
    ? new Date(new Date(avatarUpdatedAt).getTime() + 90 * 24 * 60 * 60 * 1000)
    : null;
  const avatarLocked = unlockDate !== null && unlockDate.getTime() > nowMs;
  const coverUnlockDate = coverUpdatedAt
    ? new Date(new Date(coverUpdatedAt).getTime() + 90 * 24 * 60 * 60 * 1000)
    : null;
  const coverLocked = coverUnlockDate !== null && coverUnlockDate.getTime() > nowMs;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        content: { paddingTop: spacing.xs },
        avatarSection: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.base,
          marginBottom: spacing.lg,
        },
        avatar: {
          width: 64,
          height: 64,
          borderRadius: radii.pill,
          backgroundColor: colors.surface,
          justifyContent: 'center',
          alignItems: 'center',
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.border,
        },
        avatarImage: { width: 64, height: 64, borderRadius: radii.pill },
        avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 20 },
        coverWrap: { marginBottom: spacing.lg },
        coverBox: {
          height: 140,
          borderRadius: radii.lg,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          justifyContent: 'center',
          alignItems: 'center',
          overflow: 'hidden',
        },
        coverImage: { width: '100%', height: 140 },
        coverActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
        photoActions: { flex: 1 },
        photoActionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
        photoInfo: {
          color: colors.textMuted,
          fontSize: fontSize.caption,
          marginTop: 6,
          lineHeight: 16,
        },
        roleTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: 'bold' },
        roleDesc: { color: colors.textMuted, fontSize: 12, marginTop: 2, lineHeight: 17 },
        roleLink: { color: colors.accent, fontSize: 12, fontWeight: 'bold', marginTop: spacing.xs },
        label: {
          color: colors.textSecondary,
          fontSize: fontSize.note,
          fontWeight: '600',
          marginTop: 14,
          marginBottom: spacing.sm,
        },
        labelRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 14,
          marginBottom: spacing.sm,
        },
        charCounter: { color: colors.textMuted, fontSize: fontSize.caption },
        perksTitle: {
          color: colors.text,
          fontSize: fontSize.note,
          fontWeight: 'bold',
          marginBottom: spacing.sm,
        },
        perkItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: 3 },
        perkText: { color: colors.textSecondary, fontSize: 12 },
        cardGap: { marginBottom: spacing.lg },
        empty: {
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.base,
          padding: spacing.xl,
        },
        emptyText: { color: colors.textSecondary, fontSize: fontSize.body, textAlign: 'center' },
      }),
    [colors]
  );

  const loadProfile = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      if (!isSupabaseConfigured) {
        setLoadError('Profile service is not configured.');
        return;
      }

      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = auth.user;
      if (!user) {
        setUserId('');
        return;
      }

      type EditProfileRow = {
        display_name?: string | null;
        avatar_path?: string | null;
        bio?: string | null;
        avatar_updated_at?: string | null;
        cover_path?: string | null;
        cover_updated_at?: string | null;
      };

      const fetchProfileForEdit = async (): Promise<{ data: EditProfileRow | null; error: unknown }> => {
        if (getSchemaCapability('profileCoverColumns') !== 'unsupported') {
          const fullRes = await supabase
            .from('profiles')
            .select('display_name, avatar_path, bio, avatar_updated_at, cover_path, cover_updated_at')
            .eq('id', user.id)
            .maybeSingle();
          if (!fullRes.error) {
            setSchemaCapability('profileCoverColumns', 'supported');
            return { data: (fullRes.data as EditProfileRow | null) ?? null, error: null };
          }
          if (!isMissingColumnError(fullRes.error, ['cover_path', 'cover_updated_at'])) {
            return { data: null, error: fullRes.error };
          }
          setSchemaCapability('profileCoverColumns', 'unsupported');
        }

        const compatRes = await supabase
          .from('profiles')
          .select('display_name, avatar_path, bio, avatar_updated_at')
          .eq('id', user.id)
          .maybeSingle();
        if (compatRes.error) return { data: null, error: compatRes.error };
        const row = compatRes.data as EditProfileRow | null;
        return {
          data: row ? { ...row, cover_path: null, cover_updated_at: null } : null,
          error: null,
        };
      };

      const [profileRes, areaRes, sportsRes] = await Promise.all([
        fetchProfileForEdit(),
        supabase.from('profile_areas').select('area_label').eq('user_id', user.id).maybeSingle(),
        supabase.from('player_sports').select('sport_id').eq('user_id', user.id),
      ]);

      if (profileRes.error) throw profileRes.error;
      if (areaRes.error) throw areaRes.error;
      if (sportsRes.error) throw sportsRes.error;

      setUserId(user.id);
      const currentName =
        profileRes.data?.display_name ?? String(user.user_metadata?.full_name ?? '');
      const currentBio = profileRes.data?.bio ?? '';
      const currentArea = areaRes.data?.area_label ?? '';
      const currentPath = profileRes.data?.avatar_path ?? null;

      setName(currentName);
      setBio(currentBio);
      setArea(currentArea);
      setAvatarPath(currentPath);
      setAvatarUpdatedAt(profileRes.data?.avatar_updated_at ?? null);
      const currentCoverPath = profileRes.data?.cover_path ?? null;
      setCoverPath(currentCoverPath);
      setCoverUpdatedAt(profileRes.data?.cover_updated_at ?? null);
      setNowMs(Date.now());
      setErrors({});

      const sportsCount = sportsRes.data?.length ?? 0;
      setIsPlayer(sportsCount > 0);
      setPlayerSportsCount(sportsCount);

      setInitialState({
        name: currentName,
        bio: currentBio,
        area: currentArea,
        avatarPath: currentPath,
        coverPath: currentCoverPath,
      });

      if (currentPath) {
        const url = await getImageUrl('avatars', currentPath).catch(() => null);
        setAvatarUrl(url);
      } else {
        setAvatarUrl(null);
      }
      if (currentCoverPath) {
        const cover = await getImageUrl('profile-covers', currentCoverPath).catch(() => null);
        setCoverUrl(cover);
      } else {
        setCoverUrl(null);
      }
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const hasLoadedRef = React.useRef(false);
  const isDirtyRef = React.useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (hasLoadedRef.current && isDirtyRef.current) return;
      void loadProfile(hasLoadedRef.current);
      hasLoadedRef.current = true;
    }, [loadProfile])
  );

  const isDirty = useMemo(() => {
    return (
      name !== initialState.name ||
      bio !== initialState.bio ||
      area !== initialState.area ||
      avatarPath !== initialState.avatarPath ||
      coverPath !== initialState.coverPath
    );
  }, [name, bio, area, avatarPath, coverPath, initialState]);

  useEffect(() => { isDirtyRef.current = isDirty; }, [isDirty]);

  const handleBack = async () => {
    if (isDirty) {
      const ok = await showConfirm({
        title: tx('Discard changes?', 'परिवर्तनहरू खारेज गर्ने?'),
        message: tx(
          'You have unsaved changes to your profile. Are you sure you want to discard them?',
          'तपाईंको प्रोफाइलमा सुरक्षित नगरिएका परिवर्तनहरू छन्। तिनलाई खारेज गर्न निश्चित हुनुहुन्छ?'
        ),
        confirmText: tx('Discard', 'खारेज गर्नुहोस्'),
        cancelText: tx('Keep editing', 'सम्पादन जारी राख्नुहोस्'),
        destructive: true,
      });
      if (!ok) return;
      navigation.goBack();
    } else {
      navigation.goBack();
    }
  };

  const choosePhoto = async () => {
    if (avatarLocked) {
      showToast.info(
        unlockDate
          ? tx(
              `You can change your photo again after ${unlockDate.toLocaleDateString()}.`,
              `तपाईंले ${unlockDate.toLocaleDateString()} पछि फेरि फोटो परिवर्तन गर्न सक्नुहुन्छ।`
            )
          : tx(
              'You can change your photo again 90 days after the last change.',
              'पछिल्लो परिवर्तनको ९० दिनपछि तपाईंले फेरि फोटो परिवर्तन गर्न सक्नुहुन्छ।'
            ),
        tx('Photo change locked', 'फोटो परिवर्तन लक गरिएको')
      );
      return;
    }

    const ok = await showConfirm({
      title: tx('Change profile photo?', 'प्रोफाइल फोटो परिवर्तन गर्ने?'),
      message: tx(
        'Once you change your photo, it will be locked and you cannot change it again for 90 days.',
        'फोटो परिवर्तन गरेपछि त्यो लक हुनेछ र ९० दिनसम्म फेरि परिवर्तन गर्न सकिँदैन।'
      ),
      confirmText: tx('Choose photo', 'फोटो छान्नुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
    });
    if (!ok) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showToast.info(
        tx('Allow photo access to choose a profile picture.', 'प्रोफाइल तस्बिर छान्न फोटो अनुमति दिनुहोस्।'),
        tx('Photo access needed', 'फोटो पहुँच चाहिन्छ')
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (result.canceled || !result.assets[0] || !userId) return;

    const asset = result.assets[0];
    const contentType = (asset.mimeType ?? 'image/jpeg') as ImageType;
    setUploadingPhoto(true);

    try {
      const path = await uploadImage('avatars', userId, asset.uri, contentType);
      const url = await getImageUrl('avatars', path);

      setAvatarPath(path);
      setAvatarUrl(url);
    } catch (error) {
      toast.error(friendlyError(error), tx('Could not upload photo', 'फोटो अपलोड गर्न सकिएन'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const removePhoto = () => {
    setAvatarPath(null);
    setAvatarUrl(null);
  };

  const chooseCoverPhoto = async () => {
    if (coverLocked) {
      showToast.info(
        coverUnlockDate
          ? tx(
              `You can change your cover again after ${coverUnlockDate.toLocaleDateString()}.`,
              `तपाईंले ${coverUnlockDate.toLocaleDateString()} पछि फेरि कभर परिवर्तन गर्न सक्नुहुन्छ।`
            )
          : tx(
              'You can change your cover again 90 days after the last change.',
              'पछिल्लो परिवर्तनको ९० दिनपछि तपाईंले फेरि कभर परिवर्तन गर्न सक्नुहुन्छ।'
            ),
        tx('Cover change locked', 'कभर परिवर्तन लक गरिएको')
      );
      return;
    }

    const ok = await showConfirm({
      title: tx('Change cover photo?', 'कभर फोटो परिवर्तन गर्ने?'),
      message: tx(
        'Once you change your cover photo, it will be locked and you cannot change it again for 90 days.',
        'कभर फोटो परिवर्तन गरेपछि त्यो लक हुनेछ र ९० दिनसम्म फेरि परिवर्तन गर्न सकिँदैन।'
      ),
      confirmText: tx('Choose photo', 'फोटो छान्नुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
    });
    if (!ok) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showToast.info(
        tx('Allow photo access to choose a cover picture.', 'कभर तस्बिर छान्न फोटो अनुमति दिनुहोस्।'),
        tx('Photo access needed', 'फोटो पहुँच चाहिन्छ')
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
    });

    if (result.canceled || !result.assets[0] || !userId) return;

    const asset = result.assets[0];
    const contentType = (asset.mimeType ?? 'image/jpeg') as ImageType;
    setUploadingCover(true);

    try {
      const path = await uploadImage('profile-covers', userId, asset.uri, contentType);
      const url = await getImageUrl('profile-covers', path);

      setCoverPath(path);
      setCoverUrl(url);
    } catch (error) {
      toast.error(friendlyError(error), tx('Could not upload cover photo', 'कभर फोटो अपलोड गर्न सकिएन'));
    } finally {
      setUploadingCover(false);
    }
  };

  const removeCoverPhoto = () => {
    setCoverPath(null);
    setCoverUrl(null);
  };

  const save = async () => {
    const cleanName = name.trim();
    const cleanBio = bio.trim();
    const cleanArea = area.trim();

    if (!userId) {
      toast.warn(
        tx('Please log in to edit your profile.', 'प्रोफाइल सम्पादन गर्न कृपया लग इन गर्नुहोस्।'),
        tx('Sign in required', 'लग इन आवश्यक')
      );
      return;
    }

    const nextErrors: FieldErrors = {};
    if (cleanName.length < 2 || cleanName.length > 40) {
      nextErrors.name = tx(
        'Please enter a name between 2 and 40 characters.',
        'कृपया २ देखि ४० अक्षरको नाम लेख्नुहोस्।'
      );
    }
    if (cleanBio.length > 280) {
      nextErrors.bio = tx(
        'Bio must be 280 characters or fewer.',
        'परिचय २८० अक्षर वा सोभन्दा कम हुनुपर्छ।'
      );
    }
    if (cleanArea && (cleanArea.length < 2 || cleanArea.length > 60)) {
      nextErrors.area = tx(
        'Please enter a location between 2 and 60 characters, or leave it blank.',
        'कृपया २ देखि ६० अक्षरको स्थान लेख्नुहोस्, वा खाली छोड्नुहोस्।'
      );
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (saving) return;
    setSaving(true);
    try {
      // Use the canonical save_profile RPC. Omit p_sports to preserve existing player sports atomically.
      const clearAvatar = !avatarPath && Boolean(initialState.avatarPath);
      const clearCover = !coverPath && Boolean(initialState.coverPath);
      const coverChanged = coverPath !== initialState.coverPath;
      let coverSaved = true;

      let { error: saveError } = await supabase.rpc('save_profile', {
        p_display_name: cleanName,
        p_avatar_path: avatarPath,
        p_bio: cleanBio || '',
        p_area: cleanArea || null,
        p_clear_avatar: clearAvatar,
        p_cover_path: coverPath,
        p_clear_cover: clearCover,
      });

      if (saveError && isMissingRpcSignatureError(saveError)) {
        coverSaved = false;
        setSchemaCapability('profileCoverColumns', 'unsupported');
        const legacyRes = await supabase.rpc('save_profile', {
          p_display_name: cleanName,
          p_avatar_path: avatarPath,
          p_bio: cleanBio || '',
          p_area: cleanArea || null,
          p_clear_avatar: clearAvatar,
        });
        saveError = legacyRes.error;

        if (saveError && isMissingRpcSignatureError(saveError)) {
          const baseRes = await supabase.rpc('save_profile', {
            p_display_name: cleanName,
            p_avatar_path: avatarPath,
            p_area: cleanArea || null,
            p_clear_avatar: clearAvatar,
          });
          saveError = baseRes.error;
        }
      }

      if (saveError) throw saveError;

      // If area was explicitly cleared, remove the profile_areas row
      if (!cleanArea && initialState.area) {
        await supabase.from('profile_areas').delete().eq('user_id', userId);
      }

      setInitialState({
        name: cleanName,
        bio: cleanBio,
        area: cleanArea,
        avatarPath,
        coverPath: coverSaved ? coverPath : initialState.coverPath,
      });

      if (!coverSaved && coverChanged) {
        toast.warn(
          tx(
            'Profile details were saved, but cover photos require applying the latest database update.',
            'प्रोफाइल विवरण सुरक्षित भयो, तर कभर फोटोको लागि पछिल्लो डाटाबेस अपडेट आवश्यक छ।'
          ),
          tx('Profile updated', 'प्रोफाइल अद्यावधिक भयो')
        );
      } else {
        toast.success(
          tx(
            'Your user profile details have been saved successfully.',
            'तपाईंको प्रोफाइल विवरण सफलतापूर्वक सुरक्षित गरिएको छ।'
          ),
          tx('Profile updated', 'प्रोफाइल अद्यावधिक भयो')
        );
      }
      navigation.goBack();
    } catch (error) {
      toast.error(friendlyError(error), tx('Could not save profile', 'प्रोफाइल सुरक्षित गर्न सकिएन'));
    } finally {
      setSaving(false);
    }
  };

  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || 'NS';

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={tx('Edit Profile', 'प्रोफाइल सम्पादन')}
          left={
            <IconButton
              icon="chevron-back"
              variant="ghost"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={() => void handleBack()}
            />
          }
          right={
            <Button
              size="sm"
              label={saving ? tx('Saving...', 'सुरक्षित गर्दै...') : tx('Save', 'सुरक्षित गर्नुहोस्')}
              loading={saving}
              disabled={loading}
              onPress={() => void save()}
            />
          }
        />
      }
    >
      {loading ? (
        <FormSkeleton rows={5} />
      ) : loadError ? (
        <View style={styles.empty}>
          <Ionicons name="alert-circle-outline" size={44} color={colors.danger} />
          <Text style={styles.emptyText}>
            {tx('Could not load profile:', 'प्रोफाइल लोड गर्न सकिएन:')} {loadError}
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Button
              variant="outline"
              size="sm"
              label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
              onPress={() => void loadProfile(false)}
            />
            <Button
              variant="ghost"
              size="sm"
              label={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={() => navigation.goBack()}
            />
          </View>
        </View>
      ) : !userId ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {tx('Log in to edit your profile.', 'प्रोफाइल सम्पादन गर्न लग इन गर्नुहोस्।')}
          </Text>
          <Button label={tx('Log in', 'लग इन')} onPress={() => navigation.navigate('Login')} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadProfile(true)}
              tintColor={colors.accent}
            />
          }
        >
          {/* Account Role / Player Status Banner */}
          <Card style={styles.cardGap}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <Ionicons
                name={isPlayer ? 'shirt-outline' : 'person-circle-outline'}
                size={26}
                color={colors.accent}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.roleTitle}>
                  {isPlayer
                    ? `${tx('Registered Player', 'दर्ता भएका खेलाडी')} (${playerSportsCount} ${tx('sport', 'खेल')}${playerSportsCount > 1 ? 's' : ''})`
                    : tx('Community Member & Reviewer', 'समुदाय सदस्य र समीक्षक')}
                </Text>
                <Text style={styles.roleDesc}>
                  {isPlayer
                    ? tx(
                        'You have a player profile active for match lineups and leagues. You can also rate players, teams, and venues.',
                        'म्याच लाइनअप र लिगहरूका लागि तपाईंको खेलाडी प्रोफाइल सक्रिय छ। तपाईंले खेलाडी, टिम र venue हरूलाई पनि मूल्याङ्कन गर्न सक्नुहुन्छ।'
                      )
                    : tx(
                        'Your account is configured for community interaction. You can rate players, teams, grounds, and follow matches.',
                        'तपाईंको खाता समुदाय अन्तरक्रियाका लागि कन्फिगर गरिएको छ। तपाईंले खेलाडी, टिम, मैदानहरूलाई मूल्याङ्कन गर्न र म्याचहरू अनुसरण गर्न सक्नुहुन्छ।'
                      )}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    isPlayer
                      ? tx('Manage Player Profile', 'खेलाडी प्रोफाइल व्यवस्थापन गर्नुहोस्')
                      : tx('Create Player Profile', 'खेलाडी प्रोफाइल सिर्जना गर्नुहोस्')
                  }
                  onPress={() =>
                    navigation.navigate('PlayerProfile', isPlayer ? undefined : { mode: 'create' })
                  }
                >
                  <Text style={styles.roleLink}>
                    {isPlayer
                      ? tx('Manage Player Profile →', 'खेलाडी प्रोफाइल व्यवस्थापन गर्नुहोस् →')
                      : tx('Create Player Profile →', 'खेलाडी प्रोफाइल सिर्जना गर्नुहोस् →')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </Card>

          {/* Cover Photo Section */}
          <View style={styles.coverWrap}>
            <Text style={styles.label}>{tx('Cover photo', 'कभर फोटो')}</Text>
            <View style={styles.coverBox}>
              {coverUrl ? (
                <CachedImage
                  source={coverUrl}
                  style={styles.coverImage}
                  accessibilityLabel={tx('User cover photo', 'प्रयोगकर्ता कभर फोटो')}
                />
              ) : (
                <Ionicons name="image-outline" size={30} color={colors.textMuted} />
              )}
            </View>
            <View style={styles.coverActions}>
              <Button
                size="sm"
                variant="soft"
                label={
                  uploadingCover
                    ? tx('Uploading…', 'अपलोड हुँदै…')
                    : coverLocked
                      ? tx('Cover locked', 'कभर लक गरिएको')
                      : coverPath
                        ? tx('Change cover', 'कभर परिवर्तन गर्नुहोस्')
                        : tx('Add cover', 'कभर थप्नुहोस्')
                }
                disabled={uploadingCover || coverLocked}
                onPress={() => void chooseCoverPhoto()}
              />
              {coverPath && !coverLocked ? (
                <IconButton
                  icon="close-circle-outline"
                  variant="ghost"
                  size="sm"
                  accessibilityLabel={tx('Remove cover photo', 'कभर फोटो हटाउनुहोस्')}
                  onPress={removeCoverPhoto}
                />
              ) : null}
            </View>
            <Text style={styles.photoInfo}>
              {coverLocked && coverUnlockDate
                ? `${tx('Cover locked until', 'कभर लक गरिएको मिति')} ${coverUnlockDate.toLocaleDateString()}.`
                : tx(
                    'A wide banner shown at the top of your profile. Locked for 90 days after each change.',
                    'तपाईंको प्रोफाइलको शीर्षमा देखिने फराकिलो ब्यानर। हरेक परिवर्तनपछि ९० दिन लक हुन्छ।'
                  )}
            </Text>
          </View>

          {/* Avatar Section */}
          <View style={styles.avatarSection}>
            <View style={styles.avatar}>
              {avatarUrl ? (
                <CachedImage
                  source={avatarUrl}
                  style={styles.avatarImage}
                  accessibilityLabel={tx('User profile photo', 'प्रयोगकर्ता प्रोफाइल फोटो')}
                />
              ) : (
                <Text style={styles.avatarText}>{initials}</Text>
              )}
            </View>
            <View style={styles.photoActions}>
              <View style={styles.photoActionRow}>
                <Button
                  size="sm"
                  variant="soft"
                  label={
                    uploadingPhoto
                      ? tx('Uploading…', 'अपलोड हुँदै…')
                      : avatarLocked
                        ? tx('Photo locked', 'फोटो लक गरिएको')
                        : avatarPath
                          ? tx('Change photo', 'फोटो परिवर्तन गर्नुहोस्')
                          : tx('Add photo', 'फोटो थप्नुहोस्')
                  }
                  disabled={uploadingPhoto || avatarLocked}
                  onPress={() => void choosePhoto()}
                />
                {avatarPath && !avatarLocked ? (
                  <IconButton
                    icon="close-circle-outline"
                    variant="ghost"
                    size="sm"
                    accessibilityLabel={tx('Remove photo', 'फोटो हटाउनुहोस्')}
                    onPress={removePhoto}
                  />
                ) : null}
              </View>
              <Text style={styles.photoInfo}>
                {avatarLocked && unlockDate
                  ? `${tx('Photo locked until', 'फोटो लक गरिएको मिति')} ${unlockDate.toLocaleDateString()}.`
                  : tx(
                      'Visible on your community reviews, ratings, and profile.',
                      'तपाईंको समुदाय समीक्षा, मूल्याङ्कन र प्रोफाइलमा देखिने।'
                    )}
              </Text>
            </View>
          </View>

          {/* Name */}
          <Text style={styles.label}>{tx('Full name', 'पूरा नाम')}</Text>
          <Input
            value={name}
            onChangeText={(text) => {
              setName(text);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder={tx('Your full name', 'तपाईंको पूरा नाम')}
            maxLength={40}
            autoCapitalize="words"
            error={errors.name}
          />

          {/* Bio */}
          <View style={styles.labelRow}>
            <Text style={[styles.label, { marginTop: 0, marginBottom: 0 }]}>
              {tx('Bio / About you', 'परिचय / तपाईंको बारेमा')}
            </Text>
            <Text style={styles.charCounter}>{bio.length}/280</Text>
          </View>
          <TextArea
            value={bio}
            onChangeText={(text) => {
              setBio(text);
              if (errors.bio) setErrors((prev) => ({ ...prev, bio: undefined }));
            }}
            placeholder={tx(
              'Share about yourself, your favorite sports or teams, or how you participate in the community...',
              'आफ्नो बारेमा, मनपर्ने खेल वा टिम, वा समुदायमा कसरी सहभागी हुनुहुन्छ भन्ने साझा गर्नुहोस्...'
            )}
            maxLength={280}
            error={errors.bio}
          />

          {/* Location */}
          <View style={styles.labelRow}>
            <Text style={[styles.label, { marginTop: 0, marginBottom: 0 }]}>
              {tx('Location / City', 'स्थान / सहर')}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx('Pick Province / GPS', 'प्रदेश / GPS चयन गर्नुहोस्')}
              onPress={() => navigation.navigate('LocationSelect')}
            >
              <Text style={styles.roleLink}>
                {tx('Pick Province / GPS →', 'प्रदेश / GPS चयन गर्नुहोस् →')}
              </Text>
            </TouchableOpacity>
          </View>
          <Input
            value={area}
            onChangeText={(text) => {
              setArea(text);
              if (errors.area) setErrors((prev) => ({ ...prev, area: undefined }));
            }}
            placeholder={tx(
              'e.g. Kathmandu, Lalitpur, Pokhara (optional)',
              'जस्तै: काठमाडौं, ललितपुर, पोखरा (वैकल्पिक)'
            )}
            maxLength={60}
            error={errors.area}
          />
          <Text style={styles.photoInfo}>
            {tx(
              'Your location helps locate nearby grounds, teams, and tournament events.',
              'तपाईंको स्थानले नजिकैका मैदान, टिम र प्रतियोगिताहरू पत्ता लगाउन मद्दत गर्छ।'
            )}
          </Text>

          {/* Community reviewer capabilities info card */}
          <Card style={{ marginTop: spacing.lg }}>
            <Text style={styles.perksTitle}>{tx('Community Privileges', 'समुदाय अधिकारहरू')}</Text>
            <View style={styles.perkItem}>
              <Ionicons name="star" size={14} color={colors.warningAccent} />
              <Text style={styles.perkText}>
                {tx(
                  'Rate players on skill, teamwork & punctuality',
                  'सीप, टिमवर्क र समयबद्धताका आधारमा खेलाडीलाई मूल्याङ्कन गर्नुहोस्'
                )}
              </Text>
            </View>
            <View style={styles.perkItem}>
              <Ionicons name="shield-checkmark" size={14} color={colors.accent} />
              <Text style={styles.perkText}>
                {tx(
                  'Submit team reviews and sportsmanship feedback',
                  'टिम समीक्षा र खेलमनोवृत्ति प्रतिक्रिया पेश गर्नुहोस्'
                )}
              </Text>
            </View>
            <View style={styles.perkItem}>
              <Ionicons name="location" size={14} color={colors.accent} />
              <Text style={styles.perkText}>
                {tx(
                  'Review and rate sports venues & grounds',
                  'खेल venue र मैदानहरू समीक्षा र मूल्याङ्कन गर्नुहोस्'
                )}
              </Text>
            </View>
          </Card>

          {/* Save Button */}
          <Button
            block
            label={tx('Save Changes', 'परिवर्तनहरू सुरक्षित गर्नुहोस्')}
            loading={saving}
            disabled={saving}
            style={{ marginTop: spacing.xl }}
            onPress={() => void save()}
          />
        </ScrollView>
      )}
    </Screen>
  );
}
