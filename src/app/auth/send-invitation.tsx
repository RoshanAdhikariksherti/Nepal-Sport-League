import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Share,
} from 'react-native';
import * as Linking from 'expo-linking';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useThemeColors } from '@/theme/theme-context';
import { createCardStyle } from '@/theme/styles';
import { Button, Screen, Input, EmptyState, RateLimitFeedback, showToast, showConfirm } from '@/components/ui';
import { useRateLimit } from '@/hooks/use-rate-limit';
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

export default function SendInvitationScreen() {
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const tc = useThemeColors();
  const router = useRouter();
  const glassCard = useMemo(() => createCardStyle(tc), [tc]);

  // Data state
  const [dashboard, setDashboard] = useState<ReferralDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [activeTab, setActiveTab] = useState<'invite' | 'history' | 'rewards' | 'badges'>('invite');

  // The 4 required fields (1 entered, 3 auto-set)
  const [recipientPhone, setRecipientPhone] = useState('');
  const [inviterName, setInviterName] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [defaultMessage, setDefaultMessage] = useState('');

  // UI state
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState(false);

  const rateLimit = useRateLimit({ actionKey: 'referral_invite', defaultCooldownSeconds: 30 });

  // Load dashboard data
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
  }, []);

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
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleCopyMessage = async () => {
    if (!defaultMessage) return;
    await Clipboard.setStringAsync(defaultMessage);
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 2500);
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
      // Fallback to web WhatsApp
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
      // 1. Create the invitation securely via Supabase RPC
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

      // 2. Deliver via existing Edge Function WhatsApp integration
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

      // Refresh dashboard stats
      await loadDashboard();

      // Show success dialog with option to also open WhatsApp app directly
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

  return (
    <Screen
      header={
        <View style={[styles.header, { backgroundColor: tc.cardBg, borderBottomColor: tc.border }]}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={tx('Go back', 'पछाडि')}
          >
            <Ionicons name="arrow-back" size={20} color={tc.cardText} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[styles.headerTitle, { color: tc.cardText }]}>{tx('Invite & Earn Rewards', 'निमन्त्रणा गर्नुहोस् र पुरस्कार कमाउनुहोस्')}</Text>
            <Text style={[styles.headerSubtitle, { color: tc.mutedText }]}>
              {tx('Earn 50 points (Rs 50) per verified friend', 'प्रति प्रमाणित साथी ५० अंक (रु. ५०) कमाउनुहोस्')}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.shareIconBtn, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}
            onPress={handleNativeShare}
            accessibilityRole="button"
            accessibilityLabel={tx('Share invitation', 'निमन्त्रणा बाँड्नुहोस्')}
          >
            <Ionicons name="share-social-outline" size={20} color={tc.primary} />
          </TouchableOpacity>
        </View>
      }
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 60 }}
        >
          {/* Top Hero Banner */}
          <View style={[styles.bannerCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
            <View style={styles.bannerHeader}>
              <View style={[styles.bannerIconBox, { backgroundColor: tc.primarySoft }]}>
                <Ionicons name="gift" size={28} color={tc.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={[styles.bannerTag, { color: tc.textAccent }]}>{tx('REFERRAL PROGRAM', 'रेफरल कार्यक्रम')}</Text>
                <Text style={[styles.bannerTitle, { color: tc.cardText }]}>
                  {tx('Earn 50 Points (Rs 50) Per Friend', 'प्रति साथी ५० अंक (रु. ५०) कमाउनुहोस्')}
                </Text>
              </View>
            </View>
            <Text style={[styles.bannerText, { color: tc.mutedText }]}>
              {tx('Invite friends through WhatsApp. When they sign up with your unique referral code and verify their phone, 50 points (Rs 50) are credited to you AND your friend gets a 50-point welcome bonus. 1 point = Rs 1.', 'WhatsApp मार्फत साथीहरूलाई निमन्त्रणा गर्नुहोस्। उनीहरूले तपाईंको रेफरल कोडबाट साइन अप गरी फोन प्रमाणित गरेपछि तपाईंलाई ५० अंक (रु. ५०) र साथीलाई ५० अंकको स्वागत बोनस दिइन्छ। १ अंक = रु. १।')}
            </Text>
          </View>

          {/* 4 Stats Cards Grid */}
          <View style={styles.statsGrid}>
            <View style={[styles.statCard, glassCard]}>
              <Ionicons name="paper-plane-outline" size={20} color={tc.primary} />
              <Text style={[styles.statValue, { color: tc.cardText }]}>
                {dashboard?.total_friends_invited ?? 0}
              </Text>
              <Text style={[styles.statLabel, { color: tc.mutedText }]}>{tx('Friends Invited', 'निमन्त्रित साथी')}</Text>
            </View>

            <View style={[styles.statCard, glassCard]}>
              <Ionicons name="checkmark-done-circle-outline" size={20} color={tc.success} />
              <Text style={[styles.statValue, { color: tc.cardText }]}>
                {dashboard?.successful_referrals ?? 0}
              </Text>
              <Text style={[styles.statLabel, { color: tc.mutedText }]}>{tx('Verified Referrals', 'प्रमाणित रेफरल')}</Text>
            </View>

            <View style={[styles.statCard, glassCard]}>
              <Ionicons name="hourglass-outline" size={20} color={tc.warning} />
              <Text style={[styles.statValue, { color: tc.cardText }]}>
                {dashboard?.pending_invitations ?? 0}
              </Text>
              <Text style={[styles.statLabel, { color: tc.mutedText }]}>{tx('Pending Invites', 'बाँकी निमन्त्रणा')}</Text>
            </View>

            <View style={[styles.statCard, glassCard]}>
              <Ionicons name="wallet-outline" size={20} color={tc.textAccent} />
              <Text style={[styles.statValue, { color: tc.textAccent }]}>
                {Number(dashboard?.total_rewards_earned_points ?? dashboard?.total_rewards_earned_npr ?? 0).toFixed(0)} {tx('pts', 'अंक')}
              </Text>
              <Text style={[styles.statLabel, { color: tc.mutedText }]}>{tx('Total Earned', 'कुल कमाइ')}</Text>
            </View>
          </View>

          {/* Navigation Segment Tabs */}
          <View style={[styles.tabsRow, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === 'invite' && [styles.activeTabBtn, { backgroundColor: tc.primary }],
              ]}
              onPress={() => setActiveTab('invite')}
            >
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'invite' ? tc.onPrimary : tc.mutedText },
                ]}
              >
                {tx('Send Invite', 'निमन्त्रणा पठाउनुहोस्')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === 'history' && [styles.activeTabBtn, { backgroundColor: tc.primary }],
              ]}
              onPress={() => setActiveTab('history')}
            >
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'history' ? tc.onPrimary : tc.mutedText },
                ]}
              >
                {tx('Invitations', 'निमन्त्रणाहरू')} ({dashboard?.invitations?.length ?? 0})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === 'rewards' && [styles.activeTabBtn, { backgroundColor: tc.primary }],
              ]}
              onPress={() => setActiveTab('rewards')}
            >
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'rewards' ? tc.onPrimary : tc.mutedText },
                ]}
              >
                {tx('Ledger', 'खाता')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === 'badges' && [styles.activeTabBtn, { backgroundColor: tc.primary }],
              ]}
              onPress={() => setActiveTab('badges')}
            >
              <Text
                style={[
                  styles.tabBtnText,
                  { color: activeTab === 'badges' ? tc.onPrimary : tc.mutedText },
                ]}
              >
                {tx('Badges', 'ब्याजहरू')}
              </Text>
            </TouchableOpacity>
          </View>

          {/* TAB 1: SEND INVITATION FORM */}
          {activeTab === 'invite' && (
            <View style={styles.tabContent}>
              {/* Card 1: Unique Referral Coupon Code (Auto Set) */}
              <View style={[styles.card, glassCard]}>
                <View style={styles.cardHeaderRow}>
                  <Text style={[styles.sectionTitle, { color: tc.cardText }]}>
                    {tx('Your Unique Referral Code', 'तपाईंको रेफरल कोड')}
                  </Text>
                  <View style={[styles.badgePill, { backgroundColor: tc.primarySoft }]}>
                    <Text style={[styles.badgeText, { color: tc.primary }]}>{tx('Auto-Generated', 'स्वतः बनेको')}</Text>
                  </View>
                </View>

                <View style={[styles.codeDisplayBox, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
                  <Ionicons name="pricetag-outline" size={24} color={tc.primary} />
                  <Text style={[styles.couponCodeText, { color: tc.cardText }]} selectable>
                    {couponCode || (loading ? tx('GENERATING...', 'बन्दै छ...') : tx('UNAVAILABLE', 'अनुपलब्ध'))}
                  </Text>
                  <TouchableOpacity
                    style={[styles.copyBtn, { backgroundColor: copiedCode ? tc.success : tc.primary, opacity: couponCode ? 1 : 0.5 }]}
                    onPress={handleCopyCode}
                    disabled={!couponCode}
                    accessibilityRole="button"
                    accessibilityLabel={tx('Copy coupon code', 'कोड प्रतिलिपि गर्नुहोस्')}
                  >
                    <Ionicons
                      name={copiedCode ? 'checkmark' : 'copy-outline'}
                      size={16}
                      color={tc.onPrimary}
                    />
                    <Text style={[styles.copyBtnText, { color: tc.onPrimary }]}>{copiedCode ? tx('Copied', 'प्रतिलिपि भयो') : tx('Copy', 'प्रतिलिपि')}</Text>
                  </TouchableOpacity>
                </View>
                <Text style={[styles.codeHelpText, { color: tc.mutedText }]}>
                  {couponCode
                    ? tx('Your unique referral code is linked to your account.', 'तपाईंको रेफरल कोड तपाईंको खातासँग जोडिएको छ।')
                    : dashboardError
                    ? tx('Referral codes are temporarily unavailable. Please try again later.', 'रेफरल कोड अस्थायी रूपमा अनुपलब्ध छ। पछि फेरि प्रयास गर्नुहोस्।')
                    : tx('A unique referral code is generated for your account.', 'तपाईंको खाताको लागि रेफरल कोड बनाइन्छ।')}
                </Text>
              </View>

              {/* Card 2: Inviter Name & Friend WhatsApp Input Form */}
              <View style={[styles.card, glassCard]}>
                <Text style={[styles.sectionTitle, { color: tc.cardText, marginBottom: 12 }]}>
                  {tx('Send WhatsApp Invitation', 'WhatsApp निमन्त्रणा पठाउनुहोस्')}
                </Text>

                {/* 1. Inviter Name (Auto Set) */}
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: tc.mutedText }]}>
                    {tx('Invited By (Auto Set)', 'निमन्त्रक (स्वतः)')}
                  </Text>
                  <View style={[styles.readOnlyField, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
                    <Ionicons name="person-outline" size={18} color={tc.primary} />
                    <Text style={[styles.readOnlyText, { color: tc.cardText }]}>
                      {inviterName || tx('You (NSL Player)', 'तपाईं (NSL खेलाडी)')}
                    </Text>
                    <View style={[styles.lockBadge, { backgroundColor: tc.cardBg }]}>
                      <Ionicons name="lock-closed-outline" size={12} color={tc.mutedText} />
                    </View>
                  </View>
                </View>

                {/* 2. Friend WhatsApp Number (Input asked from user) */}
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
                    leftIcon="logo-whatsapp"
                    hint={tx('Enter 10-digit Nepali mobile number', '१० अङ्कको नेपाली मोबाइल नम्बर लेख्नुहोस्')}
                  />
                </View>

                {/* 3. Default Message (Auto Set) */}
                <View style={styles.fieldGroup}>
                  <View style={styles.messageHeaderRow}>
                    <Text style={[styles.fieldLabel, { color: tc.mutedText }]}>
                      {tx('Default Message (Auto Set)', 'पूर्वनिर्धारित सन्देश (स्वतः)')}
                    </Text>
                    <TouchableOpacity onPress={handleCopyMessage} disabled={!defaultMessage || !couponCode}>
                      <Text style={[styles.copyLinkText, { color: tc.textAccent }]}>
                        {copiedMsg ? tx('Message Copied!', 'सन्देश प्रतिलिपि भयो!') : tx('Copy Text', 'पाठ प्रतिलिपि')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <View style={[styles.messageBubble, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color={tc.textAccent} style={styles.msgIcon} />
                    <Text style={[styles.messageText, { color: tc.cardText }]}>
                      {defaultMessage}
                    </Text>
                  </View>
                </View>

                {formError && (
                  <View style={[styles.errorBox, { backgroundColor: tc.dangerSoft }]}>
                    <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                    <Text style={[styles.errorBoxText, { color: tc.danger }]}>{formError}</Text>
                  </View>
                )}

                <RateLimitFeedback
                  isRateLimited={rateLimit.isRateLimited}
                  remainingSeconds={rateLimit.remainingSeconds}
                />

                {/* Action Buttons */}
                <View style={styles.actionRow}>
                  <Button
                    label={rateLimit.isRateLimited ? tx(`Wait ${rateLimit.formatRemainingTime()}`, `${rateLimit.formatRemainingTime()} पर्खनुहोस्`) : tx('Send via WhatsApp', 'WhatsApp मार्फत पठाउनुहोस्')}
                    variant="primary"
                    size="lg"
                    onPress={handleSendInvitation}
                    loading={sending}
                    disabled={sending || rateLimit.isRateLimited || !recipientPhone.trim() || !couponCode}
                  />

                  <TouchableOpacity
                    style={[styles.openDirectBtn, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}
                    onPress={() => handleOpenWhatsAppDirect()}
                    disabled={!couponCode}
                  >
                    <Ionicons name="open-outline" size={18} color={tc.primary} />
                    <Text style={[styles.openDirectText, { color: tc.primary }]}>
                      {tx('Share Directly in WhatsApp', 'WhatsApp मा सिधै बाँड्नुहोस्')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Info & Rules Box */}
              <View style={[styles.rulesBox, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
                <Ionicons name="shield-checkmark-outline" size={22} color={tc.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rulesTitle, { color: tc.cardText }]}>{tx('How It Works', 'कसरी काम गर्छ')}</Text>
                  <Text style={[styles.rulesBody, { color: tc.mutedText }]}>
                    {tx('1. Send the invitation with your unique coupon code to a friend.', '१. तपाईंको कोडसहित साथीलाई निमन्त्रणा पठाउनुहोस्।')}{'\n'}
                    {tx('2. Friend signs up for Nepal Sport League entering your code.', '२. साथीले तपाईंको कोड भरेर नेपाल स्पोर्ट लिगमा साइन अप गर्छ।')}{'\n'}
                    {tx('3. Once they verify their phone via WhatsApp OTP and finish setup, you get 50 points and they get 50 bonus points (1 point = Rs 1)!', '३. उनीहरूले WhatsApp OTPबाट फोन प्रमाणित गरी सेटअप पूरा गरेपछि तपाईंलाई ५० अंक र उनीहरूलाई ५० बोनस अंक (१ अंक = रु. १) बन्छ!')}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* TAB 2: SENT INVITATIONS HISTORY */}
          {activeTab === 'history' && (
            <View style={styles.tabContent}>
              <View style={[styles.card, glassCard]}>
                <Text style={[styles.sectionTitle, { color: tc.cardText, marginBottom: 12 }]}>
                  {tx('Invitations History', 'निमन्त्रणा इतिहास')}
                </Text>

                {loading ? (
                  <ActivityIndicator size="small" color={tc.primary} style={{ marginVertical: 20 }} />
                ) : !dashboard?.invitations || dashboard.invitations.length === 0 ? (
                  <EmptyState
                    emoji="📨"
                    title={tx('No invitations yet', 'अहिलेसम्म निमन्त्रणा छैन')}
                    subtitle={tx('Invite friends to earn 50 points (Rs 50) per verified registration.', 'प्रत्येक प्रमाणित दर्ताका लागि ५० अंक (रु. ५०) कमाउन साथीहरूलाई निमन्त्रणा गर्नुहोस्।')}
                  />
                ) : (
                  dashboard.invitations.map((inv) => (
                    <View
                      key={inv.id}
                      style={[styles.historyRow, { borderBottomColor: tc.border }]}
                    >
                      <View style={{ flex: 1 }}>
                        <View style={styles.rowTop}>
                          <Text style={[styles.historyPhone, { color: tc.cardText }]}>
                            {inv.recipient_phone_masked || tx('WhatsApp Friend', 'WhatsApp साथी')}
                          </Text>
                          <View
                            style={[
                              styles.statusBadge,
                              inv.status === 'rewarded'
                                ? { backgroundColor: tc.successSoft }
                                : inv.status === 'pending'
                                ? { backgroundColor: tc.warningSoft }
                                : inv.status === 'redeemed'
                                ? { backgroundColor: tc.primarySoft }
                                : { backgroundColor: tc.cardSubtle },
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusBadgeText,
                                {
                                  color:
                                    inv.status === 'rewarded'
                                      ? tc.success
                                      : inv.status === 'pending'
                                      ? tc.warning
                                      : inv.status === 'redeemed'
                                      ? tc.primary
                                      : tc.mutedText,
                                },
                              ]}
                            >
                              {inv.status === 'rewarded'
                                ? tx('✓ Rewarded (50 pts)', '✓ पुरस्कृत (५० अंक)')
                                : inv.status === 'redeemed'
                                ? tx('Signed up (Pending OTP)', 'दर्ता भयो (OTP बाँकी)')
                                : inv.status === 'pending'
                                ? tx('Pending', 'बाँकी')
                                : tx('Expired', 'म्याद सकियो')}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.rowMeta}>
                          <Text style={[styles.historyCode, { color: tc.textAccent }]}>
                            {inv.referral_code}
                          </Text>
                          <Text style={[styles.historyDate, { color: tc.mutedText }]}>
                            {new Date(inv.created_at).toLocaleDateString('en-NP', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </Text>
                        </View>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>
          )}

          {/* TAB 3: REWARD TRANSACTION LEDGER */}
          {activeTab === 'rewards' && (
            <View style={styles.tabContent}>
              <View style={[styles.card, glassCard]}>
                <View style={styles.cardHeaderRow}>
                  <Text style={[styles.sectionTitle, { color: tc.cardText }]}>
                    {tx('Reward Ledger', 'पुरस्कार खाता')}
                  </Text>
                  <Text style={[styles.balancePill, { color: tc.success }]}>
                    {tx('Balance', 'बाँकी')}: {Number(dashboard?.current_balance_points ?? dashboard?.current_balance_npr ?? 0).toFixed(0)} {tx('pts', 'अंक')}
                  </Text>
                </View>

                {loading ? (
                  <ActivityIndicator size="small" color={tc.primary} style={{ marginVertical: 20 }} />
                ) : !dashboard?.reward_transactions || dashboard.reward_transactions.length === 0 ? (
                  <EmptyState
                    emoji="💰"
                    title={tx('No reward transactions yet', 'अहिलेसम्म पुरस्कार कारोबार छैन')}
                    subtitle={tx('Rewards will appear here as soon as your invited friends verify their phone numbers.', 'तपाईंले निमन्त्रणा गरेका साथीहरूले फोन प्रमाणित गरेपछि पुरस्कार यहाँ देखिनेछ।')}
                  />
                ) : (
                  dashboard.reward_transactions.map((txn) => (
                    <View
                      key={txn.id}
                      style={[styles.historyRow, { borderBottomColor: tc.border }]}
                    >
                      <View style={[styles.rewardIconCircle, { backgroundColor: tc.successSoft }]}>
                        <Ionicons name="arrow-down-circle" size={24} color={tc.success} />
                      </View>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <View style={styles.rowTop}>
                          <Text style={[styles.historyPhone, { color: tc.cardText }]}>
                            {tx('Referral Bonus', 'रेफरल बोनस')} ({txn.referred_user_name})
                          </Text>
                          <Text style={[styles.rewardAmount, { color: tc.success }]}>
                            +{Number(txn.amount_points ?? txn.amount_npr ?? 0).toFixed(0)} {tx('pts', 'अंक')}
                          </Text>
                        </View>
                        <View style={styles.rowMeta}>
                          <Text style={[styles.historyCode, { color: tc.mutedText }]}>
                            {tx('Code', 'कोड')}: {txn.referral_code}
                          </Text>
                          <Text style={[styles.historyDate, { color: tc.mutedText }]}>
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
                  ))
                )}
              </View>
            </View>
          )}

          {/* TAB 4: BADGE MILESTONES */}
          {activeTab === 'badges' && (
            <View style={styles.tabContent}>
              <View style={[styles.card, glassCard]}>
                <Text style={[styles.sectionTitle, { color: tc.cardText, marginBottom: 4 }]}>
                  {tx('Badge Milestones', 'ब्याज उपलब्धिहरू')}
                </Text>
                <Text style={{ color: tc.mutedText, fontSize: 12, marginBottom: 14 }}>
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
                    <View
                      key={b.key}
                      style={[styles.badgeRow, { borderBottomColor: tc.border }]}
                    >
                      <View
                        style={[
                          styles.badgeIconCircle,
                          { backgroundColor: pct >= 100 ? tc.successSoft : tc.primarySoft },
                        ]}
                      >
                        <Ionicons
                          name={b.icon}
                          size={22}
                          color={pct >= 100 ? tc.success : tc.primary}
                        />
                      </View>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <View style={styles.rowTop}>
                          <Text style={[styles.historyPhone, { color: tc.cardText }]}>
                            {b.title}
                          </Text>
                          {pct >= 100 ? (
                            <View style={[styles.statusBadge, { backgroundColor: tc.successSoft }]}>
                              <Text style={[styles.statusBadgeText, { color: tc.success }]}>
                                {tx('✓ Unlocked', '✓ खुल्यो')}
                              </Text>
                            </View>
                          ) : b.need > 0 ? (
                            <Text style={{ color: tc.mutedText, fontSize: 11 }}>
                              {Math.min(done, b.need)}/{b.need}
                            </Text>
                          ) : null}
                        </View>
                        <Text style={[styles.badgeDescText, { color: tc.mutedText }]}>
                          {b.desc}
                        </Text>
                        {b.need > 0 && pct < 100 ? (
                          <View style={[styles.badgeProgressTrack, { backgroundColor: tc.cardSubtle }]}>
                            <View
                              style={[
                                styles.badgeProgressFill,
                                { backgroundColor: tc.primary, width: `${pct}%` },
                              ]}
                            />
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  shareIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  bannerCard: {
    margin: 16,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  bannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  bannerIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bannerTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  bannerTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  bannerText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    width: '48.5%',
    padding: 14,
    borderRadius: 14,
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 4,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  tabsRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  activeTabBtn: {
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  tabContent: {
    paddingHorizontal: 16,
    gap: 16,
  },
  card: {
    padding: 16,
    borderRadius: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  codeDisplayBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    gap: 10,
  },
  couponCodeText: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 2,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  codeHelpText: {
    fontSize: 11,
    marginTop: 8,
    lineHeight: 16,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  readOnlyField: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 10,
  },
  readOnlyText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  lockBadge: {
    padding: 4,
    borderRadius: 6,
  },
  messageHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  copyLinkText: {
    fontSize: 11,
    fontWeight: '700',
  },
  messageBubble: {
    flexDirection: 'row',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  msgIcon: {
    marginTop: 2,
  },
  messageText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    gap: 8,
    marginBottom: 12,
  },
  errorBoxText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  actionRow: {
    gap: 10,
    marginTop: 6,
  },
  openDirectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  openDirectText: {
    fontSize: 13,
    fontWeight: '700',
  },
  rulesBox: {
    flexDirection: 'row',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  rulesTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  rulesBody: {
    fontSize: 11.5,
    lineHeight: 17,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  badgeIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDescText: {
    fontSize: 11.5,
    marginTop: 3,
    lineHeight: 16,
  },
  badgeProgressTrack: {
    height: 5,
    borderRadius: 3,
    marginTop: 8,
    overflow: 'hidden',
  },
  badgeProgressFill: {
    height: 5,
    borderRadius: 3,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyPhone: {
    fontSize: 13,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  rowMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  historyCode: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  historyDate: {
    fontSize: 10.5,
  },
  balancePill: {
    fontSize: 12,
    fontWeight: '800',
  },
  rewardIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rewardAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
});
