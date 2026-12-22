import { useAppNavigation } from '@/hooks/use-app-navigation';
import { layout, screenColumn } from '@/lib/responsive';
import { supabase } from '@/lib/supabase';
import { signOutAllDevicesAndRedirect, signOutAndRedirect } from '@/lib/sign-out';
import { friendlyError } from '@/lib/errors';
import { useLanguage, setActiveLanguage, type Language } from '@/lib/i18n';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { clearQueryCache } from '@/lib/query-cache';
import { registerForPushNotificationsAsync } from '@/lib/push-notifications';
import { passwordSchema } from '@/lib/schemas';
import { duplicatePhoneMessage, isDuplicatePhoneError } from '@/lib/auth-errors';
import { FunctionsHttpError } from '@supabase/supabase-js';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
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
import { Skeleton, SkeletonBlock } from '@/components/shimmer';
import { showToast, showConfirm } from '@/components/ui';

type SettingsState = {
  pushNotifs: boolean;
  matchReminders: boolean;
  teamRequests: boolean;
  chatMessages: boolean;
  language: Language;
  publicProfile: boolean;
  showArea: boolean;
  appearInList: boolean;
};
type SettingsKey = keyof SettingsState;
type AccountModal = 'email' | 'phone' | 'phone-otp' | 'password' | 'delete-otp' | 'delete-confirm' | null;
type VerifiedPhone = { phone_e164: string; verified_at: string };

const SETTINGS_KEY = 'nsl:app-settings:v1';
const DEFAULT_SETTINGS: SettingsState = {
  pushNotifs: true,
  matchReminders: true,
  teamRequests: true,
  chatMessages: true,
  language: 'en',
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

const deleteAccountMessage = (error: unknown) => {
  if (error instanceof FunctionsHttpError && error.context.status === 404) {
    return 'The delete-account function has not been deployed to your Supabase project yet. Deploy it from the project folder with: supabase functions deploy delete-account';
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

function useSettingsStyles() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.backgroundDeep },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { color: colors.text, fontSize: 20, fontWeight: 'bold' },
  content: { padding: 16, paddingBottom: 32 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold', marginTop: 18, marginBottom: 8 },
  groupCard: { backgroundColor: colors.surfaceMuted, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 4 },
  verifiedPhones: { paddingVertical: 10, gap: 4 },
  verifiedPhonesList: { flexGrow: 0 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 12 },
  itemCopy: { flex: 1, minWidth: 0 },
  itemLabel: { color: colors.text, fontSize: 14, fontWeight: 'bold' },
  itemSubText: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.divider },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 12 },
  switchTextContainer: { flex: 1, paddingRight: 4 },
  switchTitle: { color: colors.text, fontSize: 14, fontWeight: 'bold' },
  switchSub: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  langContainer: { flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: 8, padding: 4 },
  langTab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 6 },
  activeLangTab: { backgroundColor: colors.surfaceActive },
  langText: { color: colors.textMuted, fontSize: 13, fontWeight: 'bold' },
  activeLangText: { color: colors.text },
  logoutBtn: { backgroundColor: colors.surfaceMuted, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 24, borderWidth: 1, borderColor: colors.border },
  logoutText: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
  deleteBtn: { backgroundColor: colors.surfaceMuted, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 10, borderWidth: 1, borderColor: colors.dangerBorder },
  deleteText: { color: colors.dangerText, fontWeight: 'bold', fontSize: 14 },
  activity: { marginTop: 12 },
  versionText: { color: colors.textPlaceholder, fontSize: 11, textAlign: 'center', marginTop: 24 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.65)' },
  modalCard: { backgroundColor: colors.surfaceMuted, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28, borderTopLeftRadius: 20, borderTopRightRadius: 20, width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center' },
  modalHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  modalTitle: commonStyles.headerTitle,
  modalLabel: { color: colors.textSecondary, fontSize: 13, marginTop: 8, marginBottom: 7 },
  input: { backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 13, paddingVertical: 12, borderRadius: 8, fontSize: 15 },
  modalHint: { color: colors.textMuted, fontSize: 12, marginTop: 8, lineHeight: 17 },
  resendBtn: { alignSelf: 'flex-start', paddingVertical: 10 },
  resendText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  modalSubmit: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 20, minHeight: 48 },
  modalSubmitText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 14 },
}), [colors]);
  return { colors, styles };
}

