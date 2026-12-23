import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Share,
  Keyboard,
} from 'react-native';
import * as Linking from 'expo-linking';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useThemeColors } from '@/theme/theme-context';
import { createGlassCardStyle } from '@/theme/styles';
import { Button, Screen, Input, EmptyState, RateLimitFeedback } from '@/components/ui';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { normalizeNepalMobile } from '@/lib/phone';
import {
  getReferralDashboardRpc,
  createReferralInvitationRpc,
  evaluateMyBadgesRpc,
  type ReferralDashboardData,
} from '@/lib/rpc';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

function buildSignupUrl(code: string): string {
  const webOrigin = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  if (webOrigin) {
    return `${webOrigin.replace(/\/$/, '')}/auth/signup?invitationCode=${encodeURIComponent(code)}`;
  }
  if (typeof window !== 'undefined' && window.location.origin) {
    return `${window.location.origin}/auth/signup?invitationCode=${encodeURIComponent(code)}`;
  }
  return Linking.createURL('auth/signup', { queryParams: { invitationCode: code } });
}

function buildInvitationMessage(inviterName: string, code: string, friendName?: string): string {
  const greeting = friendName?.trim() ? `Namaste ${friendName.trim()}!` : 'Namaste!';
  const link = buildSignupUrl(code);
  return `${greeting} ${inviterName} has invited you to Nepal Sport League.\nUse referral coupon code: ${code}\nSign up here: ${link}\nComplete setup to earn 50 bonus points (Rs 50)!`;
}

