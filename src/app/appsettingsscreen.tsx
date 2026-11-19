import { useAppNavigation } from '@/hooks/use-app-navigation';
import { layout, screenColumn } from '@/lib/responsive';
import { supabase } from '@/lib/supabase';
import { signOutAndRedirect } from '@/lib/sign-out';
import { friendlyError } from '@/lib/errors';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { passwordSchema } from '@/lib/schemas';
import { duplicatePhoneMessage, isDuplicatePhoneError } from '@/lib/auth-errors';
import { FunctionsHttpError } from '@supabase/supabase-js';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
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

type Language = 'en' | 'ne';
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
type AccountModal = 'email' | 'phone' | 'phone-otp' | 'password' | 'delete-otp' | null;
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

const notificationColumns: Partial<Record<SettingsKey, string>> = {
  pushNotifs: 'notify_push',
  matchReminders: 'notify_reminders',
  teamRequests: 'notify_team_requests',
  chatMessages: 'notify_chat',
  language: 'language',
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
  modalSubmitText: { color: colors.background, fontWeight: 'bold', fontSize: 14 },
}), [colors]);
  return { colors, styles };
}

export default function AppSettingsScreen() {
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
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [reauthCode, setReauthCode] = useState('');
  const [passwordReauthPending, setPasswordReauthPending] = useState(false);
  const [working, setWorking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const language = settings.language;
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      try {
        const localValue = await AsyncStorage.getItem(SETTINGS_KEY);
        if (active && localValue) {
          const parsed = JSON.parse(localValue) as Partial<SettingsState>;
          setSettings({ ...DEFAULT_SETTINGS, ...parsed });
        }

        const { data: authData } = await supabase.auth.getUser();
        const user = authData.user;
        if (!active || !user) return;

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
        if (!active) return;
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
        setAreaLabel(remoteArea?.area_label ?? '');
        await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
      } catch (error) {
        void writeDiagnosticLog('settings.load', error);
        // Local settings remain usable if the account or network is unavailable.
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadSettings();
    return () => { active = false; };
  }, []);

  const saveSetting = async <K extends SettingsKey,>(key: K, value: SettingsState[K]) => {
    if (key === 'showArea' && value === true && !areaLabel) {
      Alert.alert(
        tx('Add your area first', 'पहिले आफ्नो क्षेत्र थप्नुहोस्'),
        tx('Add an area to your profile before showing it publicly.', 'सार्वजनिक रूपमा देखाउनुअघि प्रोफाइलमा क्षेत्र थप्नुहोस्।'),
      );
      return;
    }

    const previous = settings;
    const next = { ...previous, [key]: value };
    setSettings(next);
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    if (!userId) return;

    let error: { message: string } | null = null;
    const settingsColumn = notificationColumns[key];
    if (settingsColumn) {
      const result = await supabase.from('user_settings').update({ [settingsColumn]: value }).eq('user_id', userId);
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
      Alert.alert(tx('Could not save setting', 'सेटिङ सुरक्षित भएन'), errorText(error));
    }
  };

  const openAccountModal = (modal: Exclude<AccountModal, 'phone-otp' | null>) => {
    if (!userId) {
      Alert.alert(tx('Sign in required', 'साइन इन आवश्यक छ'), tx('Sign in to update your account details.', 'खाता विवरण बदल्न साइन इन गर्नुहोस्।'));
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
          Alert.alert(tx('Check your email', 'इमेल जाँच गर्नुहोस्'), tx('Enter a valid email address.', 'मान्य इमेल ठेगाना लेख्नुहोस्।'));
          return;
        }
        const { error } = await supabase.auth.updateUser({ email });
        if (error) throw error;
        setAccountModal(null);
        Alert.alert(tx('Check your inbox', 'आफ्नो इनबक्स जाँच गर्नुहोस्'), tx('Supabase sent a confirmation link before changing your email.', 'इमेल बदल्नुअघि Supabase ले पुष्टि गर्ने लिङ्क पठाएको छ।'));
      } else if (accountModal === 'phone') {
        const phone = toNepalPhone(phoneInput);
        if (!/^\+\d{8,15}$/.test(phone)) {
          Alert.alert(tx('Check your number', 'फोन नम्बर जाँच गर्नुहोस्'), tx('Enter a valid phone number with country code.', 'देशको कोडसहित मान्य फोन नम्बर लेख्नुहोस्।'));
          return;
        }
        const { error } = await supabase.auth.updateUser({ phone });
        if (error) throw error;
        setPendingPhone(phone);
        setAccountModal('phone-otp');
      } else if (accountModal === 'phone-otp') {
        const token = phoneOtp.trim();
        if (!/^\d{6}$/.test(token)) {
          Alert.alert(tx('Enter the code', 'कोड लेख्नुहोस्'), tx('Enter the six-digit SMS code.', 'SMS मा आएको छ अङ्कको कोड लेख्नुहोस्।'));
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
        Alert.alert(tx('Number updated', 'फोन नम्बर बदलियो'), tx('Your mobile number is now verified.', 'तपाईंको फोन नम्बर पुष्टि भयो।'));
      } else if (accountModal === 'password') {
        const passwordResult = passwordSchema.safeParse(newPassword);
        if (!passwordResult.success) {
          Alert.alert(tx('Check your password', 'पासवर्ड जाँच्नुहोस्'), passwordResult.error.issues[0]?.message ?? tx('Use at least 10 characters with upper and lower case letters and a number.', 'कम्तीमा १० अक्षर, ठूला-साना अक्षर र एउटा अंक प्रयोग गर्नुहोस्।'));
          return;
        }
        if (newPassword !== confirmPassword) {
          Alert.alert(tx('Passwords do not match', 'पासवर्ड मिलेन'), tx('Enter the same password in both fields.', 'दुवै ठाउँमा एउटै पासवर्ड लेख्नुहोस्।'));
          return;
        }
        if (passwordReauthPending && !/^\d{6,8}$/.test(reauthCode)) {
          Alert.alert(tx('Enter the security code', 'सुरक्षा कोड लेख्नुहोस्'), tx('Enter the code sent to your verified email or phone.', 'पुष्टि गरिएको इमेल वा फोनमा आएको कोड लेख्नुहोस्।'));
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
          Alert.alert(tx('Verify it is you', 'आफ्नो पहिचान पुष्टि गर्नुहोस्'), tx('Supabase sent a security code to your verified email or phone. Enter it here to finish changing your password.', 'पासवर्ड परिवर्तन पूरा गर्न पुष्टि गरिएको इमेल वा फोनमा आएको सुरक्षा कोड यहाँ लेख्नुहोस्।'));
          return;
        }
        if (error) throw error;
        setAccountModal(null);
        setPasswordReauthPending(false);
        setReauthCode('');
        Alert.alert(tx('Password changed', 'पासवर्ड बदलियो'), tx('Your password was updated.', 'तपाईंको पासवर्ड अपडेट भयो।'));
      } else if (accountModal === 'delete-otp') {
        const token = deleteOtp.trim();
        if (!/^\d{6}$/.test(token)) {
          Alert.alert(tx('Enter the code', 'कोड लेख्नुहोस्'), tx('Enter the six-digit OTP code sent to your email.', 'इमेलमा आएको छ अङ्कको कोड लेख्नुहोस्।'));
          return;
        }
        const { error: verifyErr } = await supabase.auth.verifyOtp({
          email: currentEmail,
          token,
          type: 'email',
        });
        if (verifyErr) {
          Alert.alert(
            tx('Invalid code', 'अमान्य कोड'),
            tx('The entered OTP code is incorrect or expired. Please check your email.', 'इमेलमा आएको कोड मिलेन वा म्याद सकियो। कृपया पुनः जाँच गर्नुहोस्।')
          );
          return;
        }
        const { error: delErr } = await supabase.functions.invoke('delete-account', { body: {} });
        if (delErr) throw delErr;
        setAccountModal(null);
        setUserId(null);
        await signOutAndRedirect();
      }
    } catch (error) {
      Alert.alert(tx('Could not update account', 'खाता अपडेट भएन'), errorText(error));
    } finally {
      setWorking(false);
    }
  };

  const resendPhoneCode = async () => {
    setWorking(true);
    const { error } = await supabase.auth.resend({ type: 'phone_change', phone: pendingPhone });
    setWorking(false);
    if (error) Alert.alert(tx('Could not resend code', 'कोड फेरि पठाउन सकिएन'), errorText(error));
    else Alert.alert(tx('Code sent', 'कोड पठाइयो'), tx('A new verification code was sent.', 'नयाँ पुष्टि कोड पठाइयो।'));
  };

  const logOut = () => Alert.alert(
    tx('Log out?', 'लगआउट गर्ने?'),
    tx('You will need to sign in again to use your account.', 'खाता प्रयोग गर्न फेरि साइन इन गर्नुपर्नेछ।'),
    [
      { text: tx('Cancel', 'रद्द गर्नुहोस्'), style: 'cancel' },
      { text: tx('Log out', 'लगआउट'), style: 'destructive', onPress: () => {
        setUserId(null);
        void signOutAndRedirect();
      } },
    ],
  );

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

      Alert.alert(
        tx('Data export ready', 'डाटा डाउनलोड तयार भयो'),
        Platform.OS === 'web'
          ? tx('Your data export JSON has been downloaded to your browser.', 'डाटा फाइल डाउनलोड गरियो।')
          : tx('Your personal data has been compiled and copied to your clipboard. You can paste it into any text editor.', 'व्यक्तिगत विवरण क्लिपबोर्डमा प्रतिलिपि गरियो।'),
      );
    } catch (err) {
      Alert.alert(
        tx('Could not export data', 'डाटा डाउनलोड गर्न सकिएन'),
        friendlyError(err),
      );
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = () => {
    if (!userId || !currentEmail) {
      Alert.alert(tx('Sign in required', 'साइन इन आवश्यक छ'), tx('Sign in to manage your account.', 'खाता व्यवस्थापन गर्न साइन इन गर्नुहोस्।'));
      return;
    }
    Alert.alert(
      tx('Delete account?', 'खाता मेटाउने?'),
      tx(
        `To delete your account, we will send a 6-digit OTP code to your registered email (${currentEmail}). You must enter this code to confirm deletion.`,
        `खाता मेटाउन तपाईंको इमेल (${currentEmail}) मा ६ अंकको OTP कोड पठाइनेछ। खाता मेटाउन उक्त कोड प्रविष्ट गर्नुपर्नेछ।`
      ),
      [
        { text: tx('Cancel', 'रद्द गर्नुहोस्'), style: 'cancel' },
        {
          text: tx('Send OTP & Delete', 'OTP कोड पठाउनुहोस्'),
          style: 'destructive',
          onPress: async () => {
            setWorking(true);
            try {
              const { error } = await supabase.auth.signInWithOtp({
                email: currentEmail,
                options: { shouldCreateUser: false },
              });
              if (error) throw error;
              setDeleteOtp('');
              setAccountModal('delete-otp');
              Alert.alert(
                tx('OTP code sent', 'OTP कोड पठाइयो'),
                tx(
                  `A verification code has been sent to ${currentEmail}. Enter it below to confirm deletion.`,
                  `${currentEmail} मा ६ अंकको कोड पठाइएको छ। पुष्टि गर्न यहाँ लेख्नुहोस्।`
                )
              );
            } catch (otpErr) {
              Alert.alert(
                tx('Could not send OTP', 'OTP पठाउन सकिएन'),
                errorText(otpErr)
              );
            } finally {
              setWorking(false);
            }
          },
        },
      ]
    );
  };

  const settingModalTitle = accountModal === 'email'
    ? tx('Update email', 'इमेल अपडेट गर्नुहोस्')
    : accountModal === 'phone'
      ? tx('Update mobile number', 'मोबाइल नम्बर अपडेट गर्नुहोस्')
      : accountModal === 'phone-otp'
        ? tx('Verify mobile number', 'मोबाइल नम्बर पुष्टि गर्नुहोस्')
        : accountModal === 'delete-otp'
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

      <ScrollView contentContainerStyle={[styles.content, screenColumn]} keyboardShouldPersistTaps="handled">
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
          {verifiedPhones.length > 0 ? (
            <View style={styles.verifiedPhones}>
              <Text style={styles.itemLabel}>{tx('Verified numbers', 'पुष्टि भएका नम्बर')}</Text>
              {verifiedPhones.map((item) => (
                <Text key={item.phone_e164} style={styles.itemSubText}>
                  {item.phone_e164} · {tx('Verified', 'पुष्टि भएको')}
                </Text>
              ))}
            </View>
          ) : null}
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
          <SettingSwitch title={tx('Push notifications', 'पुस सूचना')} subtitle={tx('Challenges, requests and results', 'चुनौती, अनुरोध र नतिजा')} value={settings.pushNotifs} onChange={(value) => void saveSetting('pushNotifs', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Match reminders', 'खेलको सम्झना')} subtitle={tx('24 hours and 2 hours before kick-off', 'खेल सुरु हुनुअघि २४ र २ घण्टामा')} value={settings.matchReminders} onChange={(value) => void saveSetting('matchReminders', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Team requests', 'टोलीका अनुरोध')} subtitle={tx('When someone asks to join your team', 'कसैले टोलीमा जोडिन अनुरोध गर्दा')} value={settings.teamRequests} onChange={(value) => void saveSetting('teamRequests', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Chat messages', 'च्याट सन्देश')} subtitle={tx('New messages from teams and captains', 'टोली र कप्तानका नयाँ सन्देश')} value={settings.chatMessages} onChange={(value) => void saveSetting('chatMessages', value)} />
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
          <SettingSwitch title={tx('Public profile', 'सार्वजनिक प्रोफाइल')} subtitle={tx('Anyone can see my profile and rating', 'सबैले मेरो प्रोफाइल र मूल्याङ्कन हेर्न सक्छन्')} value={settings.publicProfile} onChange={(value) => void saveSetting('publicProfile', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Show my area', 'मेरो क्षेत्र देखाउनुहोस्')} subtitle={areaLabel ? tx(`Show ${areaLabel} on my profile`, `प्रोफाइलमा ${areaLabel} देखाउनुहोस्`) : tx('Add an area to your profile first', 'पहिले प्रोफाइलमा क्षेत्र थप्नुहोस्')} value={settings.showArea} onChange={(value) => void saveSetting('showArea', value)} />
          <View style={styles.divider} />
          <SettingSwitch title={tx('Appear in players list', 'खेलाडी सूचीमा देखिनुहोस्')} subtitle={tx('Captains can find me and invite me', 'कप्तानहरूले मलाई भेटेर निम्तो दिन सक्छन्')} value={settings.appearInList} onChange={(value) => void saveSetting('appearInList', value)} />
          <View style={styles.divider} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Export personal data', 'व्यक्तिगत डाटा डाउनलोड')} accessibilityState={{ disabled: exporting, busy: exporting }} style={styles.itemRow} onPress={() => void exportData()} disabled={exporting}>
            <View style={styles.itemCopy}>
              <Text style={styles.itemLabel}>{tx('Export personal data', 'व्यक्तिगत डाटा डाउनलोड')}</Text>
              <Text style={styles.itemSubText}>{tx('Download your full profile, match history, and records as JSON', 'आफ्नो प्रोफाइल, खेल इतिहास, र रेकर्ड डाउनलोड गर्नुहोस्')}</Text>
            </View>
            <Ionicons name={exporting ? 'hourglass-outline' : 'download-outline'} size={18} color={colors.accent} />
          </TouchableOpacity>

        </View>

        <TouchableOpacity style={styles.logoutBtn} onPress={logOut} disabled={working}>
          <Text style={styles.logoutText}>{tx('Log out', 'लगआउट')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.deleteBtn} onPress={deleteAccount} disabled={working}>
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
            </> : null}

            <TouchableOpacity
              style={[
                styles.modalSubmit,
                accountModal === 'delete-otp' && { backgroundColor: colors.danger }
              ]}
              onPress={() => void submitAccountChange()}
              disabled={working}
            >
              {working ? <ActivityIndicator color={colors.background} /> : <Text style={styles.modalSubmitText}>
                {accountModal === 'email' ? tx('Send confirmation', 'पुष्टि पठाउनुहोस्')
                  : accountModal === 'phone' ? tx('Send code', 'कोड पठाउनुहोस्')
                    : accountModal === 'phone-otp' ? tx('Verify number', 'नम्बर पुष्टि गर्नुहोस्')
                      : accountModal === 'delete-otp' ? tx('Confirm & Delete Account', 'खाता स्थायी रूपमा मेटाउनुहोस्')
                        : tx('Update password', 'पासवर्ड अपडेट गर्नुहोस्')}
              </Text>}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function SettingSwitch({ title, subtitle, value, onChange }: { title: string; subtitle: string; value: boolean; onChange: (value: boolean) => void }) {
  const { colors, styles } = useSettingsStyles();
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchTextContainer}>
        <Text style={styles.switchTitle}>{title}</Text>
        <Text style={styles.switchSub}>{subtitle}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: colors.surfaceAlt, true: colors.accent }} thumbColor={colors.background} />
    </View>
  );
}

