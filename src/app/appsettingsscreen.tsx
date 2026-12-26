import { useAppNavigation } from '@/hooks/use-app-navigation';
import { layout, screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { signOutAllDevicesAndRedirect, signOutAndRedirect } from '@/lib/sign-out';
import { friendlyError } from '@/lib/errors';
import { useLanguage, type Language } from '@/lib/i18n';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { clearQueryCache } from '@/lib/query-cache';
import { registerForPushNotificationsAsync } from '@/lib/push-notifications';
import { passwordSchema } from '@/lib/schemas';
import { duplicatePhoneMessage, isDuplicatePhoneError } from '@/lib/auth-errors';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import { whatsappFunctionUrl } from '@/lib/whatsapp-auth-client';
import { FunctionsHttpError } from '@supabase/supabase-js';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { commonStyles } from '@/theme/styles';
import ThemeSelector from '@/components/ThemeSelector';
import { useThemeColors } from '@/theme/theme-context';
import { showToast, showConfirm } from '@/components/ui';

type SettingsState = {
  pushNotifs: boolean;
  matchReminders: boolean;
  teamRequests: boolean;
  chatMessages: boolean;
  publicProfile: boolean;
  showArea: boolean;
  appearInList: boolean;
};
type SettingsKey = keyof SettingsState;
type AccountModal = 'email' | 'phone' | 'phone-otp' | 'password' | 'export-reauth' | 'delete-otp' | 'delete-confirm' | null;
type VerifiedPhone = { phone_e164: string; verified_at: string };
type DevicePushStatus = 'checking' | 'granted' | 'denied' | 'undetermined' | 'web' | 'expo-go' | 'unconfigured';

const SETTINGS_KEY = 'nsl:app-settings:v1';
const SUPPORT_EMAIL = 'support@nepalsportleague.com';
const LEGAL_UPDATED = 'December 2026';

const DEFAULT_SETTINGS: SettingsState = {
  pushNotifs: true,
  matchReminders: true,
  teamRequests: true,
  chatMessages: true,
  publicProfile: true,
  showArea: true,
  appearInList: true,
};

const notificationRpcParams: Partial<Record<SettingsKey, 'p_notify_push' | 'p_notify_reminders' | 'p_notify_team_requests' | 'p_notify_chat'>> = {
  pushNotifs: 'p_notify_push',
  matchReminders: 'p_notify_reminders',
  teamRequests: 'p_notify_team_requests',
  chatMessages: 'p_notify_chat',
};

const errorText = (error: unknown) => {
  if (isDuplicatePhoneError(error)) return duplicatePhoneMessage();
  return friendlyError(error);
};

async function readFunctionError(error: unknown): Promise<{ status: number | null; code: string | null }> {
  if (!(error instanceof FunctionsHttpError)) return { status: null, code: null };
  const status = typeof error.context?.status === 'number' ? error.context.status : null;
  let code: string | null = null;
  try {
    const res = typeof error.context?.clone === 'function' ? error.context.clone() : error.context;
    const body = (await res?.json?.()) as { error?: unknown } | null;
    if (body && typeof body.error === 'string') code = body.error;
  } catch {
    // Non-JSON error body
  }
  return { status, code };
}

const deleteAccountMessage = (error: unknown, code?: string | null) => {
  if (code === 'reauthentication_required') {
    return 'For your security, please sign in again (within the last 15 minutes) before permanently deleting your account.';
  }
  if (code === 'invalid_reauthentication') {
    return 'Verification failed. Please re-authenticate and try again.';
  }
  if (error instanceof FunctionsHttpError && error.context.status === 404) {
    return 'The delete-account function has not been deployed to your Supabase project yet. Deploy it with: supabase functions deploy delete-account';
  }
  return friendlyError(error);
};

function toNepalPhone(input: string) {
  const value = input.trim().replace(/[\s()-]/g, '');
  if (value.startsWith('+')) return value;
  if (value.startsWith('977')) return `+${value}`;
  if (value.startsWith('0')) return `+977${value.slice(1)}`;
  return `+977${value}`;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

async function readDevicePushStatus(): Promise<DevicePushStatus> {
  if (Platform.OS === 'web') return 'web';
  if (Platform.OS === 'android' && isRunningInExpoGo()) return 'expo-go';
  if (Platform.OS === 'android' && !Constants.expoConfig?.android?.googleServicesFile) return 'unconfigured';
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- dynamic require avoids crashing Android Expo Go (SDK 53+)
    const Notifications = require('expo-notifications') as typeof import('expo-notifications');
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unconfigured';
  }
}

function getAppVersionLabel(): string {
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const build = Platform.OS === 'ios'
    ? Constants.expoConfig?.ios?.buildNumber
    : Platform.OS === 'android'
      ? (Constants.expoConfig?.android?.versionCode != null ? String(Constants.expoConfig.android.versionCode) : undefined)
      : undefined;
  const platform = Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : 'Web';
  return `Nepal Sport League · v${version}${build ? ` (${build})` : ''} · ${platform}`;
}

function useSettingsStyles() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.backgroundDeep },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
    headerBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { color: colors.text, fontSize: 20, fontWeight: 'bold' },
    content: { padding: 16, paddingBottom: 40 },
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.warningSoft,
      borderWidth: 1,
      borderColor: colors.warning,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 14,
    },
    bannerText: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 16 },
    bannerAction: { color: colors.accent, fontSize: 12, fontWeight: '700' },
    guestCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.accentSoft,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 14,
      marginBottom: 16,
    },
    guestBtn: {
      backgroundColor: colors.accent,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 8,
    },
    guestBtnText: { color: colors.onPrimary, fontSize: 12, fontWeight: '700' },
    sectionTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold', marginTop: 18, marginBottom: 8 },
    groupCard: { backgroundColor: colors.surfaceMuted, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 4 },
    verifiedPhones: { paddingVertical: 10, gap: 6 },
    verifiedPhonesList: { flexGrow: 0 },
    phoneBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    statusPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
    statusPillText: { fontSize: 10, fontWeight: '700' },
    itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 12 },
    itemCopy: { flex: 1, minWidth: 0 },
    labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    itemLabel: { color: colors.text, fontSize: 14, fontWeight: 'bold' },
    itemSubText: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
    divider: { height: 1, backgroundColor: colors.divider },
    switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 12 },
    switchTextContainer: { flex: 1, paddingRight: 4 },
    switchTitle: { color: colors.text, fontSize: 14, fontWeight: 'bold' },
    switchSub: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
    switchRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    langContainer: { flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: 8, padding: 4 },
    langTab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 6 },
    activeLangTab: { backgroundColor: colors.surfaceActive },
    langText: { color: colors.textMuted, fontSize: 13, fontWeight: 'bold' },
    activeLangText: { color: colors.text },
    logoutBtn: { backgroundColor: colors.surfaceMuted, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 24, borderWidth: 1, borderColor: colors.border },
    logoutText: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
    deleteBtn: { backgroundColor: colors.surfaceMuted, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 10, borderWidth: 1, borderColor: colors.dangerBorder },
    deleteText: { color: colors.dangerText, fontWeight: 'bold', fontSize: 14 },
    versionText: { color: colors.textPlaceholder, fontSize: 11, textAlign: 'center', marginTop: 24 },
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    modalBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.65)' },
    modalCard: { backgroundColor: colors.surfaceMuted, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28, borderTopLeftRadius: 20, borderTopRightRadius: 20, width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center' },
    modalHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    modalTitle: commonStyles.headerTitle,
    modalLabel: { color: colors.textSecondary, fontSize: 13, marginTop: 8, marginBottom: 7 },
    inputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 8, paddingRight: 8 },
    input: { flex: 1, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 13, paddingVertical: 12, borderRadius: 8, fontSize: 15 },
    eyeBtn: { padding: 6 },
    modalHint: { color: colors.textMuted, fontSize: 12, marginTop: 8, lineHeight: 18 },
    modalMeta: { color: colors.textPlaceholder, fontSize: 11, marginBottom: 6 },
    modalActionsRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
    modalSecondaryBtn: {
      flex: 1,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 12,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalSecondaryText: { color: colors.text, fontSize: 13, fontWeight: '600' },
    resendBtn: { alignSelf: 'flex-start', paddingVertical: 10 },
    resendText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
    modalSubmit: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 20, minHeight: 48 },
    modalSubmitText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 14 },
  }), [colors]);
  return { colors, styles };
}

