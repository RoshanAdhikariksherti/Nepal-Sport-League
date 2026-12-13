import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast, CachedImage, Button, ErrorState } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl, uploadImage, type ImageType } from '@/lib/storage';
import { sanitizeText } from '@/lib/sanitization';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

const postTypes = [{ label: 'Announcement', value: 'announcement' }, { label: 'Match result', value: 'result' }, { label: 'Looking for players', value: 'looking' }] as const;

type MyTeamOption = {
  id: string;
  name: string;
  my_role?: string | null;
};

export default function CreatePostModalScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, content: { padding: 16 }, note: { color: colors.textMuted, fontSize: 12, marginBottom: 16 }, label: { color: colors.textSecondary, fontSize: 13, marginTop: 12, marginBottom: 8 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, chip: { backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.border }, activeChip: { backgroundColor: colors.accent, borderColor: colors.accent }, chipText: { color: colors.textSecondary, fontSize: 12 }, activeChipText: commonStyles.primaryButtonText, textArea: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, minHeight: 140 }, counter: { color: colors.textMuted, fontSize: 11, textAlign: 'right', marginTop: 5 }, imageButton: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 }, imageButtonText: { color: colors.accent, fontSize: 13, fontWeight: '600' }, preview: { width: '100%', height: 220, borderRadius: 10, marginTop: 4 }, submitBtn: { backgroundColor: colors.accent, minHeight: 48, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 24 }, submitText: commonStyles.primaryButtonText, disabled: { opacity: 0.6 } }), [colors]);

  const navigation = useAppNavigation();
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const [myTeams, setMyTeams] = useState<MyTeamOption[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(!teamId);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string>(teamId ? String(teamId) : '');
  const [postType, setPostType] = useState<(typeof postTypes)[number]['value']>('announcement');
  const [text, setText] = useState('');
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const rateLimit = useRateLimit({ actionKey: 'create_team_post', defaultCooldownSeconds: 15 });

  const activeTeamId = teamId ? String(teamId) : selectedTeamId;

  const loadTeams = useCallback(async () => {
    if (teamId || !isSupabaseConfigured) {
      setTeamsLoading(false);
      return;
    }
    setTeamsLoading(true);
    setTeamsError(null);
    try {
      const { data, error } = await supabase.rpc('list_my_teams');
      if (error) throw error;
      const rows = (data ?? []) as MyTeamOption[];
      setMyTeams(rows);
      if (rows[0]?.id) {
        setSelectedTeamId((prev) => prev || rows[0].id);
      }
    } catch (err) {
      setTeamsError(friendlyError(err));
    } finally {
      setTeamsLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadTeams();
    });
    return () => {
      active = false;
    };
  }, [loadTeams]);

  const chooseImage = async () => {
    if (!activeTeamId) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert('Photo access needed', 'Allow photo access to attach a post image.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, quality: 0.8 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType;
    if (mimeType !== 'image/jpeg' && mimeType !== 'image/png' && mimeType !== 'image/webp') { Alert.alert('Unsupported image', 'Choose a JPEG, PNG, or WebP image.'); return; }
    setUploadingImage(true);
    try {
      const path = await uploadImage('post-images', activeTeamId, asset.uri, mimeType as ImageType);
      setImagePath(path);
      setImageUrl(await getImageUrl('post-images', path));
    } catch (error) { Alert.alert('Could not upload image', friendlyError(error)); }
    finally { setUploadingImage(false); }
  };

  const publish = async () => {
    const body = text.trim();
    if (!isSupabaseConfigured || !activeTeamId) { Alert.alert('Team unavailable', 'Select a team before publishing a post.'); return; }
    if (body.length < 1 || body.length > 1000) { Alert.alert('Check your post', 'Posts must contain 1 to 1000 characters.'); return; }
    if (rateLimit.isRateLimited) { Alert.alert('Slow down', `Please wait ${rateLimit.formatRemainingTime()} before publishing another post.`); return; }
    setSaving(true);
    const sanitizedBody = sanitizeText(body, { maxLength: 1000, stripMarkup: true });
    const { error } = await supabase.rpc('create_team_post', { p_team_id: activeTeamId, p_kind: postType, p_body: sanitizedBody, p_image_path: imagePath });
    setSaving(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not publish post');
      Alert.alert('Could not publish post', errMsg);
      return;
    }
    rateLimit.triggerRateLimit();
    toast.success('Post published successfully!', 'Post Published');
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={navigation.goBack}>
          <Ionicons name="close" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New post</Text>
        <View style={{ width: 24 }} />
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        {!teamId && teamsLoading ? (
          <View style={[styles.content, formColumn, { alignItems: 'center', paddingTop: 40 }]}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={[styles.note, { marginTop: 12 }]}>Loading your teams...</Text>
          </View>
        ) : !teamId && teamsError ? (
          <View style={[styles.content, formColumn]}>
            <ErrorState title="Could not load teams" message={teamsError} onRetry={() => void loadTeams()} />
          </View>
        ) : !activeTeamId && myTeams.length === 0 ? (
          <View style={[styles.content, formColumn, { alignItems: 'center', paddingTop: 40, gap: 12 }]}>
            <Ionicons name="shield-outline" size={44} color={colors.accent} />
            <Text style={[styles.note, { textAlign: 'center', marginBottom: 4 }]}>
              Join or create a team first to publish posts to your squad feed.
            </Text>
            <Button label="Create a Team" variant="primary" size="md" onPress={() => navigation.navigate('CreateTeam')} />
            <Button label="Find Teams" variant="outline" size="md" onPress={() => navigation.navigate('TeamDirectory')} />
          </View>
        ) : (
          <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
            {!teamId && myTeams.length > 0 ? (
              <>
                <Text style={styles.label}>Select team</Text>
                <View style={styles.chips}>
                  {myTeams.map((t) => (
                    <TouchableOpacity
                      key={t.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: activeTeamId === t.id }}
                      style={[styles.chip, activeTeamId === t.id && styles.activeChip]}
                      onPress={() => setSelectedTeamId(t.id)}
                    >
                      <Text style={[styles.chipText, activeTeamId === t.id && styles.activeChipText]}>{t.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            ) : (
              <Text style={styles.note}>Posting to your team page.</Text>
            )}
            <Text style={styles.label}>Post type</Text>
            <View style={styles.chips}>
              {postTypes.map((item) => (
                <TouchableOpacity key={item.value} accessibilityRole="button" accessibilityState={{ selected: postType === item.value }} style={[styles.chip, postType === item.value && styles.activeChip]} onPress={() => setPostType(item.value)}>
                  <Text style={[styles.chipText, postType === item.value && styles.activeChipText]}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>Message</Text>
            <TextInput style={styles.textArea} multiline value={text} onChangeText={setText} placeholder="Share an update with your team…" placeholderTextColor={colors.textPlaceholder} maxLength={1000} textAlignVertical="top" />
            <Text style={styles.counter}>{text.length}/1000</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <TouchableOpacity accessibilityRole="button" style={styles.imageButton} disabled={uploadingImage || saving} onPress={() => void chooseImage()}>
                <Ionicons name={uploadingImage ? 'hourglass-outline' : 'image-outline'} size={18} color={colors.accent} />
                <Text style={styles.imageButtonText}>{uploadingImage ? 'Uploading image...' : imagePath ? 'Change attached image' : 'Attach image (optional)'}</Text>
              </TouchableOpacity>
              {imagePath ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Remove attached image"
                  disabled={uploadingImage || saving}
                  onPress={() => { setImagePath(null); setImageUrl(null); }}
                >
                  <Text style={{ color: colors.dangerSoft, fontSize: 13, fontWeight: '600' }}>Remove</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {imageUrl ? <CachedImage source={imageUrl} style={styles.preview} /> : null}
            <TouchableOpacity style={[styles.submitBtn, (saving || uploadingImage || !text.trim()) && styles.disabled]} disabled={saving || uploadingImage || !text.trim()} onPress={() => void publish()}>
              {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.submitText}>Publish post</Text>}
            </TouchableOpacity>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}


