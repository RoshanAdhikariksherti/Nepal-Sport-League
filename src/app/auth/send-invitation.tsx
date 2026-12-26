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
import { useThemeColors } from '@/theme/theme-context';
import { createCardStyle } from '@/theme/styles';
import { BackButton, Button, Screen, Input, EmptyState, RateLimitFeedback } from '@/components/ui';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import { normalizeNepalMobile } from '@/lib/phone';
import {
  getReferralDashboardRpc,
  createReferralInvitationRpc,
  evaluateMyBadgesRpc,
  type ReferralDashboardData,
} from '@/lib/rpc';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { useLanguage } from '@/lib/i18n';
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

export default function SendInvitationScreen() {
  const tc = useThemeColors();
  const { language, t } = useLanguage();
  const glassCard = useMemo(() => createCardStyle(tc), [tc]);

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
  const [formError, setFormError] = useState<{
    key?: string;
    vars?: Record<string, string | number>;
    raw?: string;
  } | null>(null);
  const [noticeKey, setNoticeKey] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState(false);
  const [sentConfirmation, setSentConfirmation] = useState<{
    code: string;
    phone: string;
    message: string;
    delivered: boolean;
    rateLimited: boolean;
  } | null>(null);

  const rateLimit = useRateLimit({ actionKey: 'referral_invite', defaultCooldownSeconds: 30 });

  const buildInvitationMessage = useCallback(
    (senderName: string, code: string, friendName?: string): string => {
      const greeting = friendName?.trim()
        ? t('auth.sendInvite.greetingWithName', { name: friendName.trim() })
        : t('auth.sendInvite.greetingPlain');
      const link = buildSignupUrl(code);
      return t('auth.sendInvite.inviteMessageBody', {
        greeting,
        inviter: senderName,
        code,
        link,
      });
    },
    [t],
  );

  const defaultMessage = useMemo(() => {
    if (!couponCode) return t('auth.sendInvite.messagePending');
    return buildInvitationMessage(
      inviterName || t('auth.sendInvite.defaultPlayerName'),
      couponCode,
      recipientName,
    );
  }, [buildInvitationMessage, couponCode, inviterName, recipientName, t]);

  const showNotice = useCallback((key: string) => {
    setNoticeKey(key);
    setTimeout(() => {
      setNoticeKey((prev) => (prev === key ? null : prev));
    }, 3000);
  }, []);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (!isSupabaseConfigured) {
      setDashboardError(false);
      setInviterName('');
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
      setInviterName(data.inviter_name || '');
      setCouponCode(data.active_referral_code);
    } catch (err) {
      writeDiagnosticLog('referral.loadDashboard', err);
      setDashboardError(true);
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
      showNotice('auth.sendInvite.clipboardUnavailable');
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
        title: t('auth.sendInvite.shareTitle'),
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
            ? 'auth.sendInvite.whatsappFallbackCopied'
            : 'auth.sendInvite.whatsappFallbackFailed',
        );
      });
    });
  };

  const handleSendInvitation = async () => {
    Keyboard.dismiss();
    if (!isSupabaseConfigured) {
      setFormError({ key: 'auth.sendInvite.backendRequired' });
      return;
    }
    if (rateLimit.isRateLimited) {
      setFormError({
        key: 'auth.sendInvite.waitRateLimit',
        vars: { time: rateLimit.formatRemainingTime() },
      });
      return;
    }

    const normPhone = normalizeNepalMobile(recipientPhone);
    if (!normPhone) {
      setFormError({ key: 'auth.validation.validNepalWhatsapp' });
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
          setFormError({ key: 'auth.sendInvite.selfInviteForbidden' });
          return;
        }
        throw invError;
      }

      const registeredCode = invResult?.referral_code;
      if (!registeredCode) {
        setFormError({ key: 'auth.sendInvite.codeGenFailed' });
        return;
      }

      const senderLabel = inviterName || t('auth.sendInvite.defaultPlayerName');
      const invitationMessage = buildInvitationMessage(
        senderLabel,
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
          const response = await fetchWithTimeout(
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
                senderName: senderLabel,
                customMessage: invitationMessage,
              }),
            },
            30_000,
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
      const msg = err instanceof Error && err.message ? err.message : '';
      if (msg) {
        setFormError({ raw: msg });
        rateLimit.checkAndHandleError(msg);
      } else {
        setFormError({ key: 'auth.sendInvite.sendFailed' });
      }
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

  const resolvedFormError = formError?.key
    ? t(formError.key, formError.vars)
    : formError?.raw ?? null;

  const dateLocale = language === 'ne' ? 'ne-NP' : 'en-NP';

  const badgeMilestones = useMemo(
    () =>
      [
        {
          key: 'referrals_3',
          icon: 'people-outline',
          title: t('auth.sendInvite.badgeConnectorTitle'),
          desc: t('auth.sendInvite.badgeConnectorDesc'),
          need: 3,
        },
        {
          key: 'referrals_5',
          icon: 'star-outline',
          title: t('auth.sendInvite.badgeCommunityStarTitle'),
          desc: t('auth.sendInvite.badgeCommunityStarDesc'),
          need: 5,
        },
        {
          key: 'team_referral',
          icon: 'shield-outline',
          title: t('auth.sendInvite.badgeTeamBuilderTitle'),
          desc: t('auth.sendInvite.badgeTeamBuilderDesc'),
          need: 0,
        },
        {
          key: 'verified_team',
          icon: 'ribbon-outline',
          title: t('auth.sendInvite.badgeVerifiedCaptainTitle'),
          desc: t('auth.sendInvite.badgeVerifiedCaptainDesc'),
          need: 0,
        },
      ] as const,
    [t],
  );

  return (
    <Screen
      scroll={false}
      header={
        <View style={[styles.header, { backgroundColor: tc.cardBg, borderBottomColor: tc.border }]}>
          <BackButton fallback="/(tabs)/home" variant="outline" />
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerTitle, { color: tc.cardText }]}>
              {t('auth.sendInvite.headerTitle')}
            </Text>
            <Text style={[styles.headerSubtitle, { color: tc.mutedText }]}>
              {t('auth.sendInvite.headerSubtitle')}
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.shareIconBtn,
              { backgroundColor: tc.cardSubtle, borderColor: tc.border, opacity: couponCode ? 1 : 0.5 },
            ]}
            onPress={() => void handleNativeShare()}
            disabled={!couponCode}
            accessibilityRole="button"
            accessibilityLabel={t('auth.sendInvite.shareA11y')}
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
          <ConfigNotice feature={t('auth.sendInvite.feature')} />
        </View>

        {noticeKey && (
          <View style={[styles.noticeBanner, { backgroundColor: tc.primarySoft, borderColor: tc.primary }]}>
            <Ionicons name="information-circle-outline" size={16} color={tc.primary} />
            <Text style={[styles.noticeText, { color: tc.cardText }]}>{t(noticeKey)}</Text>
          </View>
        )}

        <View style={[styles.bannerCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
          <View style={styles.bannerHeader}>
            <View style={[styles.bannerIconBox, { backgroundColor: tc.primarySoft }]}>
              <Ionicons name="gift" size={28} color={tc.primary} />
            </View>
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={[styles.bannerTag, { color: tc.textAccent }]}>
                {t('auth.sendInvite.bannerTag')}
              </Text>
              <Text style={[styles.bannerTitle, { color: tc.cardText }]}>
                {t('auth.sendInvite.bannerTitle')}
              </Text>
            </View>
          </View>
          <Text style={[styles.bannerText, { color: tc.mutedText }]}>
            {t('auth.sendInvite.bannerBody')}
          </Text>
        </View>

        <View style={styles.statsGrid}>
          <View style={[styles.statCard, glassCard]}>
            <Ionicons name="paper-plane-outline" size={20} color={tc.primary} />
            <Text style={[styles.statValue, { color: tc.cardText }]}>
              {dashboard?.total_friends_invited ?? 0}
            </Text>
            <Text style={[styles.statLabel, { color: tc.mutedText }]}>
              {t('auth.sendInvite.statInvited')}
            </Text>
          </View>

          <View style={[styles.statCard, glassCard]}>
            <Ionicons name="checkmark-done-circle-outline" size={20} color={tc.success} />
            <Text style={[styles.statValue, { color: tc.cardText }]}>
              {dashboard?.successful_referrals ?? 0}
            </Text>
            <Text style={[styles.statLabel, { color: tc.mutedText }]}>
              {t('auth.sendInvite.statVerified')}
            </Text>
          </View>

          <View style={[styles.statCard, glassCard]}>
            <Ionicons name="hourglass-outline" size={20} color={tc.warning} />
            <Text style={[styles.statValue, { color: tc.cardText }]}>
              {dashboard?.pending_invitations ?? 0}
            </Text>
            <Text style={[styles.statLabel, { color: tc.mutedText }]}>
              {t('auth.sendInvite.statPending')}
            </Text>
          </View>

          <View style={[styles.statCard, glassCard]}>
            <Ionicons name="wallet-outline" size={20} color={tc.textAccent} />
            <Text style={[styles.statValue, { color: tc.textAccent }]}>
              {Number(
                dashboard?.total_rewards_earned_points ?? dashboard?.total_rewards_earned_npr ?? 0,
              ).toFixed(0)}{' '}
              {t('auth.sendInvite.ptsUnit')}
            </Text>
            <Text style={[styles.statLabel, { color: tc.mutedText }]}>
              {t('auth.sendInvite.statEarned')}
            </Text>
          </View>
        </View>

        <View style={[styles.tabsRow, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
          {(
            [
              { key: 'invite', label: t('auth.sendInvite.tabInvite') },
              {
                key: 'history',
                label: t('auth.sendInvite.tabHistory', {
                  count: dashboard?.invitations?.length ?? 0,
                }),
              },
              { key: 'rewards', label: t('auth.sendInvite.tabRewards') },
              { key: 'badges', label: t('auth.sendInvite.tabBadges') },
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
                <Text style={[styles.tabBtnText, { color: active ? tc.onPrimary : tc.mutedText }]}>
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
              {t('auth.sendInvite.dashboardError')}
            </Text>
            <TouchableOpacity
              style={[styles.retryBtn, { backgroundColor: tc.danger }]}
              onPress={() => void loadDashboard(true)}
              accessibilityRole="button"
            >
              <Text style={[styles.retryBtnText, { color: tc.onPrimary }]}>{t('auth.sendInvite.retry')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'invite' && (
          <View style={styles.tabContent}>
            <View style={[styles.card, glassCard]}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.sectionTitle, { color: tc.cardText }]}>
                  {t('auth.sendInvite.yourCodeTitle')}
                </Text>
                <View style={[styles.badgePill, { backgroundColor: tc.primarySoft }]}>
                  <Text style={[styles.badgeText, { color: tc.primary }]}>
                    {t('auth.sendInvite.autoGenerated')}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.codeDisplayBox,
                  { backgroundColor: tc.cardSubtle, borderColor: tc.border },
                ]}
              >
                <Ionicons name="pricetag-outline" size={24} color={tc.primary} />
                <Text style={[styles.couponCodeText, { color: tc.cardText }]} selectable>
                  {couponCode ||
                    (loading
                      ? t('auth.sendInvite.codeGenerating')
                      : t('auth.sendInvite.codeUnavailable'))}
                </Text>
                <TouchableOpacity
                  style={[
                    styles.copyBtn,
                    { backgroundColor: copiedCode ? tc.success : tc.primary, opacity: couponCode ? 1 : 0.5 },
                  ]}
                  onPress={() => void handleCopyCode()}
                  disabled={!couponCode}
                  accessibilityRole="button"
                  accessibilityLabel={t('auth.sendInvite.copyCodeA11y')}
                >
                  <Ionicons name={copiedCode ? 'checkmark' : 'copy-outline'} size={16} color={tc.onPrimary} />
                  <Text style={[styles.copyBtnText, { color: tc.onPrimary }]}>
                    {copiedCode ? t('auth.sendInvite.copied') : t('auth.sendInvite.copy')}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={[styles.codeHelpText, { color: tc.mutedText }]}>
                {couponCode
                  ? t('auth.sendInvite.codeLinkedHelp')
                  : dashboardError
                    ? t('auth.sendInvite.codeRetryHelp')
                    : t('auth.sendInvite.codeConnectHelp')}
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
                      {sentConfirmation.delivered
                        ? t('auth.sendInvite.confirmSentTitle')
                        : t('auth.sendInvite.confirmCreatedTitle')}
                    </Text>
                  </View>
                  <Text style={[styles.confirmCode, { color: tc.primary }]}>
                    {sentConfirmation.code}
                  </Text>
                </View>
                <Text style={[styles.confirmBody, { color: tc.cardText }]}>
                  {sentConfirmation.delivered
                    ? t('auth.sendInvite.confirmDeliveredBody', {
                        code: sentConfirmation.code,
                        phone: sentConfirmation.phone,
                      })
                    : sentConfirmation.rateLimited
                      ? t('auth.sendInvite.confirmRateLimitedBody', {
                          code: sentConfirmation.code,
                        })
                      : t('auth.sendInvite.confirmSavedBody', {
                          code: sentConfirmation.code,
                          phone: sentConfirmation.phone,
                        })}
                </Text>
                <View style={styles.confirmActions}>
                  <Button
                    label={t('auth.sendInvite.openWhatsapp')}
                    variant="primary"
                    size="md"
                    onPress={() =>
                      handleOpenWhatsAppDirect(sentConfirmation.message, sentConfirmation.phone)
                    }
                  />
                  <Button
                    label={t('auth.sendInvite.copyMessage')}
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
                      {t('auth.sendInvite.inviteAnother')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={[styles.card, glassCard]}>
              <Text style={[styles.sectionTitle, { color: tc.cardText, marginBottom: 12 }]}>
                {t('auth.sendInvite.formTitle')}
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: tc.mutedText }]}>
                  {t('auth.sendInvite.invitedByLabel')}
                </Text>
                <View
                  style={[
                    styles.readOnlyField,
                    { backgroundColor: tc.cardSubtle, borderColor: tc.border },
                  ]}
                >
                  <Ionicons name="person-outline" size={18} color={tc.primary} />
                  <Text style={[styles.readOnlyText, { color: tc.cardText }]}>
                    {inviterName ||
                      (dashboardError
                        ? t('auth.sendInvite.playerFallback')
                        : t('auth.sendInvite.youPlayerFallback'))}
                  </Text>
                  <View style={[styles.lockBadge, { backgroundColor: tc.cardBg }]}>
                    <Ionicons name="lock-closed-outline" size={12} color={tc.mutedText} />
                  </View>
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Input
                  label={t('auth.sendInvite.friendNameLabel')}
                  value={recipientName}
                  onChangeText={setRecipientName}
                  placeholder={t('auth.sendInvite.friendNamePlaceholder')}
                  autoCapitalize="words"
                  returnKeyType="next"
                  leftIcon="person-add-outline"
                />
              </View>

              <View style={styles.fieldGroup}>
                <Input
                  label={t('auth.sendInvite.friendWhatsappLabel')}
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
                  hint={t('auth.sendInvite.friendPhoneHint')}
                />
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.messageHeaderRow}>
                  <Text style={[styles.fieldLabel, { color: tc.mutedText }]}>
                    {t('auth.sendInvite.defaultMessageLabel')}
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleCopyMessage(defaultMessage)}
                    disabled={!couponCode}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.copyLinkText, { color: tc.textAccent }]}>
                      {copiedMsg
                        ? t('auth.sendInvite.messageCopied')
                        : t('auth.sendInvite.copyText')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <View
                  style={[
                    styles.messageBubble,
                    { backgroundColor: tc.cardSubtle, borderColor: tc.border },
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

              {resolvedFormError && (
                <View style={[styles.errorBox, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorBoxText, { color: tc.danger }]}>
                    {resolvedFormError}
                  </Text>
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
                      ? t('auth.sendInvite.waitButton', {
                          time: rateLimit.formatRemainingTime(),
                        })
                      : t('auth.sendInvite.sendViaWhatsapp')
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
                      backgroundColor: tc.cardSubtle,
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
                    {t('auth.sendInvite.shareDirectWhatsapp')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={[styles.rulesBox, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
              <Ionicons name="shield-checkmark-outline" size={22} color={tc.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rulesTitle, { color: tc.cardText }]}>
                  {t('auth.sendInvite.howItWorksTitle')}
                </Text>
                <Text style={[styles.rulesBody, { color: tc.mutedText }]}>
                  {t('auth.sendInvite.howItWorksBody')}
                </Text>
              </View>
            </View>
          </View>
        )}

        {activeTab === 'history' && (
          <View style={styles.tabContent}>
            <View style={[styles.card, glassCard]}>
              <Text style={[styles.sectionTitle, { color: tc.cardText, marginBottom: 12 }]}>
                {t('auth.sendInvite.historyTitle')}
              </Text>

              {loading ? (
                <ActivityIndicator size="small" color={tc.primary} style={{ marginVertical: 20 }} />
              ) : !dashboard?.invitations || dashboard.invitations.length === 0 ? (
                <EmptyState
                  emoji="📨"
                  title={t('auth.sendInvite.historyEmptyTitle')}
                  subtitle={t('auth.sendInvite.historyEmptySub')}
                />
              ) : (
                dashboard.invitations.map((inv) => (
                  <View key={inv.id} style={[styles.historyRow, { borderBottomColor: tc.border }]}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.rowTop}>
                        <Text style={[styles.historyPhone, { color: tc.cardText }]}>
                          {inv.recipient_name && inv.recipient_name !== 'Friend'
                            ? `${inv.recipient_name} · ${inv.recipient_phone_masked || 'WhatsApp'}`
                            : inv.recipient_phone_masked ||
                              t('auth.sendInvite.whatsappFriendFallback')}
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
                              ? t('auth.sendInvite.statusRewarded')
                              : inv.status === 'redeemed'
                                ? t('auth.sendInvite.statusRedeemed')
                                : inv.status === 'pending'
                                  ? t('auth.sendInvite.statusPending')
                                  : t('auth.sendInvite.statusExpired')}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.rowMeta}>
                        <Text style={[styles.historyCode, { color: tc.textAccent }]}>
                          {inv.referral_code}
                        </Text>
                        <Text style={[styles.historyDate, { color: tc.mutedText }]}>
                          {new Date(inv.created_at).toLocaleDateString(dateLocale, {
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
                <Text style={[styles.sectionTitle, { color: tc.cardText }]}>
                  {t('auth.sendInvite.ledgerTitle')}
                </Text>
                <Text style={[styles.balancePill, { color: tc.success }]}>
                  {t('auth.sendInvite.balance', {
                    amount: Number(
                      dashboard?.current_balance_points ?? dashboard?.current_balance_npr ?? 0,
                    ).toFixed(0),
                  })}
                </Text>
              </View>

              {loading ? (
                <ActivityIndicator size="small" color={tc.primary} style={{ marginVertical: 20 }} />
              ) : !dashboard?.reward_transactions || dashboard.reward_transactions.length === 0 ? (
                <EmptyState
                  emoji="💰"
                  title={t('auth.sendInvite.ledgerEmptyTitle')}
                  subtitle={t('auth.sendInvite.ledgerEmptySub')}
                />
              ) : (
                dashboard.reward_transactions.map((rewardTx) => (
                  <View key={rewardTx.id} style={[styles.historyRow, { borderBottomColor: tc.border }]}>
                    <View style={[styles.rewardIconCircle, { backgroundColor: tc.successSoft }]}>
                      <Ionicons name="arrow-down-circle" size={24} color={tc.success} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <View style={styles.rowTop}>
                        <Text style={[styles.historyPhone, { color: tc.cardText }]}>
                          {t('auth.sendInvite.referralBonusRow', {
                            name: rewardTx.referred_user_name,
                          })}
                        </Text>
                        <Text style={[styles.rewardAmount, { color: tc.success }]}>
                          +{Number(rewardTx.amount_points ?? rewardTx.amount_npr ?? 0).toFixed(0)}{' '}
                          {t('auth.sendInvite.ptsUnit')}
                        </Text>
                      </View>
                      <View style={styles.rowMeta}>
                        <Text style={[styles.historyCode, { color: tc.mutedText }]}>
                          {t('auth.sendInvite.codePrefix', { code: rewardTx.referral_code })}
                        </Text>
                        <Text style={[styles.historyDate, { color: tc.mutedText }]}>
                          {new Date(rewardTx.created_at).toLocaleDateString(dateLocale, {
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
                {t('auth.sendInvite.badgesTitle')}
              </Text>
              <Text style={{ color: tc.mutedText, fontSize: 12, marginBottom: 14 }}>
                {t('auth.sendInvite.badgesSubtitle')}
              </Text>

              {badgeMilestones.map((b) => {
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
                              {t('auth.sendInvite.badgeUnlocked')}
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
