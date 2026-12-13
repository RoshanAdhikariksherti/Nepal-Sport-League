import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast, CachedImage } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { getImageUrl, uploadImage, type ImageType } from '@/lib/storage';
import { friendlyError } from '@/lib/errors';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

export default function EditUserProfileScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const navigation = useAppNavigation();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [area, setArea] = useState('');
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUpdatedAt, setAvatarUpdatedAt] = useState<string | null>(null);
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
  }>({ name: '', bio: '', area: '', avatarPath: null });

  const unlockDate = avatarUpdatedAt
    ? new Date(new Date(avatarUpdatedAt).getTime() + 90 * 24 * 60 * 60 * 1000)
    : null;
  const avatarLocked = unlockDate !== null && unlockDate.getTime() > nowMs;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        flex: { flex: 1 },
        container: commonStyles.screenContainer,
        header: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingVertical: 10,
        },
        headerButton: { minWidth: 48, minHeight: 42, justifyContent: 'center' },
        headerTitle: commonStyles.headerTitle,
        saveText: { color: colors.accent, fontWeight: 'bold', fontSize: 14, textAlign: 'right' },
        content: { padding: 16, paddingBottom: 40 },
        avatarSection: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 20 },
        avatar: {
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: colors.surface,
          justifyContent: 'center',
          alignItems: 'center',
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.border,
        },
        avatarImage: { width: 64, height: 64, borderRadius: 32 },
        avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 20 },
        photoActions: { flex: 1 },
        photoActionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        photoActionText: { color: colors.accent, fontWeight: 'bold', fontSize: 13 },
        removePhotoText: { color: colors.danger, fontWeight: '600', fontSize: 12 },
        photoInfo: { color: colors.textMuted, fontSize: 11, marginTop: 6, lineHeight: 16 },
        roleCard: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surfaceMuted,
          borderRadius: 12,
          padding: 14,
          borderWidth: 1,
          borderColor: colors.border,
          marginBottom: 20,
          gap: 12,
        },
        roleTitle: { color: colors.text, fontSize: 14, fontWeight: 'bold' },
        roleDesc: { color: colors.textMuted, fontSize: 12, marginTop: 2, lineHeight: 17 },
        roleLink: { color: colors.accent, fontSize: 12, fontWeight: 'bold', marginTop: 4 },
        label: {
          color: colors.textSecondary,
          fontSize: 13,
          fontWeight: '600',
          marginTop: 14,
          marginBottom: 6,
        },
        labelRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 14,
          marginBottom: 6,
        },
        charCounter: { color: colors.textMuted, fontSize: 11 },
        input: {
          backgroundColor: colors.surface,
          color: colors.text,
          paddingHorizontal: 12,
          paddingVertical: 12,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
          fontSize: 14,
        },
        textArea: {
          backgroundColor: colors.surface,
          color: colors.text,
          paddingHorizontal: 12,
          paddingVertical: 12,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
          fontSize: 14,
          minHeight: 84,
          textAlignVertical: 'top',
        },
        communityPerksCard: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 14,
          marginTop: 20,
          borderWidth: 1,
          borderColor: colors.border,
        },
        perksTitle: { color: colors.text, fontSize: 13, fontWeight: 'bold', marginBottom: 8 },
        perkItem: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 3 },
        perkText: { color: colors.textSecondary, fontSize: 12 },
        saveBtn: {
          backgroundColor: colors.accent,
          paddingVertical: 14,
          borderRadius: 8,
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 48,
          marginTop: 24,
        },
        saveBtnText: commonStyles.primaryButtonText,
        disabled: { opacity: 0.65 },
        empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
        emptyText: { color: colors.textSecondary, fontSize: 14 },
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

      const [profileRes, areaRes, sportsRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('display_name, avatar_path, bio, avatar_updated_at')
          .eq('id', user.id)
          .maybeSingle(),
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
      setNowMs(Date.now());

      const sportsCount = sportsRes.data?.length ?? 0;
      setIsPlayer(sportsCount > 0);
      setPlayerSportsCount(sportsCount);

      setInitialState({
        name: currentName,
        bio: currentBio,
        area: currentArea,
        avatarPath: currentPath,
      });

      if (currentPath) {
        const url = await getImageUrl('avatars', currentPath).catch(() => null);
        setAvatarUrl(url);
      } else {
        setAvatarUrl(null);
      }
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfile(false);
    }, [loadProfile])
  );

  const isDirty = useMemo(() => {
    return (
      name !== initialState.name ||
      bio !== initialState.bio ||
      area !== initialState.area ||
      avatarPath !== initialState.avatarPath
    );
  }, [name, bio, area, avatarPath, initialState]);

  const handleBack = () => {
    if (isDirty) {
      Alert.alert(
        'Discard changes?',
        'You have unsaved changes to your profile. Are you sure you want to discard them?',
        [
          { text: 'Keep editing', style: 'cancel' },
          { text: 'Discard', style: 'destructive', onPress: navigation.goBack },
        ]
      );
    } else {
      navigation.goBack();
    }
  };

  const choosePhoto = async () => {
    if (avatarLocked) {
      Alert.alert(
        'Photo change locked',
        unlockDate
          ? `You can change your photo again after ${unlockDate.toLocaleDateString()}.`
          : 'You can change your photo again 90 days after the last change.'
      );
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access to choose a profile picture.');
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
      Alert.alert('Could not upload photo', friendlyError(error));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const removePhoto = () => {
    setAvatarPath(null);
    setAvatarUrl(null);
  };

  const save = async () => {
    const cleanName = name.trim();
    const cleanBio = bio.trim();
    const cleanArea = area.trim();

    if (!userId) {
      Alert.alert('Sign in required', 'Please log in to edit your profile.');
      return;
    }

    if (cleanName.length < 2 || cleanName.length > 40) {
      Alert.alert('Name required', 'Please enter a name between 2 and 40 characters.');
      return;
    }

    if (cleanBio.length > 280) {
      Alert.alert('Bio too long', 'Bio must be 280 characters or fewer.');
      return;
    }

    if (cleanArea && (cleanArea.length < 2 || cleanArea.length > 60)) {
      Alert.alert(
        'Invalid location',
        'Please enter a location between 2 and 60 characters, or leave it blank.'
      );
      return;
    }

    setSaving(true);
    try {
      // Use the canonical save_profile RPC. Omit p_sports to preserve existing player sports atomically.
      const { error: saveError } = await supabase.rpc('save_profile', {
        p_display_name: cleanName,
        p_avatar_path: avatarPath,
        p_bio: cleanBio || '',
        p_area: cleanArea || null,
        p_clear_avatar: !avatarPath && Boolean(initialState.avatarPath),
      });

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
      });

      const title = 'Profile updated';
      const msg = 'Your user profile details have been saved successfully.';
      toast.success(msg, title);
      Alert.alert(title, msg);
      navigation.goBack();
    } catch (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not save profile');
      Alert.alert('Could not save profile', errMsg);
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
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={handleBack}
          style={styles.headerButton}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Profile</Text>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => void save()}
          disabled={saving || loading}
          style={styles.headerButton}
        >
          <Text style={styles.saveText}>Save</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <FormSkeleton rows={5} />
      ) : loadError ? (
        <View style={styles.empty}>
          <Ionicons name="alert-circle-outline" size={44} color={colors.danger} />
          <Text style={styles.emptyText}>Could not load profile: {loadError}</Text>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <TouchableOpacity onPress={() => void loadProfile(false)}>
              <Text style={styles.saveText}>Try Again</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => navigation.goBack()}>
              <Text style={[styles.saveText, { color: colors.textSecondary }]}>Go back</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : !userId ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Log in to edit your profile.</Text>
          <TouchableOpacity onPress={() => navigation.navigate('Login')}>
            <Text style={styles.saveText}>Log in</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[styles.content, formColumn]}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => void loadProfile(true)} tintColor={colors.accent} />
            }
          >
            {/* Account Role / Player Status Banner */}
            <View style={styles.roleCard}>
              <Ionicons
                name={isPlayer ? 'shirt-outline' : 'person-circle-outline'}
                size={26}
                color={colors.accent}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.roleTitle}>
                  {isPlayer
                    ? `Registered Player (${playerSportsCount} sport${playerSportsCount > 1 ? 's' : ''})`
                    : 'Community Member & Reviewer'}
                </Text>
                <Text style={styles.roleDesc}>
                  {isPlayer
                    ? 'You have a player profile active for match lineups and leagues. You can also rate players, teams, and venues.'
                    : 'Your account is configured for community interaction. You can rate players, teams, grounds, and follow matches.'}
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    navigation.navigate('PlayerProfile', isPlayer ? undefined : { mode: 'create' })
                  }
                >
                  <Text style={styles.roleLink}>
                    {isPlayer ? 'Manage Player Profile →' : 'Create Player Profile →'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Avatar Section */}
            <View style={styles.avatarSection}>
              <View style={styles.avatar}>
                {avatarUrl ? (
                  <CachedImage
                    source={avatarUrl}
                    style={styles.avatarImage}
                    accessibilityLabel="User profile photo"
                  />
                ) : (
                  <Text style={styles.avatarText}>{initials}</Text>
                )}
              </View>
              <View style={styles.photoActions}>
                <View style={styles.photoActionRow}>
                  <TouchableOpacity
                    onPress={() => void choosePhoto()}
                    disabled={uploadingPhoto}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.photoActionText,
                        avatarLocked && { color: colors.textMuted },
                      ]}
                    >
                      {uploadingPhoto
                        ? 'Uploading…'
                        : avatarLocked
                        ? 'Photo locked'
                        : avatarPath
                        ? 'Change photo'
                        : 'Add photo'}
                    </Text>
                  </TouchableOpacity>

                  {avatarPath && !avatarLocked ? (
                    <TouchableOpacity onPress={removePhoto}>
                      <Text style={styles.removePhotoText}>Remove</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                <Text style={styles.photoInfo}>
                  {avatarLocked && unlockDate
                    ? `Photo locked until ${unlockDate.toLocaleDateString()}.`
                    : 'Visible on your community reviews, ratings, and profile.'}
                </Text>
              </View>
            </View>

            {/* Name */}
            <Text style={styles.label}>Full name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Your full name"
              placeholderTextColor={colors.textMuted}
              maxLength={40}
              autoCapitalize="words"
            />

            {/* Bio */}
            <View style={styles.labelRow}>
              <Text style={[styles.label, { marginTop: 0, marginBottom: 0 }]}>Bio / About you</Text>
              <Text style={styles.charCounter}>{bio.length}/280</Text>
            </View>
            <TextInput
              style={styles.textArea}
              value={bio}
              onChangeText={setBio}
              placeholder="Share about yourself, your favorite sports or teams, or how you participate in the community..."
              placeholderTextColor={colors.textMuted}
              maxLength={280}
              multiline
              numberOfLines={3}
            />

            {/* Location */}
            <View style={styles.labelRow}>
              <Text style={[styles.label, { marginTop: 0, marginBottom: 0 }]}>Location / City</Text>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => navigation.navigate('LocationSelect')}
              >
                <Text style={styles.roleLink}>Pick Province / GPS →</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              value={area}
              onChangeText={setArea}
              placeholder="e.g. Kathmandu, Lalitpur, Pokhara (optional)"
              placeholderTextColor={colors.textMuted}
              maxLength={60}
            />
            <Text style={styles.photoInfo}>
              Your location helps locate nearby grounds, teams, and tournament events.
            </Text>

            {/* Community reviewer capabilities info card */}
            <View style={styles.communityPerksCard}>
              <Text style={styles.perksTitle}>Community Privileges</Text>
              <View style={styles.perkItem}>
                <Ionicons name="star" size={14} color={colors.warningAccent} />
                <Text style={styles.perkText}>Rate players on skill, teamwork & punctuality</Text>
              </View>
              <View style={styles.perkItem}>
                <Ionicons name="shield-checkmark" size={14} color={colors.accent} />
                <Text style={styles.perkText}>Submit team reviews and sportsmanship feedback</Text>
              </View>
              <View style={styles.perkItem}>
                <Ionicons name="location" size={14} color={colors.accent} />
                <Text style={styles.perkText}>Review and rate sports venues & grounds</Text>
              </View>
            </View>

            {/* Save Button */}
            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.disabled]}
              onPress={() => void save()}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text style={styles.saveBtnText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}
