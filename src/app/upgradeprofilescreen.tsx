import React, { useCallback, useMemo, useState } from 'react';
import {
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useLanguage } from '@/lib/i18n';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { useThemeColors } from '@/theme/theme-context';
import { control, fontSize, fontWeight, lineHeight, radii, spacing } from '@/theme/colors';
import { Button, Card, ErrorState, Pill, Screen, ScreenHeader, showConfirm, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

type UpgradeStatus = {
  is_premium: boolean;
  premium_expires_at: string | null;
  balance_points: number;
  featured_eligible: boolean;
  featured_enabled: boolean;
  email_verified: boolean;
  phone_verified: boolean;
};

const PLANS = [
  { days: 30, cost: 100, titleEn: 'Monthly Pro', titleNe: 'मासिक प्रो', badgeEn: 'Flexible', badgeNe: 'लचिलो' },
  { days: 90, cost: 250, titleEn: 'Quarterly Pro', titleNe: 'त्रैमासिक प्रो', badgeEn: 'Save 50 pts', badgeNe: '५० अंक बचत' },
  { days: 365, cost: 800, titleEn: 'Yearly Pro', titleNe: 'वार्षिक प्रो', badgeEn: 'Best value', badgeNe: 'सर्वोत्तम' },
] as const;

export default function UpgradeProfileScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (en: string, ne: string) => (language === 'ne' ? ne : en);
  const navigation = useAppNavigation();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();

  const [status, setStatus] = useState<UpgradeStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redeemingDays, setRedeemingDays] = useState<number | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        cardGap: { marginBottom: spacing.md },
        heroHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
        heroTitle: { color: colors.text, fontSize: fontSize.h2, fontWeight: fontWeight.extrabold },
        heroSub: { color: colors.textMuted, fontSize: fontSize.note, lineHeight: fontSize.note * lineHeight.normal },
        row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
        rowLabel: { color: colors.textSecondary, fontSize: fontSize.note, flex: 1 },
        rowLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
        pointsRow: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
        pointsNum: { color: colors.accent, fontSize: fontSize.h1, fontWeight: fontWeight.extrabold },
        planHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
        planTitle: { color: colors.text, fontSize: fontSize.h3, fontWeight: fontWeight.extrabold },
        planCost: { color: colors.textMuted, fontSize: fontSize.note, marginTop: spacing.xs },
        sectionTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: fontWeight.extrabold, marginTop: spacing.sm, marginBottom: spacing.sm },
        actionsRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
        offlineBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, marginBottom: spacing.md, borderRadius: radii.md, backgroundColor: colors.warningSoft },
        offlineText: { color: colors.text, fontSize: fontSize.note, flex: 1 },
      }),
    [colors],
  );

  const loadStatus = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    if (!isSupabaseConfigured) {
      setError(tx('Service temporarily unavailable.', 'सेवा अस्थायी रूपमा अनुपलब्ध छ।'));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const { data, error: rpcErr } = await cachedRpc<UpgradeStatus>(
        'get_my_profile_upgrade_status',
        undefined,
        undefined,
        undefined,
        isRefresh,
      );
      if (rpcErr) throw rpcErr;
      setStatus(data as UpgradeStatus);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [language]);

  useFocusEffect(
    useCallback(() => {
      void loadStatus(false);
    }, [loadStatus]),
  );

  const redeemPlan = (days: number, cost: number) => {
    if (!status || redeemingDays !== null) return;
    if (Number(status.balance_points) < cost) {
      void (async () => {
        const ok = await showConfirm({
          title: tx('Not enough points', 'अंक पर्याप्त छैन'),
          message: tx(
            `You have ${Math.floor(Number(status.balance_points))} pts. Invite friends to earn 50 pts per referral (1 pt = Rs 1).`,
            `तपाईंसँग ${Math.floor(Number(status.balance_points))} अंक छ। साथी निमन्त्रणा गरेर प्रति रेफरल ५० अंक कमाउनुहोस्।`,
          ),
          confirmText: tx('Invite Friends', 'साथी निमन्त्रणा'),
          cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
        });
        if (ok) navigation.navigate('SendInvitation');
      })();
      return;
    }
    void (async () => {
      const ok = await showConfirm({
        title: tx('Confirm Profile Upgrade', 'प्रोफाइल स्तरोन्नति पुष्टि'),
        message: tx(
          `Spend ${cost} points to activate NSL Pro for ${days} days?`,
          `${days} दिनका लागि NSL प्रो सक्रिय गर्न ${cost} अंक खर्च गर्ने हो?`,
        ),
        confirmText: tx('Upgrade Now', 'अहिले स्तरोन्नति गर्नुहोस्'),
        cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      });
      if (!ok) return;
      setRedeemingDays(days);
      try {
        const { data, error: redeemErr } = await supabase.rpc('redeem_points_for_premium', {
          p_plan_days: days,
        });
        if (redeemErr) throw redeemErr;
        invalidateRpc('get_my_profile_upgrade_status');
        setStatus(data as UpgradeStatus);
        toast.success(tx('Profile upgraded to NSL Pro!', 'प्रोफाइल NSL प्रो मा स्तरोन्नति भयो!'));
      } catch (err) {
        toast.error(friendlyError(err), tx('Upgrade failed', 'स्तरोन्नति असफल भयो'));
      } finally {
        setRedeemingDays(null);
      }
    })();
  };

  return (
    <Screen
      header={
        <ScreenHeader
          title={tx('Upgrade Profile', 'प्रोफाइल स्तरोन्नति')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि')}
              onPress={navigation.goBack}
            />
          }
        />
      }
      scrollViewProps={{
        refreshControl: (
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadStatus(true)} tintColor={colors.accent} />
        ),
      }}
    >
      {loading ? (
        <ListSkeleton rows={4} />
      ) : error || !status ? (
        <ErrorState
          title={tx('Could not load upgrade status', 'स्तरोन्नति स्थिति लोड गर्न सकिएन')}
          message={error ?? tx('Please try again.', 'कृपया फेरि प्रयास गर्नुहोस्।')}
          onRetry={() => void loadStatus(false)}
        />
      ) : (
        <>
          {!isOnline && (
            <View
              style={styles.offlineBanner}
              accessibilityRole="text"
              accessibilityLabel={tx('Offline. Showing last loaded data.', 'अफलाइन। अन्तिम लोड गरिएको डाटा देखाइरहेको छ।')}
            >
              <Ionicons name="cloud-offline-outline" size={control.iconMd} color={colors.warningAccent} />
              <Text style={styles.offlineText}>
                {tx('You are offline. Showing last loaded status.', 'तपाईं अफलाइन हुनुहुन्छ। अन्तिम स्थिति देखाइरहेको छ।')}
              </Text>
            </View>
          )}
          <Card style={styles.cardGap}>
            <View style={styles.heroHead}>
              <Text style={styles.heroTitle}>
                {status.is_premium ? tx('NSL Pro Active', 'NSL प्रो सक्रिय') : tx('Free Player Profile', 'निःशुल्क खेलाडी प्रोफाइल')}
              </Text>
              <Pill
                label={status.is_premium ? tx('PRO', 'प्रो') : tx('FREE', 'निःशुल्क')}
                variant={status.is_premium ? 'success' : 'muted'}
              />
            </View>
            <Text style={styles.heroSub}>
              {status.is_premium && status.premium_expires_at
                ? tx(
                    `Active until ${new Date(status.premium_expires_at).toLocaleDateString()}.`,
                    `${new Date(status.premium_expires_at).toLocaleDateString()} सम्म सक्रिय।`,
                  )
                : tx(
                    'Upgrade with earned NSL points to unlock premium themes, featured placement, and pro profile status.',
                    'कमाइएको NSL अंक प्रयोग गरी प्रिमियम थिम, फिचर्ड प्लेसमेन्ट र प्रो प्रोफाइल स्थिति अनलक गर्नुहोस्।',
                  )}
            </Text>
            <View style={[styles.row, styles.pointsRow]}>
              <Text style={styles.rowLabel}>{tx('Available Points Balance', 'उपलब्ध अंक ब्यालेन्स')}</Text>
              <Text style={styles.pointsNum}>{Math.floor(Number(status.balance_points))} pts</Text>
            </View>
          </Card>

          <Text style={styles.sectionTitle}>{tx('Verification Checklist', 'प्रमाणीकरण सूची')}</Text>
          <Card style={styles.cardGap}>
            <View style={styles.row}>
              <View style={styles.rowLeft}>
                <Ionicons
                  name={status.email_verified ? 'checkmark-circle' : 'ellipse-outline'}
                  size={control.iconMd}
                  color={status.email_verified ? colors.success : colors.textMuted}
                />
                <Text style={styles.rowLabel}>{tx('Email verified', 'इमेल प्रमाणित')}</Text>
              </View>
              <Pill
                label={status.email_verified ? tx('Done', 'पूरा') : tx('Pending', 'बाँकी')}
                variant={status.email_verified ? 'success' : 'muted'}
              />
            </View>
            <View style={styles.row}>
              <View style={styles.rowLeft}>
                <Ionicons
                  name={status.phone_verified ? 'checkmark-circle' : 'ellipse-outline'}
                  size={control.iconMd}
                  color={status.phone_verified ? colors.success : colors.textMuted}
                />
                <Text style={styles.rowLabel}>{tx('WhatsApp / Phone verified', 'ह्वाट्सएप / फोन प्रमाणित')}</Text>
              </View>
              <Pill
                label={status.phone_verified ? tx('Done', 'पूरा') : tx('Pending', 'बाँकी')}
                variant={status.phone_verified ? 'success' : 'muted'}
              />
            </View>
            <View style={styles.row}>
              <View style={styles.rowLeft}>
                <Ionicons
                  name={status.featured_eligible ? 'star' : 'star-outline'}
                  size={control.iconMd}
                  color={status.featured_eligible ? colors.warningAccent : colors.textMuted}
                />
                <Text style={styles.rowLabel}>{tx('Featured profile eligibility (5+ referrals)', 'फिचर्ड प्रोफाइल योग्यता (५+ रेफरल)')}</Text>
              </View>
              <Pill
                label={status.featured_eligible ? tx('Eligible', 'योग्य') : tx('Locked', 'बन्द')}
                variant={status.featured_eligible ? 'success' : 'muted'}
              />
            </View>
          </Card>

          <Text style={styles.sectionTitle}>{tx('Upgrade Plans (Redeem Points)', 'स्तरोन्नति योजनाहरू (अंक साट्नुहोस्)')}</Text>
          {PLANS.map((plan) => (
            <Card key={plan.days} style={styles.cardGap}>
              <View style={styles.planHead}>
                <View>
                  <Text style={styles.planTitle}>{tx(plan.titleEn, plan.titleNe)}</Text>
                  <Text style={styles.planCost}>
                    {plan.days} {tx('days', 'दिन')} · {plan.cost} pts (NPR {plan.cost})
                  </Text>
                </View>
                <Pill label={tx(plan.badgeEn, plan.badgeNe)} variant="info" />
              </View>
              <Button
                block
                variant={Number(status.balance_points) >= plan.cost ? 'primary' : 'outline'}
                loading={redeemingDays === plan.days}
                label={
                  Number(status.balance_points) >= plan.cost
                    ? tx(`Activate for ${plan.cost} pts`, `${plan.cost} अंकमा सक्रिय गर्नुहोस्`)
                    : tx('Earn More Points', 'थप अंक कमाउनुहोस्')
                }
                onPress={() => redeemPlan(plan.days, plan.cost)}
              />
            </Card>
          ))}

          <View style={styles.actionsRow}>
            <Button
              block
              variant="outline"
              label={tx('Verification Status', 'प्रमाणीकरण स्थिति')}
              onPress={() => navigation.navigate('VerifyAccount')}
            />
            <Button
              block
              variant="outline"
              label={tx('Invite & Earn', 'निमन्त्रणा र कमाई')}
              onPress={() => navigation.navigate('SendInvitation')}
            />
          </View>
        </>
      )}
    </Screen>
  );
}