export default function AppSettingsScreen() {
  const { language, setLanguage: setAppLanguage } = useLanguage();
  const { colors, styles } = useSettingsStyles();
  const navigation = useAppNavigation();

  const [settings, setSettings] = useState<SettingsState>(DEFAULT_SETTINGS);
  const [userId, setUserId] = useState<string | null>(null);
  const [currentEmail, setCurrentEmail] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [currentPhone, setCurrentPhone] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [verifiedPhones, setVerifiedPhones] = useState<VerifiedPhone[]>([]);
  const [areaLabel, setAreaLabel] = useState('');
  const [blockedCount, setBlockedCount] = useState<number | null>(null);
  const [pushStatus, setPushStatus] = useState<DevicePushStatus>('checking');

  const [accountModal, setAccountModal] = useState<AccountModal>(null);
  const [emailInput, setEmailInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [pendingPhone, setPendingPhone] = useState('');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [deleteOtp, setDeleteOtp] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [reauthCode, setReauthCode] = useState('');
  const [passwordReauthPending, setPasswordReauthPending] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [showExportPassword, setShowExportPassword] = useState(false);
  const [exportOtp, setExportOtp] = useState('');
  const [exportOtpSent, setExportOtpSent] = useState(false);

  const [savingKey, setSavingKey] = useState<SettingsKey | 'language' | null>(null);
  const [working, setWorking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);
  const hasLoadedOnce = useRef(false);

  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );

  const loadSettings = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else if (!hasLoadedOnce.current) setLoading(true);
    setLoadError(null);

    void readDevicePushStatus().then(setPushStatus);

    try {
      const localValue = await AsyncStorage.getItem(SETTINGS_KEY);
      const localParsed = localValue ? (JSON.parse(localValue) as Partial<SettingsState>) : null;
      if (localParsed) {
        setSettings({ ...DEFAULT_SETTINGS, ...localParsed });
      }

      if (!isSupabaseConfigured) {
        setUserId(null);
        setLoadError(tx('Backend connection is not configured; showing local preferences only.', 'ब्याकएन्ड जडान छैन; स्थानीय सेटिङ मात्र देखाइँदैछ।'));
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError && authError.name !== 'AuthSessionMissingError') throw authError;
      const user = authData.user;
      if (!user) {
        setUserId(null);
        setCurrentEmail('');
        setEmailVerified(false);
        setCurrentPhone('');
        setPhoneVerified(false);
        setVerifiedPhones([]);
        setAreaLabel('');
        setBlockedCount(null);
        return;
      }

      setUserId(user.id);
      setCurrentEmail(user.email ?? '');
      setEmailVerified(Boolean(user.email_confirmed_at));
      setCurrentPhone(user.phone ?? '');
      setPhoneVerified(Boolean(user.phone_confirmed_at));

      const [settingsResult, profileResult, areaResult, phonesResult, blocksResult] = await Promise.all([
        supabase.from('user_settings').select('language, notify_push, notify_reminders, notify_team_requests, notify_chat').eq('user_id', user.id).maybeSingle(),
        supabase.from('profiles').select('is_public, discoverable, phone_verified').eq('id', user.id).maybeSingle(),
        supabase.from('profile_areas').select('area_label, show_area').eq('user_id', user.id).maybeSingle(),
        supabase.from('user_verified_phones').select('phone_e164, verified_at').eq('user_id', user.id).order('verified_at', { ascending: true }),
        supabase.rpc('list_my_blocks'),
      ]);

      const readError = settingsResult.error ?? profileResult.error ?? areaResult.error ?? phonesResult.error;
      if (readError) throw readError;

      const phones = phonesResult.data ?? [];
      setVerifiedPhones(phones);
      if (phones.length > 0 && !user.phone) {
        setCurrentPhone(phones[0].phone_e164);
      }
      setPhoneVerified(Boolean(user.phone_confirmed_at || profileResult.data?.phone_verified || phones.length > 0));
      setBlockedCount(!blocksResult.error && Array.isArray(blocksResult.data) ? blocksResult.data.length : null);

      const remoteSettings = settingsResult.data;
      const remoteProfile = profileResult.data;
      const remoteArea = areaResult.data;
      const merged: SettingsState = {
        ...DEFAULT_SETTINGS,
        ...(localParsed ?? {}),
        ...(remoteSettings ? {
          pushNotifs: remoteSettings.notify_push,
          matchReminders: remoteSettings.notify_reminders,
          teamRequests: remoteSettings.notify_team_requests,
          chatMessages: remoteSettings.notify_chat,
        } : {}),
        ...(remoteProfile ? {
          publicProfile: remoteProfile.is_public,
          appearInList: remoteProfile.discoverable,
        } : {}),
        ...(remoteArea ? { showArea: remoteArea.show_area } : {}),
      };
      setSettings(merged);
      setAreaLabel(remoteArea?.area_label ?? '');
      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    } catch (error) {
      void writeDiagnosticLog('settings.load', error);
      setLoadError(friendlyError(error));
    } finally {
      hasLoadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [tx]);

  useFocusEffect(useCallback(() => {
    void loadSettings(false);
  }, [loadSettings]));

  const closeAccountModal = () => {
    if (working) return;
    setAccountModal(null);
    setPhoneOtp('');
    setDeleteOtp('');
    setDeleteConfirmText('');
    setNewPassword('');
    setConfirmPassword('');
    setReauthCode('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordReauthPending(false);
    setExportPassword('');
    setShowExportPassword(false);
    setExportOtp('');
    setExportOtpSent(false);
  };

  const handleLanguageChange = async (next: Language) => {
    if (next === language || savingKey === 'language') return;
    setSavingKey('language');
    try {
      await setAppLanguage(next);
      showToast.success(
        next === 'ne' ? 'भाषा नेपालीमा परिवर्तन भयो।' : 'Language changed to English.',
        next === 'ne' ? 'भाषा अपडेट भयो' : 'Language updated',
      );
    } catch (error) {
      showToast.error(errorText(error), tx('Could not save language', 'भाषा सुरक्षित भएन'));
    } finally {
      setSavingKey(null);
    }
  };

  const saveSetting = async <K extends SettingsKey,>(key: K, value: SettingsState[K]) => {
    if (savingKey === key) return;

    if (key === 'showArea' && value === true && !areaLabel) {
      const goEdit = await showConfirm({
        title: tx('Add your area first', 'पहिले आफ्नो क्षेत्र थप्नुहोस्'),
        message: tx(
          'Add an area to your profile before showing it publicly.',
          'सार्वजनिक रूपमा देखाउनुअघि प्रोफाइलमा आफ्नो क्षेत्र थप्नुहोस्।',
        ),
        confirmText: tx('Edit Profile', 'प्रोफाइल सम्पादन'),
        cancelText: tx('Not now', 'अहिले होइन'),
      });
      if (goEdit) navigation.navigate('EditUserProfile');
      return;
    }

    const previous = settings;
    const next = { ...previous, [key]: value };
    setSettings(next);
    setSavingKey(key);
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => {});

    try {
      if (!userId || !isSupabaseConfigured) return;

      let error: { message: string } | null = null;
      const rpcParam = notificationRpcParams[key];
      if (rpcParam) {
        const result = await supabase.rpc('set_user_settings', { [rpcParam]: value });
        error = result.error;
      } else if (key === 'publicProfile' || key === 'appearInList') {
        const column = key === 'publicProfile' ? 'is_public' : 'discoverable';
        const result = await supabase.from('profiles').update({ [column]: value }).eq('id', userId);
        error = result.error;
      } else if (key === 'showArea') {
        const result = await supabase
          .from('profile_areas')
          .update({ show_area: value })
          .eq('user_id', userId)
          .select('user_id')
          .maybeSingle();
        error = result.error ?? (!result.data ? { message: tx('Add an area to your profile before changing this setting.', 'यो सेटिङ बदल्नुअघि प्रोफाइलमा क्षेत्र थप्नुहोस्।') } : null);
      }

      if (error) throw error;

      // When turning push notifications ON on native devices, ensure device permission/token is active.
      if (key === 'pushNotifs' && value === true && Platform.OS !== 'web') {
        void registerForPushNotificationsAsync().then(() => readDevicePushStatus().then(setPushStatus));
      }
    } catch (error) {
      setSettings(previous);
      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(previous)).catch(() => {});
      showToast.error(errorText(error), tx('Could not save setting', 'सेटिङ सुरक्षित भएन'));
    } finally {
      setSavingKey(null);
    }
  };

  const openAccountModal = (modal: Exclude<AccountModal, 'phone-otp' | null>) => {
    if (!userId) {
      navigation.navigate('Login');
      return;
    }
    setEmailInput(currentEmail);
    setPhoneInput(modal === 'phone' ? '' : currentPhone.replace(/^\+977/, ''));
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPhoneOtp('');
    setReauthCode('');
    setPasswordReauthPending(false);
    setAccountModal(modal);
  };

  const submitAccountChange = async () => {
    if (!userId || working) return;
    setWorking(true);
    try {
      if (accountModal === 'email') {
        const email = emailInput.trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(email)) {
          showToast.warn(tx('Enter a valid email address.', 'मान्य इमेल ठेगाना लेख्नुहोस्।'), tx('Check your email', 'इमेल जाँच गर्नुहोस्'));
          return;
        }
        if (email === currentEmail.toLowerCase()) {
          showToast.info(tx('That is already your current email address.', 'यो पहिले नै तपाईंको इमेल ठेगाना हो।'));
          return;
        }
        const { error } = await supabase.auth.updateUser({ email });
        if (error) throw error;
        setAccountModal(null);
        showToast.info(
          tx('A confirmation link was sent to verify your new email address.', 'इमेल बदल्नुअघि पुष्टि गर्ने लिङ्क पठाइएको छ।'),
          tx('Check your inbox', 'आफ्नो इनबक्स जाँच गर्नुहोस्'),
        );
      } else if (accountModal === 'phone') {
        const phone = toNepalPhone(phoneInput);
        if (!/^\+\d{8,15}$/.test(phone)) {
          showToast.warn(tx('Enter a valid phone number with country code.', 'देशको कोडसहित मान्य फोन नम्बर लेख्नुहोस्।'), tx('Check your number', 'फोन नम्बर जाँच गर्नुहोस्'));
          return;
        }
        const { error } = await supabase.auth.updateUser({ phone });
        if (error) throw error;
        setPendingPhone(phone);
        setPhoneOtp('');
        setAccountModal('phone-otp');
        showToast.info(tx(`Verification code sent to ${phone}.`, `${phone} मा पुष्टि कोड पठाइयो।`), tx('Code sent', 'कोड पठाइयो'));
      } else if (accountModal === 'phone-otp') {
        const token = phoneOtp.trim();
        if (!/^\d{6}$/.test(token)) {
          showToast.warn(tx('Enter the six-digit SMS code.', 'SMS मा आएको छ अङ्कको कोड लेख्नुहोस्।'), tx('Enter the code', 'कोड लेख्नुहोस्'));
          return;
        }
        const { error } = await supabase.auth.verifyOtp({ phone: pendingPhone, token, type: 'phone_change' });
        if (error) throw error;
        setCurrentPhone(pendingPhone);
        setPhoneVerified(true);
        setVerifiedPhones((phones) =>
          phones.some((item) => item.phone_e164 === pendingPhone)
            ? phones
            : [...phones, { phone_e164: pendingPhone, verified_at: new Date().toISOString() }],
        );
        setAccountModal(null);
        setPhoneOtp('');
        showToast.success(tx('Your mobile number is now verified.', 'तपाईंको फोन नम्बर पुष्टि भयो।'), tx('Number updated', 'फोन नम्बर बदलियो'));
      } else if (accountModal === 'password') {
        const passwordResult = passwordSchema.safeParse(newPassword);
        if (!passwordResult.success) {
          showToast.warn(
            passwordResult.error.issues[0]?.message ?? tx('Use at least 10 characters with upper and lower case letters and a number.', 'कम्तीमा १० अक्षर, ठूला-साना अक्षर र एउटा अंक प्रयोग गर्नुहोस्।'),
            tx('Check your password', 'पासवर्ड जाँच्नुहोस्'),
          );
          return;
        }
        if (newPassword !== confirmPassword) {
          showToast.warn(tx('Enter the same password in both fields.', 'दुवै ठाउँमा एउटै पासवर्ड लेख्नुहोस्।'), tx('Passwords do not match', 'पासवर्ड मिलेन'));
          return;
        }
        if (passwordReauthPending && !/^\d{6,8}$/.test(reauthCode)) {
          showToast.warn(tx('Enter the code sent to your verified email or phone.', 'पुष्टि गरिएको इमेल वा फोनमा आएको कोड लेख्नुहोस्।'), tx('Enter the security code', 'सुरक्षा कोड लेख्नुहोस्'));
          return;
        }
        const { error } = await supabase.auth.updateUser({
          password: newPassword,
          ...(passwordReauthPending ? { nonce: reauthCode } : {}),
        });
        if (error?.code === 'reauthentication_needed' && !passwordReauthPending) {
          const { error: reauthError } = await supabase.auth.reauthenticate();
          if (reauthError) throw reauthError;
          setPasswordReauthPending(true);
          showToast.info(
            tx('A security code was sent to your verified email or phone. Enter it below to finish changing your password.', 'पासवर्ड परिवर्तन पूरा गर्न सुरक्षा कोड यहाँ लेख्नुहोस्।'),
            tx('Verify it is you', 'आफ्नो पहिचान पुष्टि गर्नुहोस्'),
          );
          return;
        }
        if (error) throw error;
        setAccountModal(null);
        setPasswordReauthPending(false);
        setReauthCode('');
        setNewPassword('');
        setConfirmPassword('');
        showToast.success(tx('Your password was updated.', 'तपाईंको पासवर्ड अपडेट भयो।'), tx('Password changed', 'पासवर्ड बदलियो'));
      } else if (accountModal === 'delete-otp') {
        const token = deleteOtp.trim();
        if (!/^\d{6}$/.test(token)) {
          showToast.warn(tx('Enter the six-digit OTP code.', 'छ अङ्कको OTP कोड लेख्नुहोस्।'), tx('Enter the code', 'कोड लेख्नुहोस्'));
          return;
        }
        const isWhatsappAcct = /@nsl\.phone$/i.test(currentEmail);
        if (!isWhatsappAcct) {
          const { error: verifyErr } = await supabase.auth.verifyOtp({
            email: currentEmail,
            token,
            type: 'email',
          });
          if (verifyErr) {
            showToast.error(
              tx('The entered OTP code is incorrect or expired. Please check your email.', 'इमेलमा आएको कोड मिलेन वा म्याद सकियो। कृपया पुनः जाँच गर्नुहोस्।'),
              tx('Invalid code', 'अमान्य कोड'),
            );
            return;
          }
        }
        const { error: delErr } = await supabase.functions.invoke('delete-account', {
          body: isWhatsappAcct ? { otp: token } : {},
        });
        if (delErr) throw delErr;
        setAccountModal(null);
        setUserId(null);
        await signOutAndRedirect();
      } else if (accountModal === 'delete-confirm') {
        if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
          showToast.warn(tx('Type DELETE to permanently remove your account.', 'खाता मेटाउन DELETE लेख्नुहोस्।'), tx('Confirmation required', 'पुष्टि आवश्यक छ'));
          return;
        }
        const { error: delErr } = await supabase.functions.invoke('delete-account', { body: {} });
        if (delErr) throw delErr;
        setAccountModal(null);
        setUserId(null);
        await signOutAndRedirect();
      } else if (accountModal === 'export-reauth') {
        if (exportOtpSent) {
          const token = exportOtp.trim();
          if (!/^\d{6}$/.test(token)) {
            showToast.warn(tx('Enter the six-digit OTP code.', 'छ अङ्कको OTP कोड लेख्नुहोस्।'), tx('Enter the code', 'कोड लेख्नुहोस्'));
            return;
          }
          const isWhatsappAcct = /@nsl\.phone$/i.test(currentEmail);
          if (!isWhatsappAcct) {
            const { error: verifyErr } = await supabase.auth.verifyOtp({
              email: currentEmail,
              token,
              type: 'email',
            });
            if (verifyErr) {
              showToast.error(
                tx('The entered OTP code is incorrect or expired. Please check your email.', 'इमेलमा आएको कोड मिलेन वा म्याद सकियो। कृपया पुनः जाँच गर्नुहोस्।'),
                tx('Invalid code', 'अमान्य कोड'),
              );
              return;
            }
          }
          const succeeded = await exportData(undefined, isWhatsappAcct ? token : undefined);
          if (succeeded) {
            setAccountModal(null);
            setExportOtp('');
            setExportOtpSent(false);
          }
          return;
        }
        if (!exportPassword) {
          showToast.warn(tx('Enter your account password to confirm your identity.', 'पहिचान पुष्टि गर्न आफ्नो खाताको पासवर्ड लेख्नुहोस्।'), tx('Password required', 'पासवर्ड आवश्यक छ'));
          return;
        }
        const succeeded = await exportData(exportPassword);
        if (succeeded) {
          setAccountModal(null);
          setExportPassword('');
          setShowExportPassword(false);
        }
      }
    } catch (error) {
      const { code } = await readFunctionError(error);
      const msg = accountModal === 'delete-otp' || accountModal === 'delete-confirm'
        ? deleteAccountMessage(error, code)
        : errorText(error);
      showToast.error(msg, tx('Could not update account', 'खाता अपडेट भएन'));
    } finally {
      setWorking(false);
    }
  };

  const resendPhoneCode = async () => {
    setWorking(true);
    const { error } = await supabase.auth.resend({ type: 'phone_change', phone: pendingPhone });
    setWorking(false);
    if (error) showToast.error(errorText(error), tx('Could not resend code', 'कोड फेरि पठाउन सकिएन'));
    else showToast.success(tx('A new verification code was sent.', 'नयाँ पुष्टि कोड पठाइयो।'), tx('Code sent', 'कोड पठाइयो'));
  };

  const logOut = async () => {
    const ok = await showConfirm({
      title: tx('Log out?', 'लगआउट गर्ने?'),
      message: tx('You will need to sign in again to use your account.', 'खाता प्रयोग गर्न फेरि साइन इन गर्नुपर्नेछ।'),
      confirmText: tx('Log out', 'लगआउट'),
      destructive: true,
    });
    if (!ok) return;
    setUserId(null);
    void signOutAndRedirect();
  };

  const logOutAllDevices = async () => {
    const ok = await showConfirm({
      title: tx('Log out from all devices?', 'सबै डिभाइसबाट लगआउट गर्ने?'),
      message: tx('This will sign out every active session on all your phones and browsers.', 'यसले तपाईंको सबै फोन र ब्राउजरमा सक्रिय सत्रहरू बन्द गर्नेछ।'),
      confirmText: tx('Log out everywhere', 'सबैबाट लगआउट'),
      destructive: true,
    });
    if (!ok) return;
    setUserId(null);
    void signOutAllDevicesAndRedirect();
  };

  const exportData = async (reauthPassword?: string, reauthOtp?: string): Promise<boolean> => {
    if (!userId) {
      navigation.navigate('Login');
      return false;
    }
    setExporting(true);
    try {
      let exportJson: unknown = null;
      let allowRpcFallback = false;
      try {
        const invokeBody = reauthOtp
          ? { otp: reauthOtp }
          : reauthPassword
            ? { password: reauthPassword }
            : {};
        const { data, error } = await supabase.functions.invoke('export-account-data', {
          body: invokeBody,
        });
        if (!error && data) {
          exportJson = data;
        } else if (error) {
          const { status, code } = await readFunctionError(error);
          if (status === 403 && code === 'reauthentication_required') {
            setExportPassword('');
            setShowExportPassword(false);
            setExportOtp('');
            setExportOtpSent(false);
            setAccountModal('export-reauth');
            showToast.info(
              tx('Please confirm your identity to export your personal data.', 'व्यक्तिगत डाटा डाउनलोड गर्न कृपया आफ्नो पहिचान पुष्टि गर्नुहोस्।'),
              tx('Verify it is you', 'पहिचान पुष्टि गर्नुहोस्'),
            );
            return false;
          }
          if (status === 403 && code === 'invalid_reauthentication') {
            showToast.error(
              tx('That password did not match your account. Please try again.', 'पासवर्ड मिलेन। कृपया पुनः प्रयास गर्नुहोस्।'),
              tx('Verification failed', 'पुष्टि असफल'),
            );
            return false;
          }
          if (status === 401 || status === 403) {
            throw error;
          }
          allowRpcFallback = true;
        }
      } catch (invokeErr) {
        if (invokeErr instanceof FunctionsHttpError && (invokeErr.context?.status === 401 || invokeErr.context?.status === 403)) {
          throw invokeErr;
        }
        allowRpcFallback = true;
      }

      if (!exportJson) {
        if (allowRpcFallback) {
          throw new Error(tx('Account export service is temporarily unavailable. Please try again.', 'डाटा निर्यात सेवा अहिले उपलब्ध छैन। कृपया फेरि प्रयास गर्नुहोस्।'));
        }
        return false;
      }

      const jsonString = JSON.stringify(exportJson, null, 2);

      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nsl-export-${userId}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast.success(tx('Your data export JSON has been downloaded.', 'डाटा फाइल डाउनलोड गरियो।'), tx('Data export ready', 'डाटा डाउनलोड तयार भयो'));
      } else {
        try {
          await Share.share({
            title: 'Nepal Sport League Data Export',
            message: jsonString,
          });
        } catch {
          await Clipboard.setStringAsync(jsonString);
          showToast.success(tx('Your personal data was copied to your clipboard.', 'व्यक्तिगत विवरण क्लिपबोर्डमा प्रतिलिपि गरियो।'), tx('Data export ready', 'डाटा डाउनलोड तयार भयो'));
        }
      }
      return true;
    } catch (err) {
      showToast.error(friendlyError(err), tx('Could not export data', 'डाटा डाउनलोड गर्न सकिएन'));
      return false;
    } finally {
      setExporting(false);
    }
  };

  const sendWhatsappStepUpOtp = async (phoneE164: string) => {
    const response = await fetchWithTimeout(
      whatsappFunctionUrl('send-whatsapp-otp'),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
          Authorization: `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ''}`,
        },
        body: JSON.stringify({ phone: phoneE164 }),
      },
      30_000,
    );
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(typeof body?.error === 'string' ? body.error : tx('Could not send WhatsApp OTP.', 'WhatsApp OTP पठाउन सकिएन।'));
    }
  };

  const getSyntheticOrUserPhone = (): string => {
    if (currentPhone && /^\+9779\d{9}$/.test(currentPhone.trim())) return currentPhone.trim();
    if (/@nsl\.phone$/i.test(currentEmail)) {
      const digits = currentEmail.trim().replace(/@nsl\.phone$/i, '');
      if (/^9779\d{9}$/.test(digits)) return `+${digits}`;
    }
    return '';
  };

  const sendExportOtp = async () => {
    if (!currentEmail || working) return;
    setWorking(true);
    try {
      const isWhatsappAcct = /@nsl\.phone$/i.test(currentEmail);
      if (isWhatsappAcct) {
        const phone = getSyntheticOrUserPhone();
        if (!phone) throw new Error(tx('No verified WhatsApp phone number found for this account.', 'यस खातामा प्रमाणित WhatsApp नम्बर भेटिएन।'));
        await sendWhatsappStepUpOtp(phone);
        setExportOtp('');
        setExportOtpSent(true);
        showToast.info(
          tx(`A verification code has been sent via WhatsApp to ${phone}.`, `${phone} मा WhatsApp मार्फत ६ अंकको कोड पठाइएको छ।`),
          tx('OTP code sent', 'OTP कोड पठाइयो'),
        );
        return;
      }
      const { error } = await supabase.auth.signInWithOtp({
        email: currentEmail,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      setExportOtp('');
      setExportOtpSent(true);
      showToast.info(
        tx(`A verification code has been sent to ${currentEmail}.`, `${currentEmail} मा ६ अंकको कोड पठाइएको छ।`),
        tx('OTP code sent', 'OTP कोड पठाइयो'),
      );
    } catch (err) {
      showToast.error(errorText(err), tx('Could not send OTP', 'OTP पठाउन सकिएन'));
    } finally {
      setWorking(false);
    }
  };

  const deleteAccount = async () => {
    if (!userId) {
      navigation.navigate('Login');
      return;
    }
    if (!currentEmail) {
      setDeleteConfirmText('');
      setAccountModal('delete-confirm');
      return;
    }
    const isWhatsappAcct = /@nsl\.phone$/i.test(currentEmail);
    const whatsappPhone = isWhatsappAcct ? getSyntheticOrUserPhone() : '';
    const ok = await showConfirm({
      title: tx('Delete account?', 'खाता मेटाउने?'),
      message: isWhatsappAcct
        ? tx(
            `To delete your account, we will send a 6-digit OTP code via WhatsApp to ${whatsappPhone}.`,
            `खाता मेटाउन तपाईंको WhatsApp (${whatsappPhone}) मा ६ अंकको OTP कोड पठाइनेछ।`,
          )
        : tx(
            `To delete your account, we will send a 6-digit OTP code to your registered email (${currentEmail}).`,
            `खाता मेटाउन तपाईंको इमेल (${currentEmail}) मा ६ अंकको OTP कोड पठाइनेछ।`,
          ),
      confirmText: tx('Send OTP & Delete', 'OTP कोड पठाउनुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setWorking(true);
    try {
      if (isWhatsappAcct) {
        if (!whatsappPhone) throw new Error(tx('No verified WhatsApp phone number found for this account.', 'यस खातामा प्रमाणित WhatsApp नम्बर भेटिएन।'));
        await sendWhatsappStepUpOtp(whatsappPhone);
        setDeleteOtp('');
        setAccountModal('delete-otp');
        showToast.info(
          tx(`A verification code has been sent via WhatsApp to ${whatsappPhone}.`, `${whatsappPhone} मा WhatsApp मार्फत ६ अंकको कोड पठाइएको छ।`),
          tx('OTP code sent', 'OTP कोड पठाइयो'),
        );
        return;
      }
      const { error } = await supabase.auth.signInWithOtp({
        email: currentEmail,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      setDeleteOtp('');
      setAccountModal('delete-otp');
      showToast.info(
        tx(`A verification code has been sent to ${currentEmail}.`, `${currentEmail} मा ६ अंकको कोड पठाइएको छ।`),
        tx('OTP code sent', 'OTP कोड पठाइयो'),
      );
    } catch (otpErr) {
      showToast.error(errorText(otpErr), tx('Could not send OTP', 'OTP पठाउन सकिएन'));
    } finally {
      setWorking(false);
    }
  };

  const clearCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    try {
      clearQueryCache();
      showToast.success(tx('Temporary cached data has been cleared.', 'अस्थायी डाटा क्यास सफा गरियो।'), tx('Cache cleared', 'क्यास सफा गरियो'));
    } finally {
      setClearingCache(false);
    }
  };

  const openNotificationPermissions = async () => {
    if (Platform.OS === 'web') {
      showToast.info(
        tx('Browser push notifications require the iOS or Android app. Use the toggles above for in-app preferences.', 'पुस सूचना अनुमति iOS वा Android एपमा मात्र उपलब्ध छ।'),
        tx('Web preview', 'वेब प्रीभ्यू'),
      );
      return;
    }
    if (pushStatus === 'expo-go' || pushStatus === 'unconfigured') {
      showToast.info(
        tx('Push notifications require a production mobile build configured with Firebase/APNs.', 'पुस सूचनाका लागि Firebase/APNs सहितको mobile build आवश्यक छ।'),
        tx('Build configuration needed', 'बिल्ड सेटिङ आवश्यक'),
      );
      return;
    }
    try {
      const token = await registerForPushNotificationsAsync();
      const nextStatus = await readDevicePushStatus();
      setPushStatus(nextStatus);
      if (token || nextStatus === 'granted') {
        showToast.success(tx('Push notifications are active on this device.', 'यो डिभाइसमा पुस सूचना सक्रिय छ।'), tx('Notifications enabled', 'सूचना सक्षम भयो'));
        return;
      }
      const ok = await showConfirm({
        title: tx('Enable notifications', 'सूचना सक्षम गर्नुहोस्'),
        message: tx('Open device settings to allow notifications for NSL.', 'NSL को सूचना अनुमति दिन डिभाइस सेटिङ खोल्नुहोस्।'),
        confirmText: tx('Open Settings', 'सेटिङ खोल्नुहोस्'),
      });
      if (ok) void Linking.openSettings();
    } catch (err) {
      showToast.error(friendlyError(err), tx('Permissions', 'अनुमति'));
    }
  };

  const contactSupport = async () => {
    try {
      const supported = await Linking.canOpenURL(`mailto:${SUPPORT_EMAIL}`);
      if (supported) {
        await Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=NSL%20Support`);
        return;
      }
    } catch {
      // Fall back to clipboard
    }
    await Clipboard.setStringAsync(SUPPORT_EMAIL);
    showToast.success(`${SUPPORT_EMAIL} ${tx('copied to clipboard.', 'क्लिपबोर्डमा प्रतिलिपि गरियो।')}`, tx('Support email copied', 'सहयोग इमेल प्रतिलिपि गरियो'));
  };

  const pushStatusSubtitle = pushStatus === 'granted'
    ? tx('Active on this device', 'यो डिभाइसमा सक्रिय')
    : pushStatus === 'denied'
      ? tx('Disabled in device settings — tap to open', 'डिभाइस सेटिङमा बन्द छ — खोल्न ट्याप गर्नुहोस्')
      : pushStatus === 'web'
        ? tx('Requires the iOS or Android mobile app', 'iOS वा Android मोबाइल एपमा उपलब्ध')
        : pushStatus === 'expo-go' || pushStatus === 'unconfigured'
          ? tx('Available in configured mobile app builds', 'कन्फिगर गरिएको मोबाइल एप बिल्डमा उपलब्ध')
          : pushStatus === 'undetermined'
            ? tx('Tap to enable push notifications', 'पुस सूचना सक्षम गर्न ट्याप गर्नुहोस्')
            : tx('Checking device status...', 'डिभाइस स्थिति जाँच हुँदैछ...');

  const blockedSubtitle = blockedCount === null
    ? tx('Manage accounts you have blocked', 'ब्लक गरिएका खाताहरू व्यवस्थापन गर्नुहोस्')
    : blockedCount === 0
      ? tx('No blocked accounts', 'कुनै ब्लक गरिएको खाता छैन')
      : `${blockedCount} ${blockedCount === 1 ? tx('blocked account', 'ब्लक गरिएको खाता') : tx('blocked accounts', 'ब्लक गरिएका खाताहरू')}`;

  const settingModalTitle = accountModal === 'email'
    ? tx('Update email', 'इमेल अपडेट गर्नुहोस्')
    : accountModal === 'phone'
      ? tx('Update mobile number', 'मोबाइल नम्बर अपडेट गर्नुहोस्')
      : accountModal === 'phone-otp'
        ? tx('Verify mobile number', 'मोबाइल नम्बर पुष्टि गर्नुहोस्')
        : accountModal === 'export-reauth'
          ? tx('Verify to export data', 'डाटा डाउनलोड गर्न पुष्टि गर्नुहोस्')
          : accountModal === 'delete-otp' || accountModal === 'delete-confirm'
            ? tx('Confirm account deletion', 'खाता मेटाउन पुष्टि गर्नुहोस्')
            : tx('Change password', 'पासवर्ड बदल्नुहोस्');

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity style={styles.headerBtn} accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि')} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('Settings', 'सेटिङहरू')}</Text>
        <TouchableOpacity
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel={tx('Refresh settings', 'सेटिङ ताजा गर्नुहोस्')}
          onPress={() => void loadSettings(true)}
          disabled={refreshing}
        >
          {refreshing ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Ionicons name="refresh" size={20} color={colors.accent} />
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, screenColumn]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadSettings(true)} tintColor={colors.accent} />
        }
      >
        {loadError ? (
          <View style={styles.banner} accessibilityRole="alert">
            <Ionicons name="alert-circle-outline" size={18} color={colors.warning} />
            <Text style={styles.bannerText}>{loadError}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => void loadSettings(true)}>
              <Text style={styles.bannerAction}>{tx('Retry', 'फेरि')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {!loading && !userId ? (
          <View style={styles.guestCard}>
            <Ionicons name="person-circle-outline" size={28} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.itemLabel}>{tx('Not signed in', 'साइन इन गरिएको छैन')}</Text>
              <Text style={styles.itemSubText}>{tx('Sign in to sync settings across devices.', 'सबै डिभाइसमा सेटिङ सिङ्क गर्न साइन इन गर्नुहोस्।')}</Text>
            </View>
            <TouchableOpacity style={styles.guestBtn} accessibilityRole="button" onPress={() => navigation.navigate('Login')}>
              <Text style={styles.guestBtnText}>{tx('Sign in', 'साइन इन')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <ThemeSelector />

        <Text style={styles.sectionTitle}>{tx('Account', 'खाता')}</Text>
        <View style={styles.groupCard}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Update email', 'इमेल अपडेट गर्नुहोस्')} style={styles.itemRow} onPress={() => openAccountModal('email')}>
            <View style={styles.itemCopy}>
              <View style={styles.labelRow}>
                <Text style={styles.itemLabel}>{tx('Email', 'इमेल')}</Text>
                {userId && currentEmail ? (
                  <View style={[styles.statusPill, { backgroundColor: emailVerified ? colors.success + '20' : colors.warningAccent + '20' }]}>
                    <Text style={[styles.statusPillText, { color: emailVerified ? colors.success : colors.warningAccent }]}>
                      {emailVerified ? tx('Verified', 'पुष्टि भएको') : tx('Unverified', 'अप्रमाणित')}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.itemSubText} numberOfLines={1}>{currentEmail || tx('Tap to sign in', 'साइन इन गर्न ट्याप गर्नुहोस्')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textPlaceholder} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Update mobile number', 'मोबाइल नम्बर अपडेट गर्नुहोस्')} style={styles.itemRow} onPress={() => openAccountModal('phone')}>
            <View style={styles.itemCopy}>
              <View style={styles.labelRow}>
                <Text style={styles.itemLabel}>{tx('Mobile number', 'मोबाइल नम्बर')}</Text>
                {userId && currentPhone ? (
                  <View style={[styles.statusPill, { backgroundColor: phoneVerified ? colors.success + '20' : colors.warningAccent + '20' }]}>
                    <Text style={[styles.statusPillText, { color: phoneVerified ? colors.success : colors.warningAccent }]}>
                      {phoneVerified ? tx('Verified', 'पुष्टि भएको') : tx('Unverified', 'अप्रमाणित')}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.itemSubText} numberOfLines={1}>
                {currentPhone || tx('Add a mobile number', 'मोबाइल नम्बर थप्नुहोस्')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textPlaceholder} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <View style={styles.verifiedPhones}>
            <Text style={styles.itemLabel}>{tx('Verified numbers', 'पुष्टि भएका नम्बर')}</Text>
            <View style={styles.verifiedPhonesList}>
              {verifiedPhones.length === 0 ? (
                <Text style={styles.itemSubText}>{tx('No verified numbers yet', 'अहिलेसम्म कुनै पुष्टि भएको नम्बर छैन')}</Text>
              ) : (
                verifiedPhones.map((item) => {
                  const when = formatShortDate(item.verified_at);
                  return (
                    <View key={item.phone_e164} style={styles.phoneBadgeRow}>
                      <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                      <Text style={styles.itemSubText}>
                        {item.phone_e164}{when ? ` · ${when}` : ''}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>
          </View>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Edit profile', 'प्रोफाइल सम्पादन गर्नुहोस्')} style={styles.itemRow} onPress={() => navigation.navigate(userId ? 'EditUserProfile' : 'Login')}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Edit profile', 'प्रोफाइल सम्पादन गर्नुहोस्')}</Text>
              <Text style={styles.itemSubText}>{tx('Display name, bio, sports, and area', 'नाम, परिचय, खेल र क्षेत्र')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textPlaceholder} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Change password', 'पासवर्ड बदल्नुहोस्')} style={styles.itemRow} onPress={() => openAccountModal('password')}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Change password', 'पासवर्ड बदल्नुहोस्')}</Text>
              <Text style={styles.itemSubText}>{tx('Set a new account password', 'खाताको नयाँ पासवर्ड राख्नुहोस्')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textPlaceholder} />
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>{tx('Notifications', 'सूचनाहरू')}</Text>
        <View style={styles.groupCard}>
          <SettingSwitch title={tx('Push notifications', 'पुस सूचना')} subtitle={tx('Challenges, requests and results', 'चुनौती, अनुरोध र नतिजा')} value={settings.pushNotifs} saving={savingKey === 'pushNotifs'} disabled={loading || savingKey === 'pushNotifs'} onChange={(value) => void saveSetting('pushNotifs', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Match reminders', 'खेलको सम्झना')} subtitle={tx('24 hours and 2 hours before kick-off', 'खेल सुरु हुनुअघि २४ र २ घण्टामा')} value={settings.matchReminders} saving={savingKey === 'matchReminders'} disabled={loading || savingKey === 'matchReminders'} onChange={(value) => void saveSetting('matchReminders', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Team requests', 'टोलीका अनुरोध')} subtitle={tx('When someone asks to join your team', 'कसैले टोलीमा जोडिन अनुरोध गर्दा')} value={settings.teamRequests} saving={savingKey === 'teamRequests'} disabled={loading || savingKey === 'teamRequests'} onChange={(value) => void saveSetting('teamRequests', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Chat messages', 'च्याट सन्देश')} subtitle={tx('New messages from teams and captains', 'टोली र कप्तानका नयाँ सन्देश')} value={settings.chatMessages} saving={savingKey === 'chatMessages'} disabled={loading || savingKey === 'chatMessages'} onChange={(value) => void saveSetting('chatMessages', value)} />
        </View>

        <Text style={styles.sectionTitle}>{tx('Language', 'भाषा')}</Text>
        <View style={styles.langContainer}>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: language === 'en' }} style={[styles.langTab, language === 'en' && styles.activeLangTab]} disabled={savingKey === 'language'} onPress={() => void handleLanguageChange('en')}>
            <Text style={[styles.langText, language === 'en' && styles.activeLangText]}>English</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: language === 'ne' }} style={[styles.langTab, language === 'ne' && styles.activeLangTab]} disabled={savingKey === 'language'} onPress={() => void handleLanguageChange('ne')}>
            <Text style={[styles.langText, language === 'ne' && styles.activeLangText]}>नेपाली</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>{tx('Privacy', 'गोपनीयता')}</Text>
        <View style={styles.groupCard}>
          <SettingSwitch title={tx('Public profile', 'सार्वजनिक प्रोफाइल')} subtitle={tx('Anyone can see my profile and rating', 'सबैले मेरो प्रोफाइल र मूल्याङ्कन हेर्न सक्छन्')} value={settings.publicProfile} saving={savingKey === 'publicProfile'} disabled={loading || savingKey === 'publicProfile'} onChange={(value) => void saveSetting('publicProfile', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Show my area', 'मेरो क्षेत्र देखाउनुहोस्')} subtitle={areaLabel ? tx(`Show ${areaLabel} on my profile`, `प्रोफाइलमा ${areaLabel} देखाउनुहोस्`) : tx('Tap to add an area to your profile', 'प्रोफाइलमा क्षेत्र थप्न ट्याप गर्नुहोस्')} value={settings.showArea} saving={savingKey === 'showArea'} disabled={loading || savingKey === 'showArea'} onChange={(value) => void saveSetting('showArea', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Appear in players list', 'खेलाडी सूचीमा देखिनुहोस्')} subtitle={tx('Captains can find me and invite me', 'कप्तानहरूले मलाई भेटेर निम्तो दिन सक्छन्')} value={settings.appearInList} saving={savingKey === 'appearInList'} disabled={loading || savingKey === 'appearInList'} onChange={(value) => void saveSetting('appearInList', value)} />
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Blocked users', 'ब्लक गरिएका प्रयोगकर्ता')} style={styles.itemRow} onPress={() => navigation.navigate(userId ? 'BlockedUsers' : 'Login')}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Blocked users', 'ब्लक गरिएका प्रयोगकर्ता')}</Text>
              <Text style={styles.itemSubText}>{blockedSubtitle}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textPlaceholder} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Export personal data', 'व्यक्तिगत डाटा डाउनलोड')} accessibilityState={{ disabled: exporting, busy: exporting }} style={styles.itemRow} onPress={() => void exportData()} disabled={exporting}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Export personal data', 'व्यक्तिगत डाटा डाउनलोड')}</Text>
              <Text style={styles.itemSubText}>{tx('Download or share your full profile and records as JSON', 'आफ्नो प्रोफाइल, खेल इतिहास र रेकर्ड JSON को रूपमा प्राप्त गर्नुहोस्')}</Text>
            </View>
            {exporting ? <ActivityIndicator size="small" color={colors.accent} /> : <Ionicons name="download-outline" size={18} color={colors.accent} />}
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" style={styles.itemRow} onPress={() => setLegalDoc('privacy')}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Privacy Policy & Data Rights', 'गोपनीयता नीति र डाटा अधिकार')}</Text>
              <Text style={styles.itemSubText}>{tx('How NSL handles your data, deletion, and support', 'NSL ले तपाईंको डाटा कसरी सुरक्षित राख्छ')}</Text>
            </View>
            <Ionicons name="document-text-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" style={styles.itemRow} onPress={() => setLegalDoc('terms')}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Terms of Service', 'सेवाका सर्तहरू')}</Text>
              <Text style={styles.itemSubText}>{tx('Community conduct, teams, clubs & tournaments', 'समुदाय नियम, टिम, क्लब र प्रतियोगिता')}</Text>
            </View>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>{tx('Device & Support', 'डिभाइस र सहयोग')}</Text>
        <View style={styles.groupCard}>
          <TouchableOpacity accessibilityRole="button" style={styles.itemRow} onPress={() => void openNotificationPermissions()}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Notification permissions', 'सूचना अनुमति')}</Text>
              <Text style={styles.itemSubText}>{pushStatusSubtitle}</Text>
            </View>
            <Ionicons
              name={pushStatus === 'granted' ? 'checkmark-circle-outline' : 'notifications-outline'}
              size={18}
              color={pushStatus === 'granted' ? colors.success : colors.accent}
            />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" style={styles.itemRow} onPress={() => void clearCache()} disabled={clearingCache}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Clear local cache', 'स्थानीय क्यास सफा गर्नुहोस्')}</Text>
              <Text style={styles.itemSubText}>{tx('Free temporary cached data', 'अस्थायी क्यास डाटा खाली गर्नुहोस्')}</Text>
            </View>
            {clearingCache ? <ActivityIndicator size="small" color={colors.accent} /> : <Ionicons name="trash-bin-outline" size={18} color={colors.accent} />}
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" style={styles.itemRow} onPress={() => void contactSupport()}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Help & Support', 'सहयोग र समर्थन')}</Text>
              <Text style={styles.itemSubText}>{SUPPORT_EMAIL}</Text>
            </View>
            <Ionicons name="mail-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
        </View>

        {userId ? (
          <>
            <TouchableOpacity accessibilityRole="button" style={styles.logoutBtn} onPress={() => void logOut()} disabled={working}>
              <Text style={styles.logoutText}>{tx('Log out', 'लगआउट')}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={[styles.logoutBtn, { marginTop: 10 }]} onPress={() => void logOutAllDevices()} disabled={working}>
              <Text style={styles.logoutText}>{tx('Log out from all devices', 'सबै डिभाइसबाट लगआउट')}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.deleteBtn} onPress={() => void deleteAccount()} disabled={working}>
              <Text style={styles.deleteText}>{tx('Delete account', 'खाता मेटाउनुहोस्')}</Text>
            </TouchableOpacity>
          </>
        ) : null}

        <Text style={styles.versionText}>{getAppVersionLabel()}</Text>
      </ScrollView>

      <Modal visible={accountModal !== null} transparent animationType="slide" onRequestClose={closeAccountModal}>
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={closeAccountModal} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeading}>
              <Text style={styles.modalTitle}>{settingModalTitle}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Close', 'बन्द गर्नुहोस्')} onPress={closeAccountModal} disabled={working}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {accountModal === 'email' ? <>
              <Text style={styles.modalLabel}>{tx('New email address', 'नयाँ इमेल ठेगाना')}</Text>
              <TextInput
                style={styles.input}
                value={emailInput}
                onChangeText={setEmailInput}
                placeholder="you@example.com"
                placeholderTextColor={colors.textPlaceholder}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                returnKeyType="done"
                onSubmitEditing={() => void submitAccountChange()}
              />
              <Text style={styles.modalHint}>{tx('A confirmation link will be sent to verify the new address.', 'नयाँ ठेगानामा पुष्टि गर्ने लिङ्क पठाइनेछ।')}</Text>
            </> : null}

            {accountModal === 'phone' ? <>
              <Text style={styles.modalLabel}>{tx('Mobile number', 'मोबाइल नम्बर')}</Text>
              <TextInput
                style={styles.input}
                value={phoneInput}
                onChangeText={setPhoneInput}
                placeholder="98XXXXXXXX"
                placeholderTextColor={colors.textPlaceholder}
                keyboardType="phone-pad"
                maxLength={16}
                returnKeyType="done"
                onSubmitEditing={() => void submitAccountChange()}
              />
              <Text style={styles.modalHint}>{tx('We will text a verification code to this number.', 'यो नम्बरमा SMS पुष्टि कोड पठाइनेछ।')}</Text>
            </> : null}

            {accountModal === 'phone-otp' ? <>
              <Text style={styles.modalLabel}>{tx(`Code sent to ${pendingPhone}`, `${pendingPhone} मा कोड पठाइयो`)}</Text>
              <TextInput
                style={styles.input}
                value={phoneOtp}
                onChangeText={(value) => setPhoneOtp(value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                placeholderTextColor={colors.textPlaceholder}
                keyboardType="number-pad"
                maxLength={6}
                returnKeyType="done"
                onSubmitEditing={() => void submitAccountChange()}
              />
              <TouchableOpacity style={styles.resendBtn} onPress={() => void resendPhoneCode()} disabled={working}>
                <Text style={styles.resendText}>{tx('Resend code', 'कोड फेरि पठाउनुहोस्')}</Text>
              </TouchableOpacity>
            </> : null}

            {accountModal === 'password' ? <>
              {passwordReauthPending ? <>
                <Text style={styles.modalLabel}>{tx('Security code', 'सुरक्षा कोड')}</Text>
                <TextInput
                  style={styles.input}
                  value={reauthCode}
                  onChangeText={(value) => setReauthCode(value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="123456"
                  placeholderTextColor={colors.textPlaceholder}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                />
                <Text style={styles.modalHint}>{tx('Enter the code sent to your verified email or phone.', 'पुष्टि गरिएको इमेल वा फोनमा आएको कोड लेख्नुहोस्।')}</Text>
              </> : null}
              <Text style={styles.modalLabel}>{tx('New password', 'नयाँ पासवर्ड')}</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={styles.input}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder={tx('10+ characters, upper/lowercase and a number', '१०+ अक्षर, ठूला-साना अक्षर र अंक')}
                  placeholderTextColor={colors.textPlaceholder}
                  secureTextEntry={!showNewPassword}
                  autoComplete="new-password"
                />
                <TouchableOpacity style={styles.eyeBtn} accessibilityRole="button" accessibilityLabel={showNewPassword ? tx('Hide password', 'पासवर्ड लुकाउनुहोस्') : tx('Show password', 'पासवर्ड देखाउनुहोस्')} onPress={() => setShowNewPassword((s) => !s)}>
                  <Ionicons name={showNewPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
              <Text style={styles.modalLabel}>{tx('Confirm password', 'पासवर्ड पुष्टि गर्नुहोस्')}</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder={tx('Enter it again', 'फेरि लेख्नुहोस्')}
                  placeholderTextColor={colors.textPlaceholder}
                  secureTextEntry={!showConfirmPassword}
                  autoComplete="new-password"
                  returnKeyType="done"
                  onSubmitEditing={() => void submitAccountChange()}
                />
                <TouchableOpacity style={styles.eyeBtn} accessibilityRole="button" accessibilityLabel={showConfirmPassword ? tx('Hide password', 'पासवर्ड लुकाउनुहोस्') : tx('Show password', 'पासवर्ड देखाउनुहोस्')} onPress={() => setShowConfirmPassword((s) => !s)}>
                  <Ionicons name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
            </> : null}

            {accountModal === 'delete-otp' ? <>
              <Text style={styles.modalLabel}>{tx(`Enter OTP sent to ${currentEmail}`, `${currentEmail} मा आएको OTP कोड लेख्नुहोस्`)}</Text>
              <TextInput
                style={styles.input}
                value={deleteOtp}
                onChangeText={(value) => setDeleteOtp(value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                placeholderTextColor={colors.textPlaceholder}
                keyboardType="number-pad"
                maxLength={6}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={() => void submitAccountChange()}
              />
              <Text style={styles.modalHint}>{tx('Enter the 6-digit verification code to confirm permanent account deletion.', 'खाता स्थायी रूपमा मेटाउन ६ अंकको पुष्टि कोड प्रविष्ट गर्नुहोस्।')}</Text>
              <TouchableOpacity
                style={styles.resendBtn}
                disabled={working || !currentEmail}
                onPress={async () => {
                  setWorking(true);
                  try {
                    const { error } = await supabase.auth.signInWithOtp({
                      email: currentEmail,
                      options: { shouldCreateUser: false },
                    });
                    if (error) throw error;
                    showToast.success(tx(`A new verification code was sent to ${currentEmail}.`, `${currentEmail} मा नयाँ पुष्टि कोड पठाइयो।`), tx('Code sent', 'कोड पठाइयो'));
                  } catch (err) {
                    showToast.error(errorText(err), tx('Could not resend code', 'कोड फेरि पठाउन सकिएन'));
                  } finally {
                    setWorking(false);
                  }
                }}
              >
                <Text style={styles.resendText}>{tx('Resend code', 'कोड फेरि पठाउनुहोस्')}</Text>
              </TouchableOpacity>
            </> : null}

            {accountModal === 'export-reauth' ? <>
              {exportOtpSent ? <>
                <Text style={styles.modalLabel}>{tx(`Enter OTP sent to ${currentEmail}`, `${currentEmail} मा आएको OTP कोड लेख्नुहोस्`)}</Text>
                <TextInput
                  style={styles.input}
                  value={exportOtp}
                  onChangeText={(value) => setExportOtp(value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  placeholderTextColor={colors.textPlaceholder}
                  keyboardType="number-pad"
                  maxLength={6}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={() => void submitAccountChange()}
                />
                <Text style={styles.modalHint}>{tx('Enter the 6-digit verification code to download your account data.', 'आफ्नो खाताको डाटा डाउनलोड गर्न ६ अंकको पुष्टि कोड लेख्नुहोस्।')}</Text>
                <TouchableOpacity style={styles.resendBtn} disabled={working || !currentEmail} onPress={() => void sendExportOtp()}>
                  <Text style={styles.resendText}>{tx('Resend code', 'कोड फेरि पठाउनुहोस्')}</Text>
                </TouchableOpacity>
              </> : <>
                <Text style={styles.modalLabel}>{tx('Account password', 'खाताको पासवर्ड')}</Text>
                <View style={styles.inputWrap}>
                  <TextInput
                    style={styles.input}
                    value={exportPassword}
                    onChangeText={setExportPassword}
                    placeholder={tx('Enter your password', 'आफ्नो पासवर्ड लेख्नुहोस्')}
                    placeholderTextColor={colors.textPlaceholder}
                    secureTextEntry={!showExportPassword}
                    autoComplete="current-password"
                    returnKeyType="done"
                    onSubmitEditing={() => void submitAccountChange()}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    accessibilityRole="button"
                    accessibilityLabel={showExportPassword ? tx('Hide password', 'पासवर्ड लुकाउनुहोस्') : tx('Show password', 'पासवर्ड देखाउनुहोस्')}
                    onPress={() => setShowExportPassword((s) => !s)}
                  >
                    <Ionicons name={showExportPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.modalHint}>
                  {tx(
                    'For your protection, exporting your personal data requires a recent sign-in or password confirmation.',
                    'तपाईंको सुरक्षाका लागि व्यक्तिगत डाटा डाउनलोड गर्न हालैको साइन इन वा पासवर्ड पुष्टि आवश्यक छ।',
                  )}
                </Text>
                {currentEmail ? (
                  <TouchableOpacity style={styles.resendBtn} disabled={working} onPress={() => void sendExportOtp()}>
                    <Text style={styles.resendText}>{tx('Verify with email OTP instead', 'बदलामा इमेल OTP बाट पुष्टि गर्नुहोस्')}</Text>
                  </TouchableOpacity>
                ) : null}
              </>}
            </> : null}

            {accountModal === 'delete-confirm' ? <>
              <Text style={styles.modalLabel}>{tx('Type DELETE to confirm', 'पुष्टि गर्न DELETE लेख्नुहोस्')}</Text>
              <TextInput
                style={styles.input}
                value={deleteConfirmText}
                onChangeText={setDeleteConfirmText}
                placeholder="DELETE"
                placeholderTextColor={colors.textPlaceholder}
                autoCapitalize="characters"
                autoFocus
                returnKeyType="done"
                onSubmitEditing={() => void submitAccountChange()}
              />
              <Text style={styles.modalHint}>{tx('This permanently anonymizes your profile and removes your login access.', 'यसले तपाईंको प्रोफाइल स्थायी रूपमा हटाउँछ।')}</Text>
            </> : null}

            <TouchableOpacity
              style={[
                styles.modalSubmit,
                (accountModal === 'delete-otp' || accountModal === 'delete-confirm') && { backgroundColor: colors.danger },
              ]}
              onPress={() => void submitAccountChange()}
              disabled={working}
            >
              {working ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.modalSubmitText}>
                {accountModal === 'email' ? tx('Send confirmation', 'पुष्टि पठाउनुहोस्')
                  : accountModal === 'phone' ? tx('Send code', 'कोड पठाउनुहोस्')
                    : accountModal === 'phone-otp' ? tx('Verify number', 'नम्बर पुष्टि गर्नुहोस्')
                      : accountModal === 'export-reauth' ? tx('Verify & Export Data', 'पुष्टि गरी डाटा डाउनलोड गर्नुहोस्')
                        : accountModal === 'delete-otp' || accountModal === 'delete-confirm' ? tx('Confirm & Delete Account', 'खाता स्थायी रूपमा मेटाउनुहोस्')
                          : tx('Update password', 'पासवर्ड अपडेट गर्नुहोस्')}
              </Text>}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={legalDoc !== null} transparent animationType="slide" onRequestClose={() => setLegalDoc(null)}>
        <View style={styles.modalRoot}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setLegalDoc(null)} />
          <View style={[styles.modalCard, { maxHeight: '80%' }]}>
            <View style={styles.modalHeading}>
              <Text style={styles.modalTitle}>
                {legalDoc === 'privacy'
                  ? tx('Privacy Policy & Data Rights', 'गोपनीयता नीति र डाटा अधिकार')
                  : tx('Terms of Service', 'सेवाका सर्तहरू')}
              </Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Close', 'बन्द गर्नुहोस्')} onPress={() => setLegalDoc(null)}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalMeta}>{tx(`Last updated: ${LEGAL_UPDATED}`, `अन्तिम अद्यावधिक: ${LEGAL_UPDATED}`)}</Text>
            <ScrollView style={{ marginTop: 4 }}>
              <Text style={styles.modalHint}>
                {legalDoc === 'privacy'
                  ? tx(
                      `Nepal Sport League (NSL) collects only the profile, sports, verified phone, location area, and match/team activity data needed to run your sports community.\n\n• You can control profile visibility, area display, and discoverability anytime in Settings.\n• You can export your full JSON data or permanently delete/anonymize your account anytime from Settings.\n• Data is stored securely with row-level access controls.\n• Support & privacy requests: ${SUPPORT_EMAIL}`,
                      `नेपाल स्पोर्ट्स लिग (NSL) ले तपाईंको प्रोफाइल, खेल, प्रमाणित फोन, क्षेत्र र खेल/टिम गतिविधिका लागि आवश्यक जानकारी मात्र संकलन गर्छ।\n\n• तपाईं Settings बाट प्रोफाइल दृश्यता, क्षेत्र र खोजी नियन्त्रण गर्न सक्नुहुन्छ।\n• जुनसुकै बेला आफ्नो डाटा डाउनलोड गर्न वा खाता स्थायी रूपमा मेटाउन सक्नुहुन्छ।\n• सहयोग र गोपनीयता अनुरोध: ${SUPPORT_EMAIL}`,
                    )
                  : tx(
                      `By using Nepal Sport League (NSL), you agree to:\n\n• Provide accurate player, team, club, and tournament information.\n• Treat all athletes, coaches, referees, and organizers with respect.\n• Avoid spam invitations, fake match results, or impersonation of official sports clubs.\n• Violations may result in content removal or account suspension.\n• Questions: ${SUPPORT_EMAIL}`,
                      `नेपाल स्पोर्ट्स लिग (NSL) प्रयोग गर्दा तपाईं निम्न कुरामा सहमत हुनुहुन्छ:\n\n• खेलाडी, टिम, क्लब र प्रतियोगिताको सही जानकारी राख्ने।\n• सबै खेलाडी, प्रशिक्षक, रेफ्री र आयोजकलाई सम्मान गर्ने।\n• नक्कली खेल नतिजा, स्प्याम निमन्त्रणा वा आधिकारिक क्लबको नक्कल नगर्ने।\n• नियम उल्लंघन गरेमा सामग्री हटाउन वा खाता निलम्बन गर्न सकिनेछ।`,
                    )}
              </Text>
              <View style={styles.modalActionsRow}>
                <TouchableOpacity style={styles.modalSecondaryBtn} onPress={() => void contactSupport()}>
                  <Text style={styles.modalSecondaryText}>{tx('Email Support', 'इमेल सहयोग')}</Text>
                </TouchableOpacity>
                {legalDoc === 'privacy' && userId ? (
                  <TouchableOpacity
                    style={styles.modalSecondaryBtn}
                    onPress={() => {
                      setLegalDoc(null);
                      void exportData();
                    }}
                  >
                    <Text style={styles.modalSecondaryText}>{tx('Export My Data', 'डाटा डाउनलोड')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function SettingSwitch({
  title,
  subtitle,
  value,
  saving,
  disabled,
  onChange,
}: {
  title: string;
  subtitle: string;
  value: boolean;
  saving?: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const { colors, styles } = useSettingsStyles();
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchTextContainer}>
        <Text style={styles.switchTitle}>{title}</Text>
        <Text style={styles.switchSub}>{subtitle}</Text>
      </View>
      <View style={styles.switchRight}>
        {saving ? <ActivityIndicator size="small" color={colors.accent} /> : null}
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={onChange}
          trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
          thumbColor={colors.background}
        />
      </View>
    </View>
  );
}
