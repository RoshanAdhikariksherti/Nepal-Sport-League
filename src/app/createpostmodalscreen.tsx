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
import { useLanguage } from '@/lib/i18n';

const postTypes = [{ label: 'Announcement', value: 'announcement' }, { label: 'Match result', value: 'result' }, { label: 'Looking for players', value: 'looking' }] as const;

type MyTeamOption = {
  id: string;
  name: string;
  my_role?: string | null;
};

export default function CreatePostModalScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const postTypeOptions = postTypes.map((p) => ({
    ...p,
    label: p.value === 'announcement' ? tx('Announcement', 'घोषणा') : p.value === 'result' ? tx('Match result', 'म्याच नतिजा') : tx('Looking for players', 'खेलाडी खोजदै'),
  }));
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
    if (!permission.granted) { Alert.alert(tx('Photo access needed', 'फोटो पहुँच आवश्यक'), tx('Allow photo access to attach a post image.', 'पोस्ट तस्बिर संलग्न गर्न फोटो अनुमति दिनुहोस्।')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, quality: 0.8 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType;
    if (mimeType !== 'image/jpeg' && mimeType !== 'image/png' && mimeType !== 'image/webp') { Alert.alert(tx('Unsupported image', 'असमर्थित तस्बिर'), tx('Choose a JPEG, PNG, or WebP image.', 'JPEG, PNG वा WebP तस्बिर चयन गर्नुहोस्।')); return; }
    setUploadingImage(true);
    try {
      const path = await uploadImage('post-images', activeTeamId, asset.uri, mimeType as ImageType);
      setImagePath(path);
      setImageUrl(await getImageUrl('post-images', path));
    } catch (error) { Alert.alert(tx('Could not upload image', 'तस्बिर अपलोड गर्न सकिएन'), friendlyError(error)); }
    finally { setUploadingImage(false); }
  };

  const publish = async () => {
    const body = text.trim();
    if (!isSupabaseConfigured || !activeTeamId) { Alert.alert(tx('Team unavailable', 'टिम अनुपलब्ध'), tx('Select a team before publishing a post.', 'पोस्ट प्रकाशन गर्नु अघि टिम चयन गर्नुहोस्।')); return; }
    if (body.length < 1 || body.length > 1000) { Alert.alert(tx('Check your post', 'तपाईंको पोस्ट जाँच्नुहोस्'), tx('Posts must contain 1 to 1000 characters.', 'पोस्टमा १ देखि १००० अक्षर हुनुपर्छ।')); return; }
    if (rateLimit.isRateLimited) { Alert.alert(tx('Slow down', 'बिस्तार गर्नुहोस्'), `${tx('Please wait', 'कृपया पर्खनुहोस्')} ${rateLimit.formatRemainingTime()} ${tx('before publishing another post.', 'अर्को पोस्ट प्रकाशन गर्नु अघि।')}`); return; }
    setSaving(true);
    const sanitizedBody = sanitizeText(body, { maxLength: 1000, stripMarkup: true });
    const { error } = await supabase.rpc('create_team_post', { p_team_id: activeTeamId, p_kind: postType, p_body: sanitizedBody, p_image_path: imagePath });
    setSaving(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, tx('Could not publish post', 'पोस्ट प्रकाशन गर्न सकिएन'));
      Alert.alert(tx('Could not publish post', 'पोस्ट प्रकाशन गर्न सकिएन'), errMsg);
      return;
    }
    rateLimit.triggerRateLimit();
    toast.success(tx('Post published successfully!', 'पोस्ट सफलतापूर्वक प्रकाशन भयो!'), tx('Post Published', 'पोस्ट प्रकाशित'));
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={navigation.goBack}>
          <Ionicons name="close" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('New post', 'नयाँ पोस्ट')}</Text>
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
            <Text style={[styles.note, { marginTop: 12 }]}>{tx('Loading your teams...', 'तपाईंको टिम लोड हुँदैछ...')}</Text>
          </View>
        ) : !teamId && teamsError ? (
          <View style={[styles.content, formColumn]}>
            <ErrorState title={tx('Could not load teams', 'टिम लोड गर्न सकिएन')} message={teamsError} onRetry={() => void loadTeams()} />
          </View>
        ) : !activeTeamId && myTeams.length === 0 ? (
          <View style={[styles.content, formColumn, { alignItems: 'center', paddingTop: 40, gap: 12 }]}>
            <Ionicons name="shield-outline" size={44} color={colors.accent} />
            <Text style={[styles.note, { textAlign: 'center', marginBottom: 4 }]}>
              {tx('Join or create a team first to publish posts to your squad feed.', 'आफ्नो स्क्वाड फिडमा पोस्ट प्रकाशन गर्न पहिले टिममा सामेल हुनुहोस् वा टिम सिर्जना गर्नुहोस्।')}
            </Text>
            <Button label={tx('Create a Team', 'टिम सिर्जना गर्नुहोस्')} variant="primary" size="md" onPress={() => navigation.navigate('CreateTeam')} />
            <Button label={tx('Find Teams', 'टिम खोज्नुहोस्')} variant="outline" size="md" onPress={() => navigation.navigate('TeamDirectory')} />
          </View>
        ) : (
          <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
            {!teamId && myTeams.length > 0 ? (
              <>
                <Text style={styles.label}>{tx('Select team', 'टिम चयन गर्नुहोस्')}</Text>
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
              <Text style={styles.note}>{tx('Posting to your team page.', 'तपाईंको टिम पृष्ठमा पोस्ट गर्दै।')}</Text>
            )}
            <Text style={styles.label}>{tx('Post type', 'पोस्ट प्रकार')}</Text>
            <View style={styles.chips}>
              {postTypeOptions.map((item) => (
                <TouchableOpacity key={item.value} accessibilityRole="button" accessibilityState={{ selected: postType === item.value }} style={[styles.chip, postType === item.value && styles.activeChip]} onPress={() => setPostType(item.value)}>
                  <Text style={[styles.chipText, postType === item.value && styles.activeChipText]}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>{tx('Message', 'सन्देश')}</Text>
            <TextInput style={styles.textArea} multiline value={text} onChangeText={setText} placeholder={tx('Share an update with your team…', 'आफ्नो टिमसँग अपडेट साझा गर्नुहोस्…')} placeholderTextColor={colors.textPlaceholder} maxLength={1000} textAlignVertical="top" />
            <Text style={styles.counter}>{text.length}/1000</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <TouchableOpacity accessibilityRole="button" style={styles.imageButton} disabled={uploadingImage || saving} onPress={() => void chooseImage()}>
                <Ionicons name={uploadingImage ? 'hourglass-outline' : 'image-outline'} size={18} color={colors.accent} />
                <Text style={styles.imageButtonText}>{uploadingImage ? tx('Uploading image...', 'तस्बिर अपलोड हुँदैछ...') : imagePath ? tx('Change attached image', 'संलग्न तस्बिर परिवर्तन गर्नुहोस्') : tx('Attach image (optional)', 'तस्बिर संलग्न गर्नुहोस् (वैकल्पिक)')}</Text>
              </TouchableOpacity>
              {imagePath ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Remove attached image"
                  disabled={uploadingImage || saving}
                  onPress={() => { setImagePath(null); setImageUrl(null); }}
                >
                  <Text style={{ color: colors.dangerSoft, fontSize: 13, fontWeight: '600' }}>{tx('Remove', 'हटाउनुहोस्')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {imageUrl ? <CachedImage source={imageUrl} style={styles.preview} /> : null}
            <TouchableOpacity style={[styles.submitBtn, (saving || uploadingImage || !text.trim()) && styles.disabled]} disabled={saving || uploadingImage || !text.trim()} onPress={() => void publish()}>
              {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.submitText}>{tx('Publish post', 'पोस्ट प्रकाशन गर्नुहोस्')}</Text>}
            </TouchableOpacity>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}


