import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { supabase } from '@/lib/supabase';
import { getImageUrl, uploadImage, type ImageType } from '@/lib/storage';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type SportOption = { id: number; name: string };
const levels = ['beginner', 'intermediate', 'pro'] as const;

export default function EditUserProfileScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const styles = useMemo(() => StyleSheet.create({
  flex: { flex: 1 },
  container: commonStyles.screenContainer,
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  headerButton: { minWidth: 48, minHeight: 42, justifyContent: 'center' },
  headerTitle: commonStyles.headerTitle,
  saveText: { color: colors.accent, fontWeight: 'bold', fontSize: 14, textAlign: 'right' },
  loader: { marginTop: 40 },
  content: { padding: 16, paddingBottom: 36 },
  avatarSection: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 20 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surface, justifyContent: 'center', alignItems: 'center' },
  avatarImage: { width: 56, height: 56, borderRadius: 28 },
  avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 18 },
  photoActions: { flex: 1 },
  photoInfo: { color: colors.textMuted, fontSize: 12, marginTop: 6 },
  label: { color: colors.textSecondary, fontSize: 13, marginTop: 14, marginBottom: 7 },
  input: { backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 12, paddingVertical: 13, borderRadius: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  activeChip: { backgroundColor: colors.accent },
  chipText: { color: colors.textSecondary, fontSize: 12, textTransform: 'capitalize' },
  activeChipText: commonStyles.primaryButtonText,
  saveBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center', minHeight: 48, marginTop: 24 },
  disabled: { opacity: 0.7 },
  saveBtnText: commonStyles.primaryButtonText,
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  emptyText: { color: colors.textSecondary, fontSize: 14 },
}), [colors]);

  const navigation = useAppNavigation();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [pristine, setPristine] = useState(true);
  const isCreate = params.mode === 'create' || pristine;
  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [sports, setSports] = useState<SportOption[]>([]);
  const [selectedSports, setSelectedSports] = useState<number[]>([]);
  const [skill, setSkill] = useState<(typeof levels)[number]>('beginner');
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUpdatedAt, setAvatarUpdatedAt] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const unlockDate = avatarUpdatedAt ? new Date(new Date(avatarUpdatedAt).getTime() + 90 * 24 * 60 * 60 * 1000) : null;
  const avatarLocked = unlockDate !== null && unlockDate.getTime() > nowMs;

  useFocusEffect(useCallback(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const { data: auth } = await supabase.auth.getUser();
      const user = auth.user;
      if (!user) {
        if (active) { setUserId(''); setLoading(false); }
        return;
      }
      const [profileResult, areaResult, sportsResult, catalogResult] = await Promise.all([
        supabase.from('profiles').select('display_name, avatar_path, avatar_updated_at').eq('id', user.id).maybeSingle(),
        supabase.from('profile_areas').select('area_label').eq('user_id', user.id).maybeSingle(),
        supabase.from('player_sports').select('sport_id, skill').eq('user_id', user.id),
        supabase.from('sports').select('id, name').order('id'),
      ]);
      const loadError = profileResult.error ?? areaResult.error ?? sportsResult.error ?? catalogResult.error;
      if (loadError) throw loadError;
      if (!active) return;
      setUserId(user.id);
      setName(profileResult.data?.display_name ?? String(user.user_metadata?.full_name ?? ''));
      const path = profileResult.data?.avatar_path ?? null;
      setAvatarPath(path);
      setAvatarUrl(path ? await getImageUrl('avatars', path).catch(() => null) : null);
      setAvatarUpdatedAt(profileResult.data?.avatar_updated_at ?? null);
      setNowMs(new Date().getTime());
      setArea(areaResult.data?.area_label ?? '');
      const existing = (sportsResult.data ?? []) as { sport_id: number; skill: string }[];
      setSelectedSports(existing.map((entry) => entry.sport_id));
      const existingSkill = existing[0]?.skill;
      if (levels.includes(existingSkill as (typeof levels)[number])) setSkill(existingSkill as (typeof levels)[number]);
      setSports((catalogResult.data as SportOption[] | null) ?? []);
      setPristine(!profileResult.data && existing.length === 0);
      setLoading(false);
    };
    void load().catch((error: unknown) => {
      if (active) {
        setLoading(false);
        Alert.alert('Could not load profile', friendlyError(error));
      }
    });
    return () => { active = false; };
  }, []));

  const toggleSport = (id: number) => {
    if (!selectedSports.includes(id) && selectedSports.length >= 5) {
      Alert.alert('Too many sports', 'Choose up to 5 sports.');
      return;
    }
    setSelectedSports((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const choosePhoto = async () => {
    if (avatarLocked) {
      Alert.alert('Photo change locked', unlockDate ? `You can change your photo again after ${unlockDate.toLocaleDateString()}.` : 'You can change your photo again 90 days after the last change.');
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access to choose a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (result.canceled || !result.assets[0] || !userId) return;
    const asset = result.assets[0];
    const contentType = (asset.mimeType ?? 'image/jpeg') as ImageType;
    setUploadingPhoto(true);
    try {
      const path = await uploadImage('avatars', userId, asset.uri, contentType);
      const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId);
      if (error) throw error;
      setAvatarPath(path);
      setAvatarUrl(await getImageUrl('avatars', path));
      setAvatarUpdatedAt(new Date().toISOString());
      setNowMs(new Date().getTime());
    } catch (error) {
      Alert.alert('Could not upload photo', friendlyError(error));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const save = async () => {
    const cleanName = name.trim();
    const cleanArea = area.trim();
    if (!userId) {
      Alert.alert('Sign in required', 'Log in before editing your profile.');
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 40) {
      Alert.alert('Name required', 'Enter a name between 2 and 40 characters.');
      return;
    }
    if (cleanArea && (cleanArea.length < 2 || cleanArea.length > 60)) {
      Alert.alert('Invalid location', 'Enter a location between 2 and 60 characters, or leave it empty.');
      return;
    }
    setSaving(true);
    try {
      const { data: updated, error: profileError } = await supabase.from('profiles').update({ display_name: cleanName }).eq('id', userId).select('id').maybeSingle();
      if (profileError) throw profileError;
      if (!updated) {
        // First-time creation: no profiles row exists yet for this auth user.
        const { error: insertError } = await supabase.from('profiles').insert({ id: userId, display_name: cleanName });
        if (insertError) throw new Error('Your profile could not be created. ' + friendlyError(insertError));
      }

      if (cleanArea) {
        const { data: existingArea, error: areaLookupError } = await supabase.from('profile_areas').update({ area_label: cleanArea }).eq('user_id', userId).select('user_id').maybeSingle();
        if (areaLookupError) throw areaLookupError;
        if (!existingArea) {
          const { error: areaInsertError } = await supabase.from('profile_areas').insert({ user_id: userId, area_label: cleanArea, show_area: false });
          if (areaInsertError) throw areaInsertError;
        }
      } else {
        const { error: areaDeleteError } = await supabase.from('profile_areas').delete().eq('user_id', userId);
        if (areaDeleteError) throw areaDeleteError;
      }

      const { data: existingSports, error: existingError } = await supabase.from('player_sports').select('sport_id').eq('user_id', userId);
      if (existingError) throw existingError;
      const existingIds = (existingSports ?? []).map((row) => row.sport_id);
      const removedIds = existingIds.filter((id) => !selectedSports.includes(id));
      const keptIds = existingIds.filter((id) => selectedSports.includes(id));
      const addedIds = selectedSports.filter((id) => !existingIds.includes(id));

      if (removedIds.length) {
        const { error: removeError } = await supabase.from('player_sports').delete().eq('user_id', userId).in('sport_id', removedIds);
        if (removeError) throw removeError;
      }
      if (keptIds.length) {
        // Column-level grants allow updating only skill; an upsert would also write user_id/sport_id and be denied.
        const { error: updateError } = await supabase.from('player_sports').update({ skill }).eq('user_id', userId).in('sport_id', keptIds);
        if (updateError) throw updateError;
      }
      if (addedIds.length) {
        const { error: insertError } = await supabase.from('player_sports').insert(addedIds.map((sport_id) => ({ user_id: userId, sport_id, skill })));
        if (insertError) throw insertError;
      }
      const title = isCreate ? 'Profile created' : 'Profile saved';
      const msg = isCreate ? 'Your player profile is ready.' : 'Your profile details have been updated.';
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

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack} style={styles.headerButton}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity>
        <Text style={styles.headerTitle}>{isCreate ? 'Create player profile' : 'Edit profile'}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => void save()} disabled={saving || loading} style={styles.headerButton}><Text style={styles.saveText}>Save</Text></TouchableOpacity>
      </View>
      {loading ? <FormSkeleton rows={5} /> : !userId ? (
        <View style={styles.empty}><Text style={styles.emptyText}>Log in to create your player profile.</Text><TouchableOpacity onPress={() => navigation.navigate('Login')}><Text style={styles.saveText}>Log in</Text></TouchableOpacity></View>
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
            <View style={styles.avatarSection}><View style={styles.avatar}>{avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatarImage} /> : <Text style={styles.avatarText}>{name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'NS'}</Text>}</View><View style={styles.photoActions}><TouchableOpacity onPress={() => void choosePhoto()} disabled={uploadingPhoto} accessibilityRole="button"><Text style={[styles.saveText, avatarLocked && styles.disabled]}>{uploadingPhoto ? 'Uploading…' : avatarLocked ? 'Photo locked' : avatarPath ? 'Change photo' : 'Add photo'}</Text></TouchableOpacity><Text style={styles.photoInfo}>{avatarLocked && unlockDate ? `Photo can be changed after ${unlockDate.toLocaleDateString()}.` : 'Private photo, visible according to your profile privacy.'}</Text></View></View>
            <Text style={styles.label}>Full name</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Your full name" placeholderTextColor={colors.textMuted} maxLength={40} autoCapitalize="words" />

            <Text style={styles.label}>Sports you play</Text>
            <View style={styles.chipRow}>{sports.map((sport) => {
              const selected = selectedSports.includes(sport.id);
              return <TouchableOpacity key={sport.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => toggleSport(sport.id)} style={[styles.chip, selected && styles.activeChip]}><Text style={[styles.chipText, selected && styles.activeChipText]}>{sport.name}</Text></TouchableOpacity>;
            })}</View>

            <Text style={styles.label}>Skill level</Text>
            <View style={styles.chipRow}>{levels.map((level) => <TouchableOpacity key={level} accessibilityRole="button" accessibilityState={{ selected: level === skill }} onPress={() => setSkill(level)} style={[styles.chip, level === skill && styles.activeChip]}><Text style={[styles.chipText, level === skill && styles.activeChipText]}>{level[0].toUpperCase() + level.slice(1)}</Text></TouchableOpacity>)}</View>

            <Text style={styles.label}>Location</Text>
            <TextInput style={styles.input} value={area} onChangeText={setArea} placeholder="Area, city (optional)" placeholderTextColor={colors.textMuted} maxLength={60} />
            <Text style={styles.photoInfo}>Your location is kept private unless you enable it in Settings.</Text>

            <TouchableOpacity style={[styles.saveBtn, saving && styles.disabled]} onPress={() => void save()} disabled={saving}>
              {saving ? <ActivityIndicator color={colors.background} /> : <Text style={styles.saveBtnText}>{isCreate ? 'Create profile' : 'Save changes'}</Text>}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