export default function AppSettingsScreen() {
  const { setLanguage: setAppLanguage } = useLanguage();
  const { colors, styles } = useSettingsStyles();

  const navigation = useAppNavigation();
  const [settings, setSettings] = useState<SettingsState>(DEFAULT_SETTINGS);
  const [userId, setUserId] = useState<string | null>(null);
  const [currentEmail, setCurrentEmail] = useState('');
  const [currentPhone, setCurrentPhone] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [verifiedPhones, setVerifiedPhones] = useState<VerifiedPhone[]>([]);
  const [areaLabel, setAreaLabel] = useState('');
  const [accountModal, setAccountModal] = useState<AccountModal>(null);
  const [emailInput, setEmailInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [pendingPhone, setPendingPhone] = useState('');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [deleteOtp, setDeleteOtp] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [reauthCode, setReauthCode] = useState('');
  const [passwordReauthPending, setPasswordReauthPending] = useState(false);
  const [working, setWorking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);
  const language = settings.language;
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

  const loadSettings = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const localValue = await AsyncStorage.getItem(SETTINGS_KEY);
      if (localValue) {
        const parsed = JSON.parse(localValue) as Partial<SettingsState>;
        setSettings({ ...DEFAULT_SETTINGS, ...parsed });
      }

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;
      if (!user) return;

      setUserId(user.id);
      setCurrentEmail(user.email ?? '');
      setCurrentPhone(user.phone ?? '');
      setPhoneVerified(Boolean(user.phone_confirmed_at));

      const [settingsResult, profileResult, areaResult, phonesResult] = await Promise.all([
        supabase.from('user_settings').select('language, notify_push, notify_reminders, notify_team_requests, notify_chat').eq('user_id', user.id).maybeSingle(),
        supabase.from('profiles').select('is_public, discoverable').eq('id', user.id).maybeSingle(),
        supabase.from('profile_areas').select('area_label, show_area').eq('user_id', user.id).maybeSingle(),
        supabase.from('user_verified_phones').select('phone_e164, verified_at').eq('user_id', user.id).order('verified_at', { ascending: true }),
      ]);
      const readError = settingsResult.error ?? profileResult.error ?? areaResult.error ?? phonesResult.error;
      if (readError) throw readError;
      setVerifiedPhones(phonesResult.data ?? []);

      const remoteSettings = settingsResult.data;
      const remoteProfile = profileResult.data;
      const remoteArea = areaResult.data;
      const merged: SettingsState = {
        ...DEFAULT_SETTINGS,
        ...(localValue ? JSON.parse(localValue) as Partial<SettingsState> : {}),
        ...(remoteSettings ? {
          language: remoteSettings.language as Language,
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
      setActiveLanguage(merged.language);
      setAreaLabel(remoteArea?.area_label ?? '');
      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    } catch (error) {
      void writeDiagnosticLog('settings.load', error);
      // Local settings remain usable if the account or network is unavailable.
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadSettings(false);
    });
    return () => {
      active = false;
    };
  }, [loadSettings]);

  const saveSetting = async <K extends SettingsKey,>(key: K, value: SettingsState[K]) => {
    if (key === 'showArea' && value === true && !areaLabel) {
      showToast.warn(
        tx('Add an area to your profile before showing it publicly.', 'सार्वजनिक रूपमा देखाउनुअघि प्रोफाइलमा क्षेत्र थप्नुहोस्।'),
        tx('Add your area first', 'पहिले आफ्नो क्षेत्र थप्नुहोस्'),
      );
      return;
    }

    const previous = settings;
    const next = { ...previous, [key]: value };
    setSettings(next);
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));

    if (key === 'language') {
      try {
        await setAppLanguage(value as Language);
        if (userId) {
          const { error: langErr } = await supabase.rpc('set_user_settings', { p_language: value as Language });
          if (langErr) void writeDiagnosticLog('settings.language', langErr);
        }
      } catch (error) {
        setSettings(previous);
        await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(previous));
        showToast.error(errorText(error), tx('Could not save setting', 'सेटिङ सुरक्षित भएन'));
      }
      return;
    }

    if (!userId) return;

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
      const result = await supabase.from('profile_areas').update({ show_area: value }).eq('user_id', userId).select('user_id').maybeSingle();
      error = result.error ?? (!result.data ? { message: 'Add an area to your profile before changing this setting.' } : null);
    }

    if (error) {
      setSettings(previous);
      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(previous));
      showToast.error(errorText(error), tx('Could not save setting', 'सेटिङ सुरक्षित भएन'));
    }
  };

  const openAccountModal = (modal: Exclude<AccountModal, 'phone-otp' | null>) => {
    if (!userId) {
      showToast.info(tx('Sign in to update your account details.', 'खाता विवरण बदल्न साइन इन गर्नुहोस्।'), tx('Sign in required', 'साइन इन आवश्यक छ'));
      return;
    }
    setEmailInput(currentEmail);
    setPhoneInput(modal === 'phone' ? '' : currentPhone.replace(/^\+977/, ''));
    setNewPassword('');
    setConfirmPassword('');
    setPhoneOtp('');
    setReauthCode('');
    setPasswordReauthPending(false);
    setAccountModal(modal);
  };

  const submitAccountChange = async () => {
    if (!userId) return;
    setWorking(true);
    try {
      if (accountModal === 'email') {
        const email = emailInput.trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(email)) {
          showToast.warn(tx('Enter a valid email address.', 'मान्य इमेल ठेगाना लेख्नुहोस्।'), tx('Check your email', 'इमेल जाँच गर्नुहोस्'));
          return;
        }
        const { error } = await supabase.auth.updateUser({ email });
        if (error) throw error;
        setAccountModal(null);
        showToast.info(tx('Supabase sent a confirmation link before changing your email.', 'इमेल बदल्नुअघि Supabase ले पुष्टि गर्ने लिङ्क पठाएको छ।'), tx('Check your inbox', 'आफ्नो इनबक्स जाँच गर्नुहोस्'));
      } else if (accountModal === 'phone') {
        const phone = toNepalPhone(phoneInput);
        if (!/^\+\d{8,15}$/.test(phone)) {
          showToast.warn(tx('Enter a valid phone number with country code.', 'देशको कोडसहित मान्य फोन नम्बर लेख्नुहोस्।'), tx('Check your number', 'फोन नम्बर जाँच गर्नुहोस्'));
          return;
        }
        const { error } = await supabase.auth.updateUser({ phone });
        if (error) throw error;
        setPendingPhone(phone);
        setAccountModal('phone-otp');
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
        setVerifiedPhones((phones) => phones.some((item) => item.phone_e164 === pendingPhone)
          ? phones
          : [...phones, { phone_e164: pendingPhone, verified_at: new Date().toISOString() }]);
        setAccountModal(null);
        showToast.success(tx('Your mobile number is now verified.', 'तपाईंको फोन नम्बर पुष्टि भयो।'), tx('Number updated', 'फोन नम्बर बदलियो'));
      } else if (accountModal === 'password') {
        const passwordResult = passwordSchema.safeParse(newPassword);
        if (!passwordResult.success) {
          showToast.warn(passwordResult.error.issues[0]?.message ?? tx('Use at least 10 characters with upper and lower case letters and a number.', 'कम्तीमा १० अक्षर, ठूला-साना अक्षर र एउटा अंक प्रयोग गर्नुहोस्।'), tx('Check your password', 'पासवर्ड जाँच्नुहोस्'));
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
          showToast.info(tx('Supabase sent a security code to your verified email or phone. Enter it here to finish changing your password.', 'पासवर्ड परिवर्तन पूरा गर्न पुष्टि गरिएको इमेल वा फोनमा आएको सुरक्षा कोड यहाँ लेख्नुहोस्।'), tx('Verify it is you', 'आफ्नो पहिचान पुष्टि गर्नुहोस्'));
          return;
        }
        if (error) throw error;
        setAccountModal(null);
        setPasswordReauthPending(false);
        setReauthCode('');
        showToast.success(tx('Your password was updated.', 'तपाईंको पासवर्ड अपडेट भयो।'), tx('Password changed', 'पासवर्ड बदलियो'));
      } else if (accountModal === 'delete-otp') {
        const token = deleteOtp.trim();
        if (!/^\d{6}$/.test(token)) {
          showToast.warn(tx('Enter the six-digit OTP code sent to your email.', 'इमेलमा आएको छ अङ्कको कोड लेख्नुहोस्।'), tx('Enter the code', 'कोड लेख्नुहोस्'));
          return;
        }
        const { error: verifyErr } = await supabase.auth.verifyOtp({
          email: currentEmail,
          token,
          type: 'email',
        });
        if (verifyErr) {
          showToast.error(
            tx('The entered OTP code is incorrect or expired. Please check your email.', 'इमेलमा आएको कोड मिलेन वा म्याद सकियो। कृपया पुनः जाँच गर्नुहोस्।'),
            tx('Invalid code', 'अमान्य कोड')
          );
          return;
        }
        const { error: delErr } = await supabase.functions.invoke('delete-account', { body: {} });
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
      }
    } catch (error) {
      const msg = accountModal === 'delete-otp' || accountModal === 'delete-confirm' ? deleteAccountMessage(error) : errorText(error);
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

  const exportData = async () => {
    setExporting(true);
    try {
      let exportJson: any = null;
      try {
        const { data, error } = await supabase.functions.invoke('export-account-data');
        if (!error && data) exportJson = data;
      } catch {
        // Fall back to direct RPC
      }

      if (!exportJson) {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('export_my_account_data');
        if (rpcErr) throw rpcErr;
        exportJson = rpcData;
      }

      const jsonString = JSON.stringify(exportJson, null, 2);

      // On Web platform: trigger browser file download
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nsl-export-${userId ?? 'data'}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } else {
        // Mobile platform: copy to clipboard
        await Clipboard.setStringAsync(jsonString);
      }

      showToast.success(
        Platform.OS === 'web'
          ? tx('Your data export JSON has been downloaded to your browser.', 'डाटा फाइल डाउनलोड गरियो।')
          : tx('Your personal data has been compiled and copied to your clipboard. You can paste it into any text editor.', 'व्यक्तिगत विवरण क्लिपबोर्डमा प्रतिलिपि गरियो।'),
        tx('Data export ready', 'डाटा डाउनलोड तयार भयो'),
      );
    } catch (err) {
      showToast.error(friendlyError(err), tx('Could not export data', 'डाटा डाउनलोड गर्न सकिएन'));
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    if (!userId) {
      showToast.info(tx('Sign in to manage your account.', 'खाता व्यवस्थापन गर्न साइन इन गर्नुहोस्।'), tx('Sign in required', 'साइन इन आवश्यक छ'));
      return;
    }
    if (!currentEmail) {
      setDeleteConfirmText('');
      setAccountModal('delete-confirm');
      return;
    }
    const ok = await showConfirm({
      title: tx('Delete account?', 'खाता मेटाउने?'),
      message: tx(
        `To delete your account, we will send a 6-digit OTP code to your registered email (${currentEmail}). You must enter this code to confirm deletion.`,
        `खाता मेटाउन तपाईंको इमेल (${currentEmail}) मा ६ अंकको OTP कोड पठाइनेछ। खाता मेटाउन उक्त कोड प्रविष्ट गर्नुपर्नेछ।`
      ),
      confirmText: tx('Send OTP & Delete', 'OTP कोड पठाउनुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setWorking(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: currentEmail,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      setDeleteOtp('');
      setAccountModal('delete-otp');
      showToast.info(
        tx(
          `A verification code has been sent to ${currentEmail}. Enter it below to confirm deletion.`,
          `${currentEmail} मा ६ अंकको कोड पठाइएको छ। पुष्टि गर्न यहाँ लेख्नुहोस्।`
        ),
        tx('OTP code sent', 'OTP कोड पठाइयो')
      );
    } catch (otpErr) {
      showToast.error(errorText(otpErr), tx('Could not send OTP', 'OTP पठाउन सकिएन'));
    } finally {
      setWorking(false);
    }
  };

  const clearCache = async () => {
    clearQueryCache();
    showToast.success(tx('Temporary in-memory data cache has been cleared.', 'अस्थायी डाटा क्यास सफा गरियो।'), tx('Cache cleared', 'क्यास सफा गरियो'));
  };

  const openNotificationPermissions = async () => {
    try {
      const token = await registerForPushNotificationsAsync();
      if (token) {
        showToast.success(tx('Push notifications are active on this device.', 'यो डिभाइसमा पुस सूचना सक्रिय छ।'), tx('Notifications enabled', 'सूचना सक्षम भयो'));
        return;
      }
      if (Platform.OS !== 'web') {
        const ok = await showConfirm({
          title: tx('Enable notifications', 'सूचना सक्षम गर्नुहोस्'),
          message: tx('Open device settings to allow notifications for NSL.', 'NSL को सूचना अनुमति दिन डिभाइस सेटिङ खोल्नुहोस्।'),
          confirmText: tx('Open Settings', 'सेटिङ खोल्नुहोस्'),
        });
        if (ok) void Linking.openSettings();
      }
    } catch (err) {
      showToast.error(friendlyError(err), tx('Permissions', 'अनुमति'));
    }
  };

  const contactSupport = async () => {
    const email = 'support@nepalsportleague.com';
    try {
      const supported = await Linking.canOpenURL(`mailto:${email}`);
      if (supported) {
        await Linking.openURL(`mailto:${email}?subject=NSL%20Support`);
        return;
      }
    } catch {
      // Fall back to clipboard
    }
    await Clipboard.setStringAsync(email);
    showToast.success(`${email} ${tx('copied to clipboard.', 'क्लिपबोर्डमा प्रतिलिपि गरियो।')}`, tx('Support email copied', 'सहयोग इमेल प्रतिलिपि गरियो'));
  };

  const settingModalTitle = accountModal === 'email'
    ? tx('Update email', 'इमेल अपडेट गर्नुहोस्')
    : accountModal === 'phone'
      ? tx('Update mobile number', 'मोबाइल नम्बर अपडेट गर्नुहोस्')
      : accountModal === 'phone-otp'
        ? tx('Verify mobile number', 'मोबाइल नम्बर पुष्टि गर्नुहोस्')
        : accountModal === 'delete-otp' || accountModal === 'delete-confirm'
          ? tx('Confirm account deletion', 'खाता मेटाउन पुष्टि गर्नुहोस्')
          : tx('Change password', 'पासवर्ड बदल्नुहोस्');

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि')} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('Settings', 'सेटिङहरू')}</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, screenColumn]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadSettings(true)} tintColor={colors.accent} />
        }
      >
        <ThemeSelector />
        <Text style={styles.sectionTitle}>{tx('Account', 'खाता')}</Text>
        <View style={styles.groupCard}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Update email', 'इमेल अपडेट गर्नुहोस्')} style={styles.itemRow} onPress={() => openAccountModal('email')}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Email', 'इमेल')}</Text>
              <Text style={styles.itemSubText} numberOfLines={1}>{currentEmail || tx('Not signed in', 'साइन इन गरिएको छैन')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textPlaceholder} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Update mobile number', 'मोबाइल नम्बर अपडेट गर्नुहोस्')} style={styles.itemRow} onPress={() => openAccountModal('phone')}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Mobile number', 'मोबाइल नम्बर')}</Text>
              <Text style={styles.itemSubText} numberOfLines={1}>
                {currentPhone || tx('Add a mobile number', 'मोबाइल नम्बर थप्नुहोस्')}{currentPhone && phoneVerified ? ` · ${tx('Verified', 'पुष्टि भएको')}` : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textPlaceholder} />
          </TouchableOpacity>
          <View style={styles.verifiedPhones}>
            <Text style={styles.itemLabel}>{tx('Verified numbers', 'पुष्टि भएका नम्बर')}</Text>
            <FlatList
              data={verifiedPhones}
              keyExtractor={(item) => item.phone_e164}
              scrollEnabled={false}
              style={styles.verifiedPhonesList}
              renderItem={({ item }) => (
                <Text style={styles.itemSubText}>
                  {item.phone_e164} · {tx('Verified', 'पुष्टि भएको')}
                </Text>
              )}
              ListEmptyComponent={<Text style={styles.itemSubText}>{tx('No verified numbers yet', 'अहिलेसम्म कुनै पुष्टि भएको नम्बर छैन')}</Text>}
            />
          </View>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Edit profile', 'प्रोफाइल सम्पादन गर्नुहोस्')} style={styles.itemRow} onPress={() => navigation.navigate('EditUserProfile')}>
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
          <SettingSwitch title={tx('Push notifications', 'पुस सूचना')} subtitle={tx('Challenges, requests and results', 'चुनौती, अनुरोध र नतिजा')} value={settings.pushNotifs} disabled={loading} onChange={(value) => void saveSetting('pushNotifs', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Match reminders', 'खेलको सम्झना')} subtitle={tx('24 hours and 2 hours before kick-off', 'खेल सुरु हुनुअघि २४ र २ घण्टामा')} value={settings.matchReminders} disabled={loading} onChange={(value) => void saveSetting('matchReminders', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Team requests', 'टोलीका अनुरोध')} subtitle={tx('When someone asks to join your team', 'कसैले टोलीमा जोडिन अनुरोध गर्दा')} value={settings.teamRequests} disabled={loading} onChange={(value) => void saveSetting('teamRequests', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Chat messages', 'च्याट सन्देश')} subtitle={tx('New messages from teams and captains', 'टोली र कप्तानका नयाँ सन्देश')} value={settings.chatMessages} disabled={loading} onChange={(value) => void saveSetting('chatMessages', value)} />
        </View>

        <Text style={styles.sectionTitle}>{tx('Language', 'भाषा')}</Text>
        <View style={styles.langContainer}>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: language === 'en' }} style={[styles.langTab, language === 'en' && styles.activeLangTab]} onPress={() => void saveSetting('language', 'en')}>
            <Text style={[styles.langText, language === 'en' && styles.activeLangText]}>English</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: language === 'ne' }} style={[styles.langTab, language === 'ne' && styles.activeLangTab]} onPress={() => void saveSetting('language', 'ne')}>
            <Text style={[styles.langText, language === 'ne' && styles.activeLangText]}>नेपाली</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>{tx('Privacy', 'गोपनीयता')}</Text>
        <View style={styles.groupCard}>
          <SettingSwitch title={tx('Public profile', 'सार्वजनिक प्रोफाइल')} subtitle={tx('Anyone can see my profile and rating', 'सबैले मेरो प्रोफाइल र मूल्याङ्कन हेर्न सक्छन्')} value={settings.publicProfile} disabled={loading} onChange={(value) => void saveSetting('publicProfile', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Show my area', 'मेरो क्षेत्र देखाउनुहोस्')} subtitle={areaLabel ? tx(`Show ${areaLabel} on my profile`, `प्रोफाइलमा ${areaLabel} देखाउनुहोस्`) : tx('Add an area to your profile first', 'पहिले प्रोफाइलमा क्षेत्र थप्नुहोस्')} value={settings.showArea} disabled={loading} onChange={(value) => void saveSetting('showArea', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Appear in players list', 'खेलाडी सूचीमा देखिनुहोस्')} subtitle={tx('Captains can find me and invite me', 'कप्तानहरूले मलाई भेटेर निम्तो दिन सक्छन्')} value={settings.appearInList} disabled={loading} onChange={(value) => void saveSetting('appearInList', value)} />
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Blocked users', 'ब्लक गरिएका प्रयोगकर्ता')} style={styles.itemRow} onPress={() => navigation.navigate('BlockedUsers')}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Blocked users', 'ब्लक गरिएका प्रयोगकर्ता')}</Text>
              <Text style={styles.itemSubText}>{tx('Manage accounts you have blocked', 'ब्लक गरिएका खाताहरू व्यवस्थापन गर्नुहोस्')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textPlaceholder} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Export personal data', 'व्यक्तिगत डाटा डाउनलोड')} accessibilityState={{ disabled: exporting, busy: exporting }} style={styles.itemRow} onPress={() => void exportData()} disabled={exporting}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Export personal data', 'व्यक्तिगत डाटा डाउनलोड')}</Text>
              <Text style={styles.itemSubText}>{tx('Download your full profile, match history, and records as JSON', 'आफ्नो प्रोफाइल, खेल इतिहास, र रेकर्ड डाउनलोड गर्नुहोस्')}</Text>
            </View>
            <Ionicons name={exporting ? 'hourglass-outline' : 'download-outline'} size={18} color={colors.accent} />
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
              <Text style={styles.itemSubText}>{tx('Check or enable device push notifications', 'डिभाइस पुस सूचना जाँच वा सक्षम गर्नुहोस्')}</Text>
            </View>
            <Ionicons name="notifications-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" style={styles.itemRow} onPress={() => void clearCache()}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Clear local cache', 'स्थानीय क्यास सफा गर्नुहोस्')}</Text>
              <Text style={styles.itemSubText}>{tx('Free temporary in-memory data', 'अस्थायी डाटा खाली गर्नुहोस्')}</Text>
            </View>
            <Ionicons name="trash-bin-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" style={styles.itemRow} onPress={() => void contactSupport()}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Help & Support', 'सहयोग र समर्थन')}</Text>
              <Text style={styles.itemSubText}>support@nepalsportleague.com</Text>
            </View>
            <Ionicons name="mail-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.logoutBtn} onPress={() => void logOut()} disabled={working}>
          <Text style={styles.logoutText}>{tx('Log out', 'लगआउट')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.logoutBtn, { marginTop: 10 }]} onPress={() => void logOutAllDevices()} disabled={working}>
          <Text style={styles.logoutText}>{tx('Log out from all devices', 'सबै डिभाइसबाट लगआउट')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.deleteBtn} onPress={() => void deleteAccount()} disabled={working}>
          <Text style={styles.deleteText}>{tx('Delete account', 'खाता मेटाउनुहोस्')}</Text>
        </TouchableOpacity>
        {working || loading ? <Skeleton><SkeletonBlock width={22} height={22} radius={11} /></Skeleton> : null}
        <Text style={styles.versionText}>Nepal Sport League · version 1.0</Text>
      </ScrollView>

      <Modal visible={accountModal !== null} transparent animationType="slide" onRequestClose={() => setAccountModal(null)}>
        <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setAccountModal(null)} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeading}>
              <Text style={styles.modalTitle}>{settingModalTitle}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Close', 'बन्द गर्नुहोस्')} onPress={() => setAccountModal(null)}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {accountModal === 'email' ? <>
              <Text style={styles.modalLabel}>{tx('New email address', 'नयाँ इमेल ठेगाना')}</Text>
              <TextInput style={styles.input} value={emailInput} onChangeText={setEmailInput} placeholder="you@example.com" placeholderTextColor={colors.textPlaceholder} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
              <Text style={styles.modalHint}>{tx('A confirmation link will be sent to the new address.', 'नयाँ ठेगानामा पुष्टि गर्ने लिङ्क पठाइनेछ।')}</Text>
            </> : null}

            {accountModal === 'phone' ? <>
              <Text style={styles.modalLabel}>{tx('Mobile number', 'मोबाइल नम्बर')}</Text>
              <TextInput style={styles.input} value={phoneInput} onChangeText={setPhoneInput} placeholder="98XXXXXXXX" placeholderTextColor={colors.textPlaceholder} keyboardType="phone-pad" maxLength={16} />
              <Text style={styles.modalHint}>{tx('We will text a verification code to this number.', 'यो नम्बरमा SMS पुष्टि कोड पठाइनेछ।')}</Text>
            </> : null}

            {accountModal === 'phone-otp' ? <>
              <Text style={styles.modalLabel}>{tx(`Code sent to ${pendingPhone}`, `${pendingPhone} मा कोड पठाइयो`)}</Text>
              <TextInput style={styles.input} value={phoneOtp} onChangeText={(value) => setPhoneOtp(value.replace(/\D/g, '').slice(0, 6))} placeholder="123456" placeholderTextColor={colors.textPlaceholder} keyboardType="number-pad" maxLength={6} />
              <TouchableOpacity style={styles.resendBtn} onPress={() => void resendPhoneCode()} disabled={working}>
                <Text style={styles.resendText}>{tx('Resend code', 'कोड फेरि पठाउनुहोस्')}</Text>
              </TouchableOpacity>
            </> : null}

            {accountModal === 'password' ? <>
              {passwordReauthPending ? <>
                <Text style={styles.modalLabel}>{tx('Security code', 'सुरक्षा कोड')}</Text>
                <TextInput style={styles.input} value={reauthCode} onChangeText={(value) => setReauthCode(value.replace(/\D/g, '').slice(0, 8))} placeholder="123456" placeholderTextColor={colors.textPlaceholder} keyboardType="number-pad" autoComplete="one-time-code" />
                <Text style={styles.modalHint}>{tx('Enter the code Supabase sent to your verified email or phone.', 'पुष्टि गरिएको इमेल वा फोनमा आएको कोड लेख्नुहोस्।')}</Text>
              </> : null}
              <Text style={styles.modalLabel}>{tx('New password', 'नयाँ पासवर्ड')}</Text>
              <TextInput style={styles.input} value={newPassword} onChangeText={setNewPassword} placeholder={tx('10+ characters, upper/lowercase and a number', '१०+ अक्षर, ठूला-साना अक्षर र अंक')} placeholderTextColor={colors.textPlaceholder} secureTextEntry autoComplete="new-password" />
              <Text style={styles.modalLabel}>{tx('Confirm password', 'पासवर्ड पुष्टि गर्नुहोस्')}</Text>
              <TextInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} placeholder={tx('Enter it again', 'फेरि लेख्नुहोस्')} placeholderTextColor={colors.textPlaceholder} secureTextEntry autoComplete="new-password" />
            </> : null}

            {accountModal === 'delete-otp' ? <>
              <Text style={styles.modalLabel}>{tx(`Enter OTP sent to ${currentEmail}`, `${currentEmail} मा आएको OTP कोड लेख्नुहोस्`)}</Text>
              <TextInput style={styles.input} value={deleteOtp} onChangeText={(value) => setDeleteOtp(value.replace(/\D/g, '').slice(0, 6))} placeholder="123456" placeholderTextColor={colors.textPlaceholder} keyboardType="number-pad" maxLength={6} autoFocus />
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

            {accountModal === 'delete-confirm' ? <>
              <Text style={styles.modalLabel}>{tx('Type DELETE to confirm', 'पुष्टि गर्न DELETE लेख्नुहोस्')}</Text>
              <TextInput style={styles.input} value={deleteConfirmText} onChangeText={setDeleteConfirmText} placeholder="DELETE" placeholderTextColor={colors.textPlaceholder} autoCapitalize="characters" autoFocus />
              <Text style={styles.modalHint}>{tx('This permanently anonymizes your profile and removes your login access.', 'यसले तपाईंको प्रोफाइल स्थायी रूपमा हटाउँछ।')}</Text>
            </> : null}

            <TouchableOpacity
              style={[
                styles.modalSubmit,
                (accountModal === 'delete-otp' || accountModal === 'delete-confirm') && { backgroundColor: colors.danger }
              ]}
              onPress={() => void submitAccountChange()}
              disabled={working}
            >
              {working ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.modalSubmitText}>
                {accountModal === 'email' ? tx('Send confirmation', 'पुष्टि पठाउनुहोस्')
                  : accountModal === 'phone' ? tx('Send code', 'कोड पठाउनुहोस्')
                    : accountModal === 'phone-otp' ? tx('Verify number', 'नम्बर पुष्टि गर्नुहोस्')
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
                  ? tx('Privacy Policy & Support', 'गोपनीयता नीति र सहयोग')
                  : tx('Terms of Service', 'सेवाका सर्तहरू')}
              </Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Close', 'बन्द गर्नुहोस्')} onPress={() => setLegalDoc(null)}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ marginTop: 8 }}>
              <Text style={styles.modalHint}>
                {legalDoc === 'privacy'
                  ? tx(
                      'Nepal Sport League (NSL) collects only the profile, sports, verified phone, and match/team activity data needed to run your sports community.\n\n• You can toggle profile visibility, area display, and discoverability anytime in App Settings.\n• You can export your full JSON data or permanently delete/anonymize your account anytime from App Settings.\n• Support: support@nepalsportleague.com',
                      'नेपाल स्पोर्ट्स लिग (NSL) ले तपाईंको प्रोफाइल, खेल, प्रमाणित फोन र खेल/टिम गतिविधिका लागि आवश्यक जानकारी मात्र संकलन गर्छ।\n\n• तपाईं App Settings बाट प्रोफाइल दृश्यता, क्षेत्र र खोजी नियन्त्रण गर्न सक्नुहुन्छ।\n• जुनसुकै बेला आफ्नो डाटा डाउनलोड गर्न वा खाता स्थायी रूपमा मेटाउन सक्नुहुन्छ।\n• सहयोग: support@nepalsportleague.com',
                    )
                  : tx(
                      'By using Nepal Sport League (NSL), you agree to:\n\n• Provide accurate player, team, club, and tournament information.\n• Treat all athletes, coaches, referees, and organizers with respect.\n• Avoid spam invitations, fake match results, or impersonation of official sports clubs.\n• Violations may result in content removal or account suspension.',
                      'नेपाल स्पोर्ट्स लिग (NSL) प्रयोग गर्दा तपाईं निम्न कुरामा सहमत हुनुहुन्छ:\n\n• खेलाडी, टिम, क्लब र प्रतियोगिताको सही जानकारी राख्ने।\n• सबै खेलाडी, प्रशिक्षक, रेफ्री र आयोजकलाई सम्मान गर्ने।\n• नक्कली खेल नतिजा, स्प्याम निमन्त्रणा वा आधिकारिक क्लबको नक्कल नगर्ने।',
                    )}
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function SettingSwitch({ title, subtitle, value, disabled, onChange }: { title: string; subtitle: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  const { colors, styles } = useSettingsStyles();
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchTextContainer}>
        <Text style={styles.switchTitle}>{title}</Text>
        <Text style={styles.switchSub}>{subtitle}</Text>
      </View>
      <Switch value={value} disabled={disabled} onValueChange={onChange} trackColor={{ false: colors.surfaceAlt, true: colors.accent }} thumbColor={colors.background} />
    </View>
  );
}