export default function SendInvitationScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const glassCard = useMemo(() => createGlassCardStyle(tc), [tc]);

  const [dashboard, setDashboard] = useState<ReferralDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [activeTab, setActiveTab] = useState<'invite' | 'history' | 'rewards' | 'badges'>('invite');

  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [inviterName, setInviterName] = useState('');
  const [couponCode, setCouponCode] = useState('');

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState(false);
  const [sentConfirmation, setSentConfirmation] = useState<{
    code: string;
    phone: string;
    message: string;
    delivered: boolean;
    rateLimited: boolean;
  } | null>(null);

  const rateLimit = useRateLimit({ actionKey: 'referral_invite', defaultCooldownSeconds: 30 });

  const defaultMessage = useMemo(() => {
    if (!couponCode) return 'Your invitation message will appear when connected.';
    return buildInvitationMessage(inviterName || 'NSL Player', couponCode, recipientName);
  }, [couponCode, inviterName, recipientName]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (!isSupabaseConfigured) {
      setDashboardError(false);
      setInviterName('NSL Player');
      setCouponCode('');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (isRefresh) setRefreshing(true);
    setDashboardError(false);

    try {
      if (isRefresh) {
        void evaluateMyBadgesRpc().catch(() => {
          // Badge re-evaluation is best-effort and must not block dashboard load
        });
      }
      const { data, error } = await getReferralDashboardRpc();
      if (error) throw error;
      if (!data?.active_referral_code) throw new Error('Referral code unavailable');
      setDashboard(data);
      setInviterName(data.inviter_name || 'NSL Player');
      setCouponCode(data.active_referral_code);
    } catch (err) {
      writeDiagnosticLog('referral.loadDashboard', err);
      setDashboardError(true);
      setInviterName((prev) => prev || 'Player');
      setCouponCode('');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return loadDashboard(false);
    });
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  const safeCopy = async (text: string): Promise<boolean> => {
    try {
      await Clipboard.setStringAsync(text);
      return true;
    } catch {
      showNotice('Clipboard access unavailable. Long-press the text to copy.');
      return false;
    }
  };

  const handleCopyCode = async () => {
    if (!couponCode) return;
    if (await safeCopy(couponCode)) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    }
  };

  const handleCopyMessage = async (text = defaultMessage) => {
    if (!couponCode && !text) return;
    if (await safeCopy(text)) {
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2500);
    }
  };

  const handleNativeShare = async () => {
    if (!couponCode) return;
    try {
      await Share.share({
        message: defaultMessage,
        title: 'Join Nepal Sport League',
      });
    } catch {
      // User dismissed share sheet or web share unavailable
      void handleCopyMessage(defaultMessage);
    }
  };

  const handleOpenWhatsAppDirect = (message = defaultMessage, phoneInput = recipientPhone) => {
    const phoneNorm = normalizeNepalMobile(phoneInput);
    const cleanDigits = phoneNorm ? phoneNorm.replace(/^\+/, '') : '';
    const encoded = encodeURIComponent(message);
    const waWebUrl = cleanDigits
      ? `https://wa.me/${cleanDigits}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;

    Linking.openURL(
      cleanDigits
        ? `whatsapp://send?phone=${cleanDigits}&text=${encoded}`
        : `whatsapp://send?text=${encoded}`,
    ).catch(() => {
      Linking.openURL(waWebUrl).catch(async () => {
        const copied = await safeCopy(message);
        showNotice(
          copied
            ? 'WhatsApp could not be opened directly. Message copied to clipboard.'
            : 'WhatsApp could not be opened directly on this device.',
        );
      });
    });
  };

  const handleSendInvitation = async () => {
    Keyboard.dismiss();
    if (!isSupabaseConfigured) {
      setFormError('Backend environment variables are required to send invitations.');
      return;
    }
    if (rateLimit.isRateLimited) {
      setFormError(`Please wait ${rateLimit.formatRemainingTime()} before sending another invite.`);
      return;
    }

    const normPhone = normalizeNepalMobile(recipientPhone);
    if (!normPhone) {
      setFormError('Please enter a valid Nepali WhatsApp number (e.g. 98XXXXXXXX).');
      return;
    }

    setFormError(null);
    setSentConfirmation(null);
    setSending(true);

    try {
      const cleanFriendName = recipientName.trim() || 'Friend';
      const { data: invResult, error: invError } = await createReferralInvitationRpc({
        p_recipient_phone: normPhone,
        p_recipient_name: cleanFriendName,
      });

      if (invError) {
        if (invError.message?.includes('self_invitation_forbidden')) {
          throw new Error('You cannot invite your own phone number.');
        }
        throw invError;
      }

      const registeredCode = invResult?.referral_code;
      if (!registeredCode) {
        throw new Error('A referral coupon code could not be generated. Please try again.');
      }

      const invitationMessage = buildInvitationMessage(
        inviterName || 'NSL Player',
        registeredCode,
        recipientName,
      );
      setCouponCode(registeredCode);

      // Deliver via Edge Function using the already-created code (never call create_referral_invitation twice).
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
                senderName: inviterName || 'NSL Player',
                customMessage: invitationMessage,
              }),
              signal: AbortSignal.timeout(30_000),
            },
          );
          const body = await response.json().catch(() => null);
          if (response.status === 429) {
            edgeRateLimited = true;
            rateLimit.checkAndHandleError(
              typeof body?.error === 'string' ? body.error : 'rate_limited',
            );
          } else if (response.ok && body?.sent === true) {
            edgeDelivered = true;
          }
        } catch {
          // WhatsApp delivery via edge is optional; user can still share directly
        }
      }

      await loadDashboard(true);

      setSentConfirmation({
        code: registeredCode,
        phone: normPhone,
        message: invitationMessage,
        delivered: edgeDelivered,
        rateLimited: edgeRateLimited,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to send invitation. Please try again.';
      setFormError(msg);
      rateLimit.checkAndHandleError(msg);
    } finally {
      setSending(false);
    }
  };

  const unlockedBadgeKeys = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const badge of dashboard?.badges ?? []) {
      map.set(badge.key, Boolean(badge.unlocked));
    }
    return map;
  }, [dashboard?.badges]);

  return (
    <Screen
      header={
        <View style={[styles.header, { backgroundColor: tc.glassBg, borderBottomColor: tc.border }]}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/home'))}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={20} color={tc.cardText} />
          </TouchableOpacity>
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerTitle, { color: tc.cardText }]}>Invite & Earn Rewards</Text>
            <Text style={[styles.headerSubtitle, { color: tc.mutedText }]}>
              Earn 50 points (Rs 50) per verified friend
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.shareIconBtn,
              { backgroundColor: tc.glassSubtle, borderColor: tc.border, opacity: couponCode ? 1 : 0.5 },
            ]}
            onPress={() => void handleNativeShare()}
            disabled={!couponCode}
            accessibilityRole="button"
            accessibilityLabel="Share invitation"
          >
            <Ionicons name="share-social-outline" size={20} color={tc.primary} />
          </TouchableOpacity>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadDashboard(true)}
            tintColor={tc.primary}
          />
        }
      >
        <View style={styles.configWrap}>
          <ConfigNotice feature="Referral invitations" />
        </View>

        {notice && (
          <View style={[styles.noticeBanner, { backgroundColor: tc.primarySoft, borderColor: tc.primary }]}>
            <Ionicons name="information-circle-outline" size={16} color={tc.primary} />
            <Text style={[styles.noticeText, { color: tc.cardText }]}>{notice}</Text>
          </View>
        )}

        <View style={[styles.bannerCard, { backgroundColor: tc.glassBg, borderColor: tc.border }]}>
          <View style={styles.bannerHeader}>
            <View style={[styles.bannerIconBox, { backgroundColor: tc.primarySoft }]}>
              <Ionicons name="gift" size={28} color={tc.primary} />
            </View>
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={[styles.bannerTag, { color: tc.textAccent }]}>REFERRAL PROGRAM</Text>
              <Text style={[styles.bannerTitle, { color: tc.cardText }]}>
                Earn 50 Points (Rs 50) Per Friend
              </Text>
            </View>
          </View>
          <Text style={[styles.bannerText, { color: tc.mutedText }]}>
            Invite friends through WhatsApp. When they sign up with your unique referral code and verify their phone, 50 points (Rs 50) are credited to you AND your friend gets a 50-point welcome bonus. 1 point = Rs 1.
          </Text>
        </View>

        <View style={styles.statsGrid}>
          <View style={[styles.statCard, glassCard]}>
            <Ionicons name="paper-plane-outline" size={20} color={tc.primary} />
            <Text style={[styles.statValue, { color: tc.cardText }]}>
              {dashboard?.total_friends_invited ?? 0}
            </Text>
            <Text style={[styles.statLabel, { color: tc.mutedText }]}>Friends Invited</Text>
          </View>

          <View style={[styles.statCard, glassCard]}>
            <Ionicons name="checkmark-done-circle-outline" size={20} color={tc.success} />
            <Text style={[styles.statValue, { color: tc.cardText }]}>
              {dashboard?.successful_referrals ?? 0}
            </Text>
            <Text style={[styles.statLabel, { color: tc.mutedText }]}>Verified Referrals</Text>
          </View>

          <View style={[styles.statCard, glassCard]}>
            <Ionicons name="hourglass-outline" size={20} color={tc.warning} />
            <Text style={[styles.statValue, { color: tc.cardText }]}>
              {dashboard?.pending_invitations ?? 0}
            </Text>
            <Text style={[styles.statLabel, { color: tc.mutedText }]}>Pending Invites</Text>
          </View>

          <View style={[styles.statCard, glassCard]}>
            <Ionicons name="wallet-outline" size={20} color={tc.textAccent} />
            <Text style={[styles.statValue, { color: tc.textAccent }]}>
              {Number(
                dashboard?.total_rewards_earned_points ?? dashboard?.total_rewards_earned_npr ?? 0,
              ).toFixed(0)}{' '}
              pts
            </Text>
            <Text style={[styles.statLabel, { color: tc.mutedText }]}>Total Earned</Text>
          </View>
        </View>

        <View style={[styles.tabsRow, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}>
          {(
            [
              { key: 'invite', label: 'Send Invite' },
              { key: 'history', label: `Invitations (${dashboard?.invitations?.length ?? 0})` },
              { key: 'rewards', label: 'Ledger' },
              { key: 'badges', label: 'Badges' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabBtn, active && [styles.activeTabBtn, { backgroundColor: tc.primary }]]}
                onPress={() => setActiveTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.tabBtnText, { color: active ? '#ffffff' : tc.mutedText }]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {dashboardError && (
          <View style={[styles.retryBanner, { backgroundColor: tc.dangerSoft, borderColor: tc.danger }]}>
            <Ionicons name="cloud-offline-outline" size={18} color={tc.danger} />
            <Text style={[styles.retryText, { color: tc.danger }]}>
              Could not load your referral dashboard.
            </Text>
            <TouchableOpacity
              style={[styles.retryBtn, { backgroundColor: tc.danger }]}
              onPress={() => void loadDashboard(true)}
              accessibilityRole="button"
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'invite' && (
          <View style={styles.tabContent}>
            <View style={[styles.card, glassCard]}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.sectionTitle, { color: tc.cardText }]}>
                  Your Unique Referral Code
                </Text>
                <View style={[styles.badgePill, { backgroundColor: tc.primarySoft }]}>
                  <Text style={[styles.badgeText, { color: tc.primary }]}>Auto-Generated</Text>
                </View>
              </View>

              <View
                style={[
                  styles.codeDisplayBox,
                  { backgroundColor: tc.glassSubtle, borderColor: tc.border },
                ]}
              >
                <Ionicons name="pricetag-outline" size={24} color={tc.primary} />
                <Text style={[styles.couponCodeText, { color: tc.cardText }]} selectable>
                  {couponCode || (loading ? 'GENERATING...' : 'UNAVAILABLE')}
                </Text>
                <TouchableOpacity
                  style={[
                    styles.copyBtn,
                    { backgroundColor: copiedCode ? tc.success : tc.primary, opacity: couponCode ? 1 : 0.5 },
                  ]}
                  onPress={() => void handleCopyCode()}
                  disabled={!couponCode}
                  accessibilityRole="button"
                  accessibilityLabel="Copy coupon code"
                >
                  <Ionicons name={copiedCode ? 'checkmark' : 'copy-outline'} size={16} color="#ffffff" />
                  <Text style={styles.copyBtnText}>{copiedCode ? 'Copied' : 'Copy'}</Text>
                </TouchableOpacity>
              </View>
              <Text style={[styles.codeHelpText, { color: tc.mutedText }]}>
                {couponCode
                  ? 'Your unique referral code is linked to your account.'
                  : dashboardError
                    ? 'Referral codes are temporarily unavailable. Tap Retry above.'
                    : 'Connect to the backend to generate your referral code.'}
              </Text>
            </View>

            {sentConfirmation && (
              <View
                style={[
                  styles.confirmationCard,
                  { backgroundColor: tc.successSoft, borderColor: tc.success },
                ]}
              >
                <View style={styles.cardHeaderRow}>
                  <View style={styles.confirmTitleRow}>
                    <Ionicons name="checkmark-circle" size={22} color={tc.success} />
                    <Text style={[styles.sectionTitle, { color: tc.cardText }]}>
                      {sentConfirmation.delivered ? 'Invitation Sent!' : 'Invitation Created!'}
                    </Text>
                  </View>
                  <Text style={[styles.confirmCode, { color: tc.primary }]}>
                    {sentConfirmation.code}
                  </Text>
                </View>
                <Text style={[styles.confirmBody, { color: tc.cardText }]}>
                  {sentConfirmation.delivered
                    ? `Referral code ${sentConfirmation.code} was delivered to ${sentConfirmation.phone} via WhatsApp.`
                    : sentConfirmation.rateLimited
                      ? `Referral code ${sentConfirmation.code} is ready, but automated WhatsApp delivery is cooling down. Share it directly below.`
                      : `Referral code ${sentConfirmation.code} is saved for ${sentConfirmation.phone}. Tap Open WhatsApp or Copy Message to share it directly.`}
                </Text>
                <View style={styles.confirmActions}>
                  <Button
                    label="Open WhatsApp"
                    variant="primary"
                    size="md"
                    onPress={() =>
                      handleOpenWhatsAppDirect(sentConfirmation.message, sentConfirmation.phone)
                    }
                  />
                  <Button
                    label="Copy Message"
                    variant="soft"
                    size="md"
                    onPress={() => void handleCopyMessage(sentConfirmation.message)}
                  />
                  <TouchableOpacity
                    style={styles.inviteAnotherBtn}
                    onPress={() => {
                      setSentConfirmation(null);
                      setRecipientPhone('');
                      setRecipientName('');
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.copyLinkText, { color: tc.primary }]}>
                      Invite Another Friend
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={[styles.card, glassCard]}>
              <Text style={[styles.sectionTitle, { color: tc.cardText, marginBottom: 12 }]}>
                Send WhatsApp Invitation
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: tc.mutedText }]}>
                  Invited By (Auto Set)
                </Text>
                <View
                  style={[
                    styles.readOnlyField,
                    { backgroundColor: tc.glassSubtle, borderColor: tc.border },
                  ]}
                >
                  <Ionicons name="person-outline" size={18} color={tc.primary} />
                  <Text style={[styles.readOnlyText, { color: tc.cardText }]}>
                    {inviterName || 'You (NSL Player)'}
                  </Text>
                  <View style={[styles.lockBadge, { backgroundColor: tc.glassBg }]}>
                    <Ionicons name="lock-closed-outline" size={12} color={tc.mutedText} />
                  </View>
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Input
                  label="Friend's Name (Optional)"
                  value={recipientName}
                  onChangeText={setRecipientName}
                  placeholder="e.g. Aarav"
                  autoCapitalize="words"
                  returnKeyType="next"
                  leftIcon="person-add-outline"
                />
              </View>

              <View style={styles.fieldGroup}>
                <Input
                  label="Friend's WhatsApp Number *"
                  value={recipientPhone}
                  onChangeText={(val) => {
                    setRecipientPhone(val);
                    if (formError) setFormError(null);
                  }}
                  placeholder="98XXXXXXXX"
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  onSubmitEditing={() => void handleSendInvitation()}
                  leftIcon="logo-whatsapp"
                  hint="Enter 10-digit Nepali mobile number"
                />
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.messageHeaderRow}>
                  <Text style={[styles.fieldLabel, { color: tc.mutedText }]}>
                    Default Message (Auto Set)
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleCopyMessage(defaultMessage)}
                    disabled={!couponCode}
                  >
                    <Text style={[styles.copyLinkText, { color: tc.textAccent }]}>
                      {copiedMsg ? 'Message Copied!' : 'Copy Text'}
                    </Text>
                  </TouchableOpacity>
                </View>
                <View
                  style={[
                    styles.messageBubble,
                    { backgroundColor: tc.glassSubtle, borderColor: tc.border },
                  ]}
                >
                  <Ionicons
                    name="chatbubble-ellipses-outline"
                    size={18}
                    color={tc.textAccent}
                    style={styles.msgIcon}
                  />
                  <Text style={[styles.messageText, { color: tc.cardText }]} selectable>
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

              <View style={styles.actionRow}>
                <Button
                  label={
                    rateLimit.isRateLimited
                      ? `Wait ${rateLimit.formatRemainingTime()}`
                      : 'Send via WhatsApp'
                  }
                  variant="primary"
                  size="lg"
                  onPress={() => void handleSendInvitation()}
                  loading={sending}
                  disabled={sending || rateLimit.isRateLimited || !recipientPhone.trim() || !couponCode}
                />

                <TouchableOpacity
                  style={[
                    styles.openDirectBtn,
                    {
                      backgroundColor: tc.glassSubtle,
                      borderColor: tc.border,
                      opacity: couponCode ? 1 : 0.5,
                    },
                  ]}
                  onPress={() => handleOpenWhatsAppDirect()}
                  disabled={!couponCode}
                  accessibilityRole="button"
                >
                  <Ionicons name="open-outline" size={18} color={tc.primary} />
                  <Text style={[styles.openDirectText, { color: tc.primary }]}>
                    Share Directly in WhatsApp
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={[styles.rulesBox, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}>
              <Ionicons name="shield-checkmark-outline" size={22} color={tc.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rulesTitle, { color: tc.cardText }]}>How It Works</Text>
                <Text style={[styles.rulesBody, { color: tc.mutedText }]}>
                  1. Send the invitation with your unique coupon code to a friend.{'\n'}
                  2. Friend signs up for Nepal Sport League using your code or link.{'\n'}
                  3. Once they verify their phone via WhatsApp OTP and finish setup, you get 50 points and they get 50 bonus points (1 point = Rs 1)!
                </Text>
              </View>
            </View>
          </View>
        )}

        {activeTab === 'history' && (
          <View style={styles.tabContent}>
            <View style={[styles.card, glassCard]}>
              <Text style={[styles.sectionTitle, { color: tc.cardText, marginBottom: 12 }]}>
                Invitations History
              </Text>

              {loading ? (
                <ActivityIndicator size="small" color={tc.primary} style={{ marginVertical: 20 }} />
              ) : !dashboard?.invitations || dashboard.invitations.length === 0 ? (
                <EmptyState
                  emoji="📨"
                  title="No invitations yet"
                  subtitle="Invite friends to earn 50 points (Rs 50) per verified registration."
                />
              ) : (
                dashboard.invitations.map((inv) => (
                  <View key={inv.id} style={[styles.historyRow, { borderBottomColor: tc.border }]}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.rowTop}>
                        <Text style={[styles.historyPhone, { color: tc.cardText }]}>
                          {inv.recipient_name && inv.recipient_name !== 'Friend'
                            ? `${inv.recipient_name} · ${inv.recipient_phone_masked || 'WhatsApp'}`
                            : inv.recipient_phone_masked || 'WhatsApp Friend'}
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
                                  : { backgroundColor: tc.glassSubtle },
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
                              ? '✓ Rewarded (50 pts)'
                              : inv.status === 'redeemed'
                                ? 'Signed up (Pending OTP)'
                                : inv.status === 'pending'
                                  ? 'Pending'
                                  : 'Expired'}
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

        {activeTab === 'rewards' && (
          <View style={styles.tabContent}>
            <View style={[styles.card, glassCard]}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.sectionTitle, { color: tc.cardText }]}>Reward Ledger</Text>
                <Text style={[styles.balancePill, { color: tc.success }]}>
                  Balance:{' '}
                  {Number(
                    dashboard?.current_balance_points ?? dashboard?.current_balance_npr ?? 0,
                  ).toFixed(0)}{' '}
                  pts
                </Text>
              </View>

              {loading ? (
                <ActivityIndicator size="small" color={tc.primary} style={{ marginVertical: 20 }} />
              ) : !dashboard?.reward_transactions || dashboard.reward_transactions.length === 0 ? (
                <EmptyState
                  emoji="💰"
                  title="No reward transactions yet"
                  subtitle="Rewards will appear here as soon as your invited friends verify their phone numbers."
                />
              ) : (
                dashboard.reward_transactions.map((tx) => (
                  <View key={tx.id} style={[styles.historyRow, { borderBottomColor: tc.border }]}>
                    <View style={[styles.rewardIconCircle, { backgroundColor: tc.successSoft }]}>
                      <Ionicons name="arrow-down-circle" size={24} color={tc.success} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <View style={styles.rowTop}>
                        <Text style={[styles.historyPhone, { color: tc.cardText }]}>
                          Referral Bonus ({tx.referred_user_name})
                        </Text>
                        <Text style={[styles.rewardAmount, { color: tc.success }]}>
                          +{Number(tx.amount_points ?? tx.amount_npr ?? 0).toFixed(0)} pts
                        </Text>
                      </View>
                      <View style={styles.rowMeta}>
                        <Text style={[styles.historyCode, { color: tc.mutedText }]}>
                          Code: {tx.referral_code}
                        </Text>
                        <Text style={[styles.historyDate, { color: tc.mutedText }]}>
                          {new Date(tx.created_at).toLocaleDateString('en-NP', {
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

        {activeTab === 'badges' && (
          <View style={styles.tabContent}>
            <View style={[styles.card, glassCard]}>
              <Text style={[styles.sectionTitle, { color: tc.cardText, marginBottom: 4 }]}>
                Badge Milestones
              </Text>
              <Text style={{ color: tc.mutedText, fontSize: 12, marginBottom: 14 }}>
                Unlock badges as your invites join and play. 1 point = Rs 1.
              </Text>

              {(
                [
                  {
                    key: 'referrals_3',
                    icon: 'people-outline',
                    title: 'Connector',
                    desc: 'Invite 3 friends who join — unlocks a profile badge',
                    need: 3,
                  },
                  {
                    key: 'referrals_5',
                    icon: 'star-outline',
                    title: 'Community Star',
                    desc: 'Invite 5 friends — your profile becomes featured-profile eligible',
                    need: 5,
                  },
                  {
                    key: 'team_referral',
                    icon: 'shield-outline',
                    title: 'Team Builder',
                    desc: 'Invite a whole team (3+ players from one team) — team achievement badge',
                    need: 0,
                  },
                  {
                    key: 'verified_team',
                    icon: 'ribbon-outline',
                    title: 'Verified Captain',
                    desc: 'Lead a registered team with 5+ players and a played match — special recognition',
                    need: 0,
                  },
                ] as const
              ).map((b) => {
                const done = Number(dashboard?.successful_referrals ?? 0);
                const serverUnlocked = unlockedBadgeKeys.get(b.key) === true;
                const pct = serverUnlocked
                  ? 100
                  : b.need > 0
                    ? Math.min(100, Math.round((done / b.need) * 100))
                    : 0;
                const unlocked = serverUnlocked || pct >= 100;

                return (
                  <View key={b.key} style={[styles.badgeRow, { borderBottomColor: tc.border }]}>
                    <View
                      style={[
                        styles.badgeIconCircle,
                        { backgroundColor: unlocked ? tc.successSoft : tc.primarySoft },
                      ]}
                    >
                      <Ionicons
                        name={b.icon}
                        size={22}
                        color={unlocked ? tc.success : tc.primary}
                      />
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <View style={styles.rowTop}>
                        <Text style={[styles.historyPhone, { color: tc.cardText }]}>{b.title}</Text>
                        {unlocked ? (
                          <View style={[styles.statusBadge, { backgroundColor: tc.successSoft }]}>
                            <Text style={[styles.statusBadgeText, { color: tc.success }]}>
                              ✓ Unlocked
                            </Text>
                          </View>
                        ) : b.need > 0 ? (
                          <Text style={{ color: tc.mutedText, fontSize: 11 }}>
                            {Math.min(done, b.need)}/{b.need}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.badgeDescText, { color: tc.mutedText }]}>{b.desc}</Text>
                      {b.need > 0 && !unlocked ? (
                        <View style={[styles.badgeProgressTrack, { backgroundColor: tc.glassSubtle }]}>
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
  headerTextWrap: {
    flex: 1,
    marginLeft: 12,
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
  configWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  retryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  retryText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  retryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  retryBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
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
    fontSize: 11.5,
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
  confirmationCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
  },
  confirmTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  confirmCode: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1,
  },
  confirmBody: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  confirmActions: {
    gap: 8,
    marginTop: 4,
  },
  inviteAnotherBtn: {
    alignItems: 'center',
    paddingVertical: 6,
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
    color: '#ffffff',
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
    fontSize: 12,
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
    flexShrink: 1,
    paddingRight: 8,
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
