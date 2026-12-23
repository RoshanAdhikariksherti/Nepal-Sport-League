import { friendlyError } from '@/lib/errors';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Screen,
  ScreenHeader,
  Chip,
  ChipGroup,
  TextArea,
  Button,
  IconButton,
  ErrorState,
  CachedImage,
  useToast,
  showToast,
} from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl, uploadImage, type ImageType } from '@/lib/storage';
import { sanitizeText } from '@/lib/sanitization';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { useThemeColors } from '@/theme/theme-context';
import { control, fontSize, radii, spacing } from '@/theme/colors';
import { useLanguage } from '@/lib/i18n';

const postTypes = [{ label: 'Announcement', value: 'announcement' }, { label: 'Match result', value: 'result' }, { label: 'Looking for players', value: 'looking' }] as const;

const POST_BODY_MAX = 1000;
const PREVIEW_HEIGHT = 220;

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
  const styles = useMemo(() => StyleSheet.create({
    content: { flexGrow: 1, paddingTop: spacing.xs },
    note: { color: colors.textMuted, fontSize: fontSize.caption, marginBottom: spacing.base },
    loadingWrap: { alignItems: 'center', paddingTop: spacing.xxxl },
    loadingLabel: { color: colors.textMuted, fontSize: fontSize.caption, marginTop: spacing.md },
    emptyWrap: { alignItems: 'center', paddingTop: spacing.xxxl, gap: spacing.md },
    emptyIcon: { color: colors.accent },
    emptyNote: { color: colors.textMuted, fontSize: fontSize.note, textAlign: 'center', marginBottom: spacing.xs },
    counter: { color: colors.textMuted, fontSize: fontSize.caption, textAlign: 'right', marginTop: spacing.xs },
    attachRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md },
    preview: { width: '100%', height: PREVIEW_HEIGHT, borderRadius: radii.md2, marginTop: spacing.xs },
    submit: { marginTop: spacing.xl },
  }), [colors]);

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
  const [publishError, setPublishError] = useState<string | null>(null);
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
    if (!activeTeamId || uploadingImage || saving) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { showToast.info(tx('Allow photo access to attach a post image.', 'पोस्ट तस्बिर संलग्न गर्न फोटो अनुमति दिनुहोस्।'), tx('Photo access needed', 'फोटो पहुँच आवश्यक')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, quality: 0.8 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType;
    if (mimeType !== 'image/jpeg' && mimeType !== 'image/png' && mimeType !== 'image/webp') { showToast.error(tx('Choose a JPEG, PNG, or WebP image.', 'JPEG, PNG वा WebP तस्बिर चयन गर्नुहोस्।'), tx('Unsupported image', 'असमर्थित तस्बिर')); return; }
    setUploadingImage(true);
    try {
      const path = await uploadImage('post-images', activeTeamId, asset.uri, mimeType as ImageType);
      setImagePath(path);
      setImageUrl(await getImageUrl('post-images', path));
    } catch (error) { showToast.error(friendlyError(error), tx('Could not upload image', 'तस्बिर अपलोड गर्न सकिएन')); }
    finally { setUploadingImage(false); }
  };

  const publish = async () => {
    if (saving) return;
    const body = text.trim();
    if (!isSupabaseConfigured || !activeTeamId) { showToast.info(tx('Select a team before publishing a post.', 'पोस्ट प्रकाशन गर्नु अघि टिम चयन गर्नुहोस्।'), tx('Team unavailable', 'टिम अनुपलब्ध')); return; }
    if (body.length < 1 || body.length > POST_BODY_MAX) { showToast.error(tx('Posts must contain 1 to 1000 characters.', 'पोस्टमा १ देखि १००० अक्षर हुनुपर्छ।'), tx('Check your post', 'तपाईंको पोस्ट जाँच्नुहोस्')); return; }
    if (rateLimit.isRateLimited) { showToast.info(`${tx('Please wait', 'कृपया पर्खनुहोस्')} ${rateLimit.formatRemainingTime()} ${tx('before publishing another post.', 'अर्को पोस्ट प्रकाशन गर्नु अघि।')}`, tx('Slow down', 'बिस्तार गर्नुहोस्')); return; }
    setSaving(true);
    setPublishError(null);
    try {
      const sanitizedBody = sanitizeText(body, { maxLength: POST_BODY_MAX, stripMarkup: true });
      const { error } = await supabase.rpc('create_team_post', { p_team_id: activeTeamId, p_kind: postType, p_body: sanitizedBody, p_image_path: imagePath });
      if (error) {
        const errMsg = friendlyError(error);
        setPublishError(errMsg);
        toast.error(errMsg, tx('Could not publish post', 'पोस्ट प्रकाशन गर्न सकिएन'));
        return;
      }
      rateLimit.triggerRateLimit();
      toast.success(tx('Post published successfully!', 'पोस्ट सफलतापूर्वक प्रकाशन भयो!'), tx('Post Published', 'पोस्ट प्रकाशित'));
      navigation.goBack();
    } catch (err) {
      const errMsg = friendlyError(err);
      setPublishError(errMsg);
      toast.error(errMsg, tx('Could not publish post', 'पोस्ट प्रकाशन गर्न सकिएन'));
    } finally {
      setSaving(false);
    }
  };

  const canPublish = text.trim().length > 0 && !saving && !uploadingImage;

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={tx('New post', 'नयाँ पोस्ट')}
          left={<IconButton icon="close" accessibilityLabel={tx('Close', 'बन्द गर्नुहोस्')} onPress={() => navigation.goBack()} />}
        />
      }
    >
      {!teamId && teamsLoading ? (
        <View style={[styles.content, formColumn, styles.loadingWrap]}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingLabel}>{tx('Loading your teams...', 'तपाईंको टिम लोड हुँदैछ...')}</Text>
        </View>
      ) : !teamId && teamsError ? (
        <View style={[styles.content, formColumn]}>
          <ErrorState title={tx('Could not load teams', 'टिम लोड गर्न सकिएन')} message={teamsError} onRetry={() => void loadTeams()} />
        </View>
      ) : !activeTeamId && myTeams.length === 0 ? (
        <View style={[styles.content, formColumn, styles.emptyWrap]}>
          <Ionicons name="shield-outline" size={control.iconLg} color={colors.accent} style={styles.emptyIcon} />
          <Text style={styles.emptyNote}>
            {tx('Join or create a team first to publish posts to your squad feed.', 'आफ्नो स्क्वाड फिडमा पोस्ट प्रकाशन गर्न पहिले टिममा सामेल हुनुहोस् वा टिम सिर्जना गर्नुहोस्।')}
          </Text>
          <Button label={tx('Create a Team', 'टिम सिर्जना गर्नुहोस्')} variant="primary" size="md" onPress={() => navigation.navigate('CreateTeam')} />
          <Button label={tx('Find Teams', 'टिम खोज्नुहोस्')} variant="outline" size="md" onPress={() => navigation.navigate('TeamDirectory')} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
          {!teamId && myTeams.length > 0 ? (
            <>
              <Text style={styles.note}>{tx('Select team', 'टिम चयन गर्नुहोस्')}</Text>
              <ChipGroup>
                {myTeams.map((t) => (
                  <Chip
                    key={t.id}
                    label={t.name}
                    selected={activeTeamId === t.id}
                    onPress={() => setSelectedTeamId(t.id)}
                  />
                ))}
              </ChipGroup>
            </>
          ) : (
            <Text style={styles.note}>{tx('Posting to your team page.', 'तपाईंको टिम पृष्ठमा पोस्ट गर्दै।')}</Text>
          )}
          <Text style={styles.note}>{tx('Post type', 'पोस्ट प्रकार')}</Text>
          <ChipGroup>
            {postTypeOptions.map((item) => (
              <Chip key={item.value} label={item.label} selected={postType === item.value} onPress={() => setPostType(item.value)} />
            ))}
          </ChipGroup>
          <TextArea
            label={tx('Message', 'सन्देश')}
            value={text}
            onChangeText={(value) => { setText(value); if (publishError) setPublishError(null); }}
            placeholder={tx('Share an update with your team…', 'आफ्नो टिमसँग अपडेट साझा गर्नुहोस्…')}
            maxLength={POST_BODY_MAX}
            error={publishError}
            editable={!saving}
            style={{ marginTop: spacing.md }}
          />
          <Text style={styles.counter}>{text.length}/{POST_BODY_MAX}</Text>
          <View style={styles.attachRow}>
            <Button
              variant="ghost"
              size="md"
              icon={uploadingImage ? 'hourglass-outline' : 'image-outline'}
              loading={uploadingImage}
              disabled={saving}
              label={uploadingImage ? tx('Uploading image...', 'तस्बिर अपलोड हुँदैछ...') : imagePath ? tx('Change attached image', 'संलग्न तस्बिर परिवर्तन गर्नुहोस्') : tx('Attach image (optional)', 'तस्बिर संलग्न गर्नुहोस् (वैकल्पिक)')}
              onPress={() => void chooseImage()}
            />
            {imagePath ? (
              <Button
                variant="danger"
                size="sm"
                label={tx('Remove', 'हटाउनुहोस्')}
                accessibilityLabel={tx('Remove attached image', 'संलग्न तस्बिर हटाउनुहोस्')}
                disabled={uploadingImage || saving}
                onPress={() => { setImagePath(null); setImageUrl(null); }}
              />
            ) : null}
          </View>
          {imageUrl ? <CachedImage source={imageUrl} style={styles.preview} accessibilityLabel={tx('Attached post image preview', 'संलग्न पोस्ट तस्बिर पूर्वावलोकन')} /> : null}
          <Button
            block
            variant="primary"
            size="lg"
            style={styles.submit}
            loading={saving}
            disabled={!canPublish}
            label={tx('Publish post', 'पोस्ट प्रकाशन गर्नुहोस्')}
            onPress={() => void publish()}
          />
        </ScrollView>
      )}
    </Screen>
  );
}
