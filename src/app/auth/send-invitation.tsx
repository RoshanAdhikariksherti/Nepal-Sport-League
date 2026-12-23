import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme/theme-context';
import {
  Button,
  BackButton,
  Screen,
  ScreenHeader,
  IconButton,
  Segmented,
  StatusPill,
  Input,
  EmptyState,
  VirtualizedList,
  RateLimitFeedback,
  showToast,
  showConfirm,
} from '@/components/ui';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { useBlurOnDeactivate } from '@/hooks/use-blur-on-deactivate';
import { normalizeNepalMobile } from '@/lib/phone';
import {
  getReferralDashboardRpc,
  createReferralInvitationRpc,
  type ReferralDashboardData,
} from '@/lib/rpc';
import { supabase } from '@/lib/supabase';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { sendReferralInvitationViaEdge } from '@/lib/edge-dispatch';
import { useLanguage } from '@/lib/i18n';
import type { StatusTone } from '@/components/ui';

type Invitation = ReferralDashboardData['invitations'][number];
type RewardTxn = ReferralDashboardData['reward_transactions'][number];

export default function SendInvitationScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  useBlurOnDeactivate();

  const styles = useMemo(
    () =>
      StyleSheet.create({
        list: { flex: 1 },
        listContent: { paddingBottom: spacing.xxl },
        headerStack: { gap: spacing.base, marginBottom: spacing.base },
        bannerCard: {
          padding: spacing.base,
          borderRadius: radii.lg,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
        bannerHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
        bannerIconBox: {
          width: 48,
          height: 48,
          borderRadius: radii.pill,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: colors.primarySoft,
        },
        bannerCopy: { flex: 1, marginLeft: spacing.md },
        bannerTag: {
          fontSize: fontSize.label,
          fontWeight: fontWeight.extrabold,
          letterSpacing: 1.2,
          color: colors.textAccent,
        },
        bannerTitle: {
          fontSize: fontSize.h2,
          fontWeight: fontWeight.extrabold,
          marginTop: 2,
          color: colors.text,
        },
        bannerText: { fontSize: fontSize.small, lineHeight: 18, color: colors.textSecondary },
        statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
        statCard: {
          width: '48.5%',
          padding: spacing.md,
          borderRadius: radii.md,
          alignItems: 'center',
          gap: spacing.xs,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
        statValue: { fontSize: fontSize.h2, fontWeight: fontWeight.extrabold, marginTop: 4, color: colors.text },
        statValueAccent: { color: colors.textAccent },
        statLabel: { fontSize: fontSize.caption, fontWeight: fontWeight.semibold, textAlign: 'center', color: colors.textMuted },
        tabContent: { gap: spacing.base },
        card: {
          padding: spacing.base,
          borderRadius: radii.lg,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
        cardHeaderRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: spacing.md,
        },
        sectionTitle: { fontSize: fontSize.h3, fontWeight: fontWeight.bold, color: colors.text },
        badgePill: {
          paddingHorizontal: spacing.sm,
          paddingVertical: 3,
          borderRadius: radii.sm,
          backgroundColor: colors.primarySoft,
        },
        badgeText: { fontSize: fontSize.label, fontWeight: fontWeight.bold, color: colors.primary },
        codeDisplayBox: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.md,
          borderRadius: radii.md,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: colors.border,
          backgroundColor: colors.surfaceAlt,
          gap: spacing.sm,
        },
        couponCodeText: {
          flex: 1,
          fontSize: fontSize.h2,
          fontWeight: fontWeight.extrabold,
          letterSpacing: 2,
          color: colors.text,
        },
        codeHelpText: { fontSize: fontSize.caption, marginTop: spacing.sm, lineHeight: 16, color: colors.textMuted },
        fieldGroup: { marginBottom: spacing.md },
        fieldLabel: { fontSize: fontSize.small, fontWeight: fontWeight.semibold, marginBottom: 6, color: colors.textSecondary },
        readOnlyField: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.md,
          borderRadius: radii.md2,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceAlt,
          gap: spacing.sm,
          minHeight: 44,
        },
        readOnlyText: { flex: 1, fontSize: fontSize.body, fontWeight: fontWeight.semibold, color: colors.text },
        lockBadge: {
          width: 24,
          height: 24,
          borderRadius: radii.xs,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surface,
        },
        messageHeaderRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 6,
        },
        messageBubble: {
          flexDirection: 'row',
          padding: spacing.md,
          borderRadius: radii.md2,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceAlt,
          gap: spacing.sm,
        },
        msgIcon: { marginTop: 2 },
        messageText: { flex: 1, fontSize: fontSize.small, lineHeight: 18, color: colors.text },
        errorBox: {
          flexDirection: 'row',
          alignItems: 'center',
          padding: spacing.md,
          borderRadius: radii.sm,
          gap: spacing.sm,
          marginBottom: spacing.md,
          backgroundColor: colors.dangerSoft,
        },
        errorBoxText: { fontSize: fontSize.small, fontWeight: fontWeight.semibold, flex: 1, color: colors.danger },
        actionRow: { gap: spacing.sm, marginTop: 6 },
        rulesBox: {
          flexDirection: 'row',
          padding: spacing.md,
          borderRadius: radii.md,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceAlt,
          gap: spacing.md,
        },
        rulesCopy: { flex: 1 },
        rulesTitle: { fontSize: fontSize.note, fontWeight: fontWeight.bold, marginBottom: 4, color: colors.text },
        rulesBody: { fontSize: fontSize.caption, lineHeight: 17, color: colors.textMuted },
        listSpinner: { marginVertical: spacing.xl },
        historyRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: spacing.md,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        historyPhone: { fontSize: fontSize.note, fontWeight: fontWeight.bold, color: colors.text },
        rowMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
        historyCode: { fontSize: fontSize.caption, fontWeight: fontWeight.semibold, color: colors.textAccent },
        historyCodeMuted: { color: colors.textMuted },
        historyDate: { fontSize: fontSize.label },
        balancePill: { fontSize: fontSize.small, fontWeight: fontWeight.extrabold, color: colors.success },
        rewardIconCircle: {
          width: 36,
          height: 36,
          borderRadius: radii.pill,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: colors.successSoft,
        },
        rewardBody: { flex: 1, marginLeft: spacing.md },
        rewardAmount: { fontSize: fontSize.body, fontWeight: fontWeight.extrabold, color: colors.success },
        badgesSubtitle: { color: colors.textMuted, fontSize: fontSize.caption, marginBottom: spacing.md },
        badgeRow: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: spacing.md,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        badgeIconCircle: {
          width: 44,
          height: 44,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
        },
        badgeBody: { flex: 1, marginLeft: spacing.md },
        badgeDescText: { fontSize: fontSize.caption, marginTop: 3, lineHeight: 16, color: colors.textMuted },
        badgeProgressTrack: {
          height: 5,
          borderRadius: radii.xs,
          marginTop: spacing.sm,
          overflow: 'hidden',
          backgroundColor: colors.surfaceAlt,
        },
        badgeProgressFill: { height: 5, borderRadius: radii.xs, backgroundColor: colors.primary },
      }),
    [colors, spacing, radii, fontSize, fontWeight],
  );

  const [dashboard, setDashboard] = useState<ReferralDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [activeTab, setActiveTab] = useState<'invite' | 'history' | 'rewards' | 'badges'>('invite');

  const [recipientPhone, setRecipientPhone] = useState('');
  const [inviterName, setInviterName] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [defaultMessage, setDefaultMessage] = useState('');

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState(false);

  const copiedCodeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedMsgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedCodeTimer.current) clearTimeout(copiedCodeTimer.current);
      if (copiedMsgTimer.current) clearTimeout(copiedMsgTimer.current);
    };
  }, []);

  const rateLimit = useRateLimit({ actionKey: 'referral_invite', defaultCooldownSeconds: 30 });

  const loadDashboard = useCallback(async () => {
    try {
      const { data, error } = await getReferralDashboardRpc();
      if (error) throw error;
      if (!data?.active_referral_code) throw new Error('Referral code unavailable');
      if (data) {
        setDashboard(data);
        const resolvedName = data.inviter_name || 'NSL Player';
        setInviterName(resolvedName);

        const code = data.active_referral_code;
        setCouponCode(code);
        setDefaultMessage(
          `Namaste! ${resolvedName} has invited you to Nepal Sport League.\nUse referral coupon code: ${code}\nEnter this code during signup to join tournaments, find matches, and play sports across Nepal!`
        );
      }
    } catch (err) {
      writeDiagnosticLog('referral.loadDashboard', err);
      setDashboardError(true);
      setInviterName('Player');
      setCouponCode('');
      setDefaultMessage(tx('Your invitation message will appear when connected.', 'जब्दा जोडिन्छ, तपाईंको निमन्त्रणा सन्देश यहाँ देखिनेछ।'));
    } finally {
      setLoading(false);
    }
  }, [tx]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return loadDashboard();
    });
    return () => { active = false; };
  }, [loadDashboard]);

  const handleCopyCode = async () => {
    if (!couponCode) return;
    await Clipboard.setStringAsync(couponCode);
    setCopiedCode(true);
    if (copiedCodeTimer.current) clearTimeout(copiedCodeTimer.current);
    copiedCodeTimer.current = setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleCopyMessage = async () => {
    if (!defaultMessage) return;
    await Clipboard.setStringAsync(defaultMessage);
    setCopiedMsg(true);
    if (copiedMsgTimer.current) clearTimeout(copiedMsgTimer.current);
    copiedMsgTimer.current = setTimeout(() => setCopiedMsg(false), 2500);
  };

  const handleNativeShare = async () => {
    try {
      await Share.share({
        message: defaultMessage,
        title: tx('Join Nepal Sport League', 'नेपाल स्पोर्ट लिगमा सामेल हुनुहोस्'),
      });
    } catch {
      // User dismissed share dialog
    }
  };

  const handleOpenWhatsAppDirect = (message = defaultMessage) => {
    const phoneNorm = normalizeNepalMobile(recipientPhone);
    const cleanDigits = phoneNorm ? phoneNorm.replace(/^\+/, '') : '';
    const encoded = encodeURIComponent(message);
    const url = cleanDigits
      ? `whatsapp://send?phone=${cleanDigits}&text=${encoded}`
      : `whatsapp://send?text=${encoded}`;
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://wa.me/${cleanDigits}?text=${encoded}`).catch(() => {
        showToast.warn(tx('WhatsApp could not be opened directly. The message was copied to your clipboard.', 'WhatsApp सिधै खुलेन। सन्देश तपाईंको क्लिपबोर्डमा प्रतिलिपि गरियो।'), tx('Notice', 'सूचना'));
        void Clipboard.setStringAsync(message);
      });
    });
  };

  const handleSendInvitation = async () => {
    if (rateLimit.isRateLimited) {
      showToast.warn(tx(`Please wait ${rateLimit.formatRemainingTime()} before sending another invite.`, `अर्को निमन्त्रणा पठाउनुअघि ${rateLimit.formatRemainingTime()} पर्खनुहोस्।`), tx('Please Wait', 'कृपया पर्खनुहोस्'));
      return;
    }

    const normPhone = normalizeNepalMobile(recipientPhone);
    if (!normPhone) {
      setFormError(tx('Please enter a valid Nepali WhatsApp number (e.g. 98XXXXXXXX).', 'कृपया मान्य नेपाली WhatsApp नम्बर लेख्नुहोस् (जस्तै: 98XXXXXXXX)।'));
      return;
    }
    setFormError(null);
    setSending(true);

    try {
      const { data: invResult, error: invError } = await createReferralInvitationRpc({
        p_recipient_phone: normPhone,
        p_recipient_name: 'Friend',
      });

      if (invError) {
        if (invError.message?.includes('self_invitation_forbidden')) {
          throw new Error(tx('You cannot invite your own phone number.', 'तपाईं आफ्नै फोन नम्बर निमन्त्रणा गर्न सक्नुहुन्न।'));
        }
        throw invError;
      }

      const registeredCode = invResult?.referral_code;
      if (!registeredCode) throw new Error(tx('A referral coupon code could not be generated. Please try again.', 'रेफरल कोड उत्पन्न गर्न सकिएन। कृपया फेरि प्रयास गर्नुहोस्।'));
      const invitationMessage = `Namaste! ${inviterName} has invited you to Nepal Sport League.\nUse referral coupon code: ${registeredCode}\nEnter this code during signup to join tournaments, find matches, and play sports across Nepal!`;
      setCouponCode(registeredCode);
      setDefaultMessage(invitationMessage);

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;

      let edgeDelivered = false;
      let edgeRateLimited = false;
      if (accessToken && process.env.EXPO_PUBLIC_SUPABASE_URL) {
        try {
          const response = await fetch(
            `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/send-invitation-code`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
                apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
              },
              body: JSON.stringify({
                senderPhone: dashboard?.inviter_phone || sessionData.session?.user.phone || '',
                recipientPhone: normPhone,
                invitationCode: registeredCode,
                senderName: inviterName,
                customMessage: invitationMessage,
              }),
            }
          );
          const body = await response.json().catch(() => null);
          if (response.status === 429) {
            edgeRateLimited = true;
          } else if (response.ok && body?.sent === true) {
            edgeDelivered = true;
          }
        } catch {
          // Edge function delivery optional or simulated locally
        }
      }
      if (!edgeDelivered && !edgeRateLimited) {
        const fallback = await sendReferralInvitationViaEdge(normPhone);
        if (fallback.ok) edgeDelivered = true;
      }

      await loadDashboard();

      void showConfirm({
        title: tx('Invitation Sent!', 'निमन्त्रणा पठाइयो!'),
        message: edgeDelivered
          ? tx(`Referral coupon code ${registeredCode} was sent to ${normPhone} via WhatsApp. You will receive 50 points (Rs 50) once they verify their account!`, `रेफरल कोड ${registeredCode} WhatsApp मार्फत ${normPhone} मा पठाइयो। उनीहरूले खाता प्रमाणित गरेपछि तपाईंले ५० अंक (रु. ५०) पाउनुहुनेछ!`)
          : tx(`Referral code ${registeredCode} is created! Tap "Open WhatsApp" to share the invitation directly.`, `रेफरल कोड ${registeredCode} बन्यो! निमन्त्रणा सिधै बाँड्न "Open WhatsApp" थिच्नुहोस्।`),
        confirmText: tx('Open WhatsApp', 'WhatsApp खोल्नुहोस्'),
        cancelText: tx('Done', 'भयो'),
      }).then((openWhatsApp) => {
        if (openWhatsApp) {
          handleOpenWhatsAppDirect(invitationMessage);
        } else {
          setRecipientPhone('');
        }
      });
    } catch (err: any) {
      const msg = err?.message || tx('Failed to send invitation. Please try again.', 'निमन्त्रणा पठाउन सकिएन। कृपया फेरि प्रयास गर्नुहोस्।');
      setFormError(msg);
      rateLimit.checkAndHandleError(msg);
      showToast.error(msg, tx('Invitation Failed', 'निमन्त्रणा असफल'));
    } finally {
      setSending(false);
    }
  };

  const renderHistoryRow = useCallback(
    (inv: Invitation) => {
      const tone: StatusTone =
        inv.status === 'rewarded'
          ? 'success'
          : inv.status === 'pending'
          ? 'warn'
          : inv.status === 'redeemed'
          ? 'info'
          : 'muted';
      const statusLabel =
        inv.status === 'rewarded'
          ? tx('✓ Rewarded (50 pts)', '✓ पुरस्कृत (५० अंक)')
          : inv.status === 'redeemed'
          ? tx('Signed up (Pending OTP)', 'दर्ता भयो (OTP बाँकी)')
          : inv.status === 'pending'
          ? tx('Pending', 'बाँकी')
          : tx('Expired', 'म्याद सकियो');
      return (
        <View style={styles.historyRow} accessibilityRole="text">
          <View style={{ flex: 1 }}>
            <View style={styles.rowTop}>
              <Text style={styles.historyPhone}>
                {inv.recipient_phone_masked || tx('WhatsApp Friend', 'WhatsApp साथी')}
              </Text>
              <StatusPill label={statusLabel} tone={tone} />
            </View>
            <View style={styles.rowMeta}>
              <Text style={styles.historyCode}>{inv.referral_code}</Text>
              <Text style={[styles.historyDate, { color: colors.textMuted }]}>
                {new Date(inv.created_at).toLocaleDateString('en-NP', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </Text>
            </View>
          </View>
        </View>
      );
    },
    [styles, tx, colors.textMuted],
  );

  const renderRewardRow = useCallback(
    (txn: RewardTxn) => (
      <View style={styles.historyRow} accessibilityRole="text">
        <View style={styles.rewardIconCircle}>
          <Ionicons name="arrow-down-circle" size={24} color={colors.success} />
        </View>
        <View style={styles.rewardBody}>
          <View style={styles.rowTop}>
            <Text style={styles.historyPhone}>
              {tx('Referral Bonus', 'रेफरल बोनस')} ({txn.referred_user_name})
            </Text>
            <Text style={styles.rewardAmount}>
              +{Number(txn.amount_points ?? txn.amount_npr ?? 0).toFixed(0)} {tx('pts', 'अंक')}
            </Text>
          </View>
          <View style={styles.rowMeta}>
            <Text style={[styles.historyCode, styles.historyCodeMuted]}>
              {tx('Code', 'कोड')}: {txn.referral_code}
            </Text>
            <Text style={[styles.historyDate, { color: colors.textMuted }]}>
              {new Date(txn.created_at).toLocaleDateString('en-NP', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </View>
        </View>
      </View>
    ),
    [styles, tx, colors.success, colors.textMuted],
  );

  const renderItem = useCallback(
    (item: Invitation | RewardTxn) =>
      activeTab === 'rewards'
        ? renderRewardRow(item as RewardTxn)
        : renderHistoryRow(item as Invitation),
    [activeTab, renderHistoryRow, renderRewardRow],
  );

  const keyOf = useCallback((item: Invitation | RewardTxn) => String(item.id), []);

  const invitations = dashboard?.invitations ?? [];
  const rewardTxns = dashboard?.reward_transactions ?? [];
  const listData: (Invitation | RewardTxn)[] =
    activeTab === 'history' ? invitations : activeTab === 'rewards' ? rewardTxns : [];

  const listEmpty = useMemo(() => {
    if (activeTab === 'history') {
      return loading ? (
        <ActivityIndicator size="small" color={colors.primary} style={styles.listSpinner} />
      ) : (
        <EmptyState
          emoji="📨"
          title={tx('No invitations yet', 'अहिलेसम्म निमन्त्रणा छैन')}
          subtitle={tx('Invite friends to earn 50 points (Rs 50) per verified registration.', 'प्रत्येक प्रमाणित दर्ताका लागि ५० अंक (रु. ५०) कमाउन साथीहरूलाई निमन्त्रणा गर्नुहोस्।')}
        />
      );
    }
    if (activeTab === 'rewards') {
      return loading ? (
        <ActivityIndicator size="small" color={colors.primary} style={styles.listSpinner} />
      ) : (
        <EmptyState
          emoji="💰"
          title={tx('No reward transactions yet', 'अहिलेसम्म पुरस्कार कारोबार छैन')}
          subtitle={tx('Rewards will appear here as soon as your invited friends verify their phone numbers.', 'तपाईंले निमन्त्रणा गरेका साथीहरूले फोन प्रमाणित गरेपछि पुरस्कार यहाँ देखिनेछ।')}
        />
      );
    }
    return null;
  }, [activeTab, loading, colors.primary, styles, tx]);

  const tabStatic =
    activeTab === 'invite' ? (
      <View style={styles.tabContent}>
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionTitle}>
              {tx('Your Unique Referral Code', 'तपाईंको रेफरल कोड')}
            </Text>
            <View style={styles.badgePill}>
              <Text style={styles.badgeText}>{tx('Auto-Generated', 'स्वतः बनेको')}</Text>
            </View>
          </View>

          <View style={styles.codeDisplayBox}>
            <Ionicons name="pricetag-outline" size={24} color={colors.primary} />
            <Text style={styles.couponCodeText} selectable>
              {couponCode || (loading ? tx('GENERATING...', 'बन्दै छ...') : tx('UNAVAILABLE', 'अनुपलब्ध'))}
            </Text>
            <Button
              label={copiedCode ? tx('Copied', 'प्रतिलिपि भयो') : tx('Copy', 'प्रतिलिपि')}
              icon={copiedCode ? 'checkmark' : 'copy-outline'}
              variant={copiedCode ? 'soft' : 'primary'}
              size="sm"
              onPress={() => void handleCopyCode()}
              disabled={!couponCode}
              accessibilityLabel={tx('Copy coupon code', 'कोड प्रतिलिपि गर्नुहोस्')}
            />
          </View>
          <Text style={styles.codeHelpText}>
            {couponCode
              ? tx('Your unique referral code is linked to your account.', 'तपाईंको रेफरल कोड तपाईंको खातासँग जोडिएको छ।')
              : dashboardError
              ? tx('Referral codes are temporarily unavailable. Please try again later.', 'रेफरल कोड अस्थायी रूपमा अनुपलब्ध छ। पछि फेरि प्रयास गर्नुहोस्।')
              : tx('A unique referral code is generated for your account.', 'तपाईंको खाताको लागि रेफरल कोड बनाइन्छ।')}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={[styles.sectionTitle, { marginBottom: spacing.md }]}>
            {tx('Send WhatsApp Invitation', 'WhatsApp निमन्त्रणा पठाउनुहोस्')}
          </Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              {tx('Invited By (Auto Set)', 'निमन्त्रक (स्वतः)')}
            </Text>
            <View style={styles.readOnlyField} accessibilityRole="text">
              <Ionicons name="person-outline" size={18} color={colors.primary} />
              <Text style={styles.readOnlyText}>
                {inviterName || tx('You (NSL Player)', 'तपाईं (NSL खेलाडी)')}
              </Text>
              <View style={styles.lockBadge}>
                <Ionicons name="lock-closed-outline" size={12} color={colors.textMuted} />
              </View>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Input
              label={tx("Friend's WhatsApp Number *", 'साथीको WhatsApp नम्बर *')}
              value={recipientPhone}
              onChangeText={(val) => {
                setRecipientPhone(val);
                if (formError) setFormError(null);
              }}
              placeholder="98XXXXXXXX"
              keyboardType="phone-pad"
              autoComplete="tel"
              leftIcon="logo-whatsapp"
              hint={tx('Enter 10-digit Nepali mobile number', '१० अङ्कको नेपाली मोबाइल नम्बर लेख्नुहोस्')}
            />
          </View>

          <View style={styles.fieldGroup}>
            <View style={styles.messageHeaderRow}>
              <Text style={styles.fieldLabel}>
                {tx('Default Message (Auto Set)', 'पूर्वनिर्धारित सन्देश (स्वतः)')}
              </Text>
              <Button
                label={copiedMsg ? tx('Message Copied!', 'सन्देश प्रतिलिपि भयो!') : tx('Copy Text', 'पाठ प्रतिलिपि')}
                variant="ghost"
                size="sm"
                onPress={() => void handleCopyMessage()}
                disabled={!defaultMessage || !couponCode}
                accessibilityLabel={tx('Copy invitation message', 'सन्देश प्रतिलिपि गर्नुहोस्')}
              />
            </View>
            <View style={styles.messageBubble} accessibilityRole="text">
              <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.textAccent} style={styles.msgIcon} />
              <Text style={styles.messageText}>{defaultMessage}</Text>
            </View>
          </View>

          {formError && (
            <View style={styles.errorBox} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.errorBoxText}>{formError}</Text>
            </View>
          )}

          <RateLimitFeedback
            isRateLimited={rateLimit.isRateLimited}
            remainingSeconds={rateLimit.remainingSeconds}
          />

          <View style={styles.actionRow}>
            <Button
              label={rateLimit.isRateLimited ? tx(`Wait ${rateLimit.formatRemainingTime()}`, `${rateLimit.formatRemainingTime()} पर्खनुहोस्`) : tx('Send via WhatsApp', 'WhatsApp मार्फत पठाउनुहोस्')}
              variant="primary"
              size="lg"
              block
              onPress={() => void handleSendInvitation()}
              loading={sending}
              disabled={sending || rateLimit.isRateLimited || !recipientPhone.trim() || !couponCode}
              accessibilityLabel={tx('Send invitation via WhatsApp', 'WhatsApp मार्फत निमन्त्रणा पठाउनुहोस्')}
            />

            <Button
              label={tx('Share Directly in WhatsApp', 'WhatsApp मा सिधै बाँड्नुहोस्')}
              icon="open-outline"
              variant="outline"
              size="lg"
              block
              onPress={() => handleOpenWhatsAppDirect()}
              disabled={!couponCode}
              accessibilityLabel={tx('Share invitation directly in WhatsApp', 'WhatsApp मा निमन्त्रणा सिधै बाँड्नुहोस्')}
            />
          </View>
        </View>

        <View style={styles.rulesBox}>
          <Ionicons name="shield-checkmark-outline" size={22} color={colors.primary} />
          <View style={styles.rulesCopy}>
            <Text style={styles.rulesTitle}>{tx('How It Works', 'कसरी काम गर्छ')}</Text>
            <Text style={styles.rulesBody}>
              {tx('1. Send the invitation with your unique coupon code to a friend.', '१. तपाईंको कोडसहित साथीलाई निमन्त्रणा पठाउनुहोस्।')}{'\n'}
              {tx('2. Friend signs up for Nepal Sport League entering your code.', '२. साथीले तपाईंको कोड भरेर नेपाल स्पोर्ट लिगमा साइन अप गर्छ।')}{'\n'}
              {tx('3. Once they verify their phone via WhatsApp OTP and finish setup, you get 50 points and they get 50 bonus points (1 point = Rs 1)!', '३. उनीहरूले WhatsApp OTPबाट फोन प्रमाणित गरी सेटअप पूरा गरेपछि तपाईंलाई ५० अंक र उनीहरूलाई ५० बोनस अंक (१ अंक = रु. १) बन्छ!')}
            </Text>
          </View>
        </View>
      </View>
    ) : activeTab === 'badges' ? (
      <View style={styles.tabContent}>
        <View style={styles.card}>
          <Text style={[styles.sectionTitle, { marginBottom: 4 }]}>
            {tx('Badge Milestones', 'ब्याज उपलब्धिहरू')}
          </Text>
          <Text style={styles.badgesSubtitle}>
            {tx('Unlock badges as your invites join and play. 1 point = Rs 1.', 'तपाईंले निमन्त्रणा गरेकाहरू सामेल भएर खेल्दा ब्याज खोल्नुहोस्। १ अंक = रु. १।')}
          </Text>

          {(
            [
              {
                key: 'referrals_3',
                icon: 'people-outline',
                title: tx('Connector', 'सम्पर्ककर्ता'),
                desc: tx('Invite 3 friends who join — unlocks a profile badge', '३ जना साथी निमन्त्रणा गरी सामेल गराउनुहोस् — प्रोफाइल ब्याज खुल्छ'),
                metric: 'referrals',
                need: 3,
              },
              {
                key: 'referrals_5',
                icon: 'star-outline',
                title: tx('Community Star', 'समुदाय तारा'),
                desc: tx('Invite 5 friends — your profile becomes featured-profile eligible', '५ जना साथी निमन्त्रणा गर्नुहोस् — तपाईंको प्रोफाइल फिचर्ड हुन योग्य हुन्छ'),
                metric: 'referrals',
                need: 5,
              },
              {
                key: 'team_referral',
                icon: 'shield-outline',
                title: tx('Team Builder', 'टोली निर्माता'),
                desc: tx('Invite a whole team (3+ players from one team) — team achievement badge', 'पुरै टोली निमन्त्रणा गर्नुहोस् (एउटै टोलीका ३+ खेलाडी) — टोली उपलब्धि ब्याज'),
                metric: 'team',
                need: 3,
              },
              {
                key: 'verified_team',
                icon: 'ribbon-outline',
                title: tx('Verified Captain', 'प्रमाणित कप्तान'),
                desc: tx('Lead a registered team with 5+ players and a played match — special recognition', '५+ खेलाडी र एउटा खेलेको खेल भएको दर्ता टोलीको नेतृत्व गर्नुहोस् — विशेष सम्मान'),
                metric: 'verified',
                need: 1,
              },
            ] as const
          ).map((b) => {
            const done =
              b.metric === 'team'
                ? Number(dashboard?.team_referral_progress ?? 0)
                : b.metric === 'verified'
                  ? Number(dashboard?.verified_team_progress ?? 0)
                  : Number(dashboard?.successful_referrals ?? 0);
            const pct = b.need > 0 ? Math.min(100, Math.round((done / b.need) * 100)) : 0;
            return (
              <View key={b.key} style={styles.badgeRow} accessibilityRole="text">
                <View
                  style={[
                    styles.badgeIconCircle,
                    { backgroundColor: pct >= 100 ? colors.successSoft : colors.primarySoft },
                  ]}
                >
                  <Ionicons name={b.icon} size={22} color={pct >= 100 ? colors.success : colors.primary} />
                </View>
                <View style={styles.badgeBody}>
                  <View style={styles.rowTop}>
                    <Text style={styles.historyPhone}>{b.title}</Text>
                    {pct >= 100 ? (
                      <StatusPill label={tx('✓ Unlocked', '✓ खुल्यो')} tone="success" />
                    ) : b.need > 0 ? (
                      <Text style={{ color: colors.textMuted, fontSize: fontSize.label }}>
                        {Math.min(done, b.need)}/{b.need}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.badgeDescText}>{b.desc}</Text>
                  {b.need > 0 && pct < 100 ? (
                    <View style={styles.badgeProgressTrack}>
                      <View style={[styles.badgeProgressFill, { width: `${pct}%` }]} />
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      </View>
    ) : (
      <View style={styles.tabContent}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.sectionTitle}>
            {activeTab === 'history'
              ? tx('Invitations History', 'निमन्त्रणा इतिहास')
              : tx('Reward Ledger', 'पुरस्कार खाता')}
          </Text>
          {activeTab === 'rewards' ? (
            <Text style={styles.balancePill}>
              {tx('Balance', 'बाँकी')}: {Number(dashboard?.current_balance_points ?? dashboard?.current_balance_npr ?? 0).toFixed(0)} {tx('pts', 'अंक')}
            </Text>
          ) : null}
        </View>
      </View>
    );

  const listHeader = (
    <View style={styles.headerStack}>
      <View style={styles.bannerCard}>
        <View style={styles.bannerHeader}>
          <View style={styles.bannerIconBox}>
            <Ionicons name="gift" size={28} color={colors.primary} />
          </View>
          <View style={styles.bannerCopy}>
            <Text style={styles.bannerTag}>{tx('REFERRAL PROGRAM', 'रेफरल कार्यक्रम')}</Text>
            <Text style={styles.bannerTitle}>
              {tx('Earn 50 Points (Rs 50) Per Friend', 'प्रति साथी ५० अंक (रु. ५०) कमाउनुहोस्')}
            </Text>
          </View>
        </View>
        <Text style={styles.bannerText}>
          {tx('Invite friends through WhatsApp. When they sign up with your unique referral code and verify their phone, 50 points (Rs 50) are credited to you AND your friend gets a 50-point welcome bonus. 1 point = Rs 1.', 'WhatsApp मार्फत साथीहरूलाई निमन्त्रणा गर्नुहोस्। उनीहरूले तपाईंको रेफरल कोडबाट साइन अप गरी फोन प्रमाणित गरेपछि तपाईंलाई ५० अंक (रु. ५०) र साथीलाई ५० अंकको स्वागत बोनस दिइन्छ। १ अंक = रु. १।')}
        </Text>
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Ionicons name="paper-plane-outline" size={20} color={colors.primary} />
          <Text style={styles.statValue}>{dashboard?.total_friends_invited ?? 0}</Text>
          <Text style={styles.statLabel}>{tx('Friends Invited', 'निमन्त्रित साथी')}</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="checkmark-done-circle-outline" size={20} color={colors.success} />
          <Text style={styles.statValue}>{dashboard?.successful_referrals ?? 0}</Text>
          <Text style={styles.statLabel}>{tx('Verified Referrals', 'प्रमाणित रेफरल')}</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="hourglass-outline" size={20} color={colors.warning} />
          <Text style={styles.statValue}>{dashboard?.pending_invitations ?? 0}</Text>
          <Text style={styles.statLabel}>{tx('Pending Invites', 'बाँकी निमन्त्रणा')}</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="wallet-outline" size={20} color={colors.textAccent} />
          <Text style={[styles.statValue, styles.statValueAccent]}>
            {Number(dashboard?.total_rewards_earned_points ?? dashboard?.total_rewards_earned_npr ?? 0).toFixed(0)} {tx('pts', 'अंक')}
          </Text>
          <Text style={styles.statLabel}>{tx('Total Earned', 'कुल कमाइ')}</Text>
        </View>
      </View>

      <Segmented
        options={[
          { label: tx('Send Invite', 'निमन्त्रणा पठाउनुहोस्'), value: 'invite' },
          { label: `${tx('Invitations', 'निमन्त्रणाहरू')} (${invitations.length})`, value: 'history' },
          { label: tx('Ledger', 'खाता'), value: 'rewards' },
          { label: tx('Badges', 'ब्याजहरू'), value: 'badges' },
        ]}
        value={activeTab}
        onChange={(value) => setActiveTab(value as typeof activeTab)}
      />

      {tabStatic}
    </View>
  );

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Invite & Earn Rewards', 'निमन्त्रणा गर्नुहोस् र पुरस्कार कमाउनुहोस्')}
          subtitle={tx('Earn 50 points (Rs 50) per verified friend', 'प्रति प्रमाणित साथी ५० अंक (रु. ५०) कमाउनुहोस्')}
          left={<BackButton fallback="/auth/login" variant="outline" />}
          right={
            <IconButton
              icon="share-social-outline"
              variant="outline"
              accessibilityLabel={tx('Share invitation', 'निमन्त्रणा बाँड्नुहोस्')}
              onPress={() => void handleNativeShare()}
            />
          }
        />
      }
    >
      <VirtualizedList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={listData}
        loading={false}
        keyOf={keyOf}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
      />
    </Screen>
  );
}
