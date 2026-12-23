import { friendlyError } from '@/lib/errors';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Screen,
  ScreenHeader,
  Select,
  Skeleton,
  TextArea,
  showConfirm,
  useToast,
} from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { loadSports, sportName } from '@/lib/sports';
import { control } from '@/theme/colors';
import { useTheme } from '@/theme/theme-context';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type Spot = {
  spot_post_id: string;
  team_id: string;
  team_name: string;
  sport_id: number;
  sport_name?: string;
  spots: number;
  positions: string[];
  min_skill: string;
  starts_at: string;
  ground_name: string;
  note: string | null;
  my_request_status?: string | null;
  my_request_id?: string | null;
};

export default function AskToPlayScreen() {
  const { colors, radii, spacing, fontSize, fontWeight } = useTheme();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    flex: { flex: 1 },
    content: { paddingBottom: spacing.xxl },
    matchSummary: { marginBottom: spacing.base },
    matchTitle: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.h3 },
    matchLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: control.touchTargetMin },
    matchSub: { color: colors.textSecondary, fontSize: fontSize.small, marginTop: spacing.xs },
    matchNote: { color: colors.textSecondary, fontSize: fontSize.small, marginTop: spacing.sm, fontStyle: 'italic' },
    matchNeeds: { color: colors.accent, fontSize: fontSize.small, marginTop: spacing.sm, fontWeight: fontWeight.semibold },
    dropdownRow: { gap: spacing.md, paddingVertical: spacing.xs, paddingRight: spacing.xs, marginBottom: spacing.sm },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    positionSelect: { width: control.selectRowWidth, marginBottom: 0 },
    label: { color: colors.textSecondary, fontSize: fontSize.note, marginTop: spacing.md, marginBottom: spacing.sm },
    sectionLabel: { color: colors.textSecondary, fontSize: fontSize.note, marginTop: 0 },
    noteBox: { backgroundColor: colors.surfaceAlt, padding: spacing.md, borderRadius: radii.sm2, marginVertical: spacing.base },
    noteText: { color: colors.textMuted, fontSize: fontSize.caption },
    offlineBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.warningSoft, borderRadius: radii.sm2, padding: spacing.md, marginBottom: spacing.base },
    offlineText: { color: colors.warning, fontSize: fontSize.small, fontWeight: fontWeight.medium },
    skeletonWrap: { gap: spacing.md },
  }), [colors, radii, spacing, fontSize, fontWeight]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const { isOnline } = useNetworkStatus();
  const { spotId } = useLocalSearchParams<{ spotId?: string }>();
  const [selectedSpotId, setSelectedSpotId] = useState(spotId ?? '');
  const [availableSpots, setAvailableSpots] = useState<Spot[]>([]);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [position, setPosition] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null);

  const activeSpotId = spotId || selectedSpotId;

  const loadSpot = useCallback(async (isRefresh = false) => {
    if (!isSupabaseConfigured) {
      setSpot(null);
      setLoading(false);
      setRefreshing(false);
      setError(tx('Open spots are temporarily unavailable.', 'खुला स्थानहरू अस्थायी रूपमा अनुपलब्ध छन्।'));
      return;
    }

    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [{ data, error: rpcError }, catalog] = await Promise.all([
        cachedRpc<Spot[]>('search_spots', { p_limit: 50, p_offset: 0 }, undefined, undefined, isRefresh),
        loadSports(),
      ]);

      if (rpcError) throw rpcError;

      const list = ((data ?? []) as Spot[]).map((item) => ({
        ...item,
        sport_name: sportName(catalog, item.sport_id),
      }));
      setAvailableSpots(list);

      if (activeSpotId) {
        const row = list.find((item) => item.spot_post_id === activeSpotId) ?? null;
        if (row) {
          setSpot(row);
          setPosition((prev) => (prev && row.positions.includes(prev) ? prev : row.positions[0] ?? ''));
          if (row.my_request_status === 'pending') {
            if (row.my_request_id) {
              setPendingRequestId(row.my_request_id);
            } else {
              const { data: sessionData } = await supabase.auth.getSession();
              const uid = sessionData.session?.user?.id;
              if (uid) {
                const { data: reqRow } = await supabase
                  .from('spot_requests')
                  .select('id')
                  .eq('spot_post_id', row.spot_post_id)
                  .eq('user_id', uid)
                  .eq('status', 'pending')
                  .maybeSingle();
                setPendingRequestId((reqRow as { id?: string } | null)?.id ?? null);
              }
            }
          } else {
            setPendingRequestId(null);
          }
          setError(null);
        } else {
          setSpot(null);
          setPendingRequestId(null);
          setError(tx('This spot is no longer available.', 'यो स्थान अब उपलब्ध छैन।'));
        }
      } else {
        setSpot(null);
        setPendingRequestId(null);
      }
    } catch (err) {
      setError(friendlyError(err));
      setSpot(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeSpotId, language]);

  useFocusEffect(useCallback(() => {
    void loadSpot(false);
  }, [loadSpot]));

  const submit = async () => {
    if (!spot || sending) return;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      toast.info(tx('Please log in to request an open spot.', 'खुला स्थान अनुरोध गर्न कृपया लग इन गर्नुहोस्।'), tx('Sign in required', 'साइन इन आवश्यक'));
      navigation.navigate('Login');
      return;
    }
    setSending(true);
    try {
      const { error: submitError } = await supabase.rpc('request_spot', {
        p_post_id: spot.spot_post_id,
        p_position: position || null,
        p_message: message.trim() || null,
      });

      if (submitError) {
        const errMsg = friendlyError(submitError);
        toast.error(errMsg, tx('Could not send request', 'अनुरोध पठाउन सकिएन'));
        return;
      }

      invalidateRpc('search_spots');
      toast.success(tx('Your request to play has been sent!', 'तपाईंको खेल्ने अनुरोध पठाइयो!'), tx('Request Sent', 'अनुरोध पठाइयो'));
      navigation.goBack();
    } finally {
      setSending(false);
    }
  };

  const handleWithdraw = async () => {
    if (!spot || withdrawing) return;
    const ok = await showConfirm({
      title: tx('Withdraw request?', 'अनुरोध फिर्ता लिने?'),
      message: tx('Are you sure you want to withdraw your spot request?', 'के तपाईं पक्का आफ्नो खुला स्थान अनुरोध फिर्ता लिन चाहनुहुन्छ?'),
      confirmText: tx('Withdraw', 'फिर्ता लिनुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;

    setWithdrawing(true);
    try {
      let targetRequestId = pendingRequestId ?? spot.my_request_id ?? null;
      if (!targetRequestId) {
        const { data: sessionData } = await supabase.auth.getSession();
        const uid = sessionData.session?.user?.id;
        if (uid) {
          const { data: reqRow } = await supabase
            .from('spot_requests')
            .select('id')
            .eq('spot_post_id', spot.spot_post_id)
            .eq('user_id', uid)
            .eq('status', 'pending')
            .maybeSingle();
          targetRequestId = (reqRow as { id?: string } | null)?.id ?? null;
        }
      }
      if (!targetRequestId) {
        toast.error(tx('Pending request could not be found.', 'बाँकी अनुरोध फेला परेन।'));
        return;
      }
      const { error: withdrawErr } = await supabase.rpc('withdraw_spot_request', {
        p_request_id: targetRequestId,
      });
      if (withdrawErr) {
        toast.error(friendlyError(withdrawErr), tx('Could not withdraw request', 'अनुरोध फिर्ता लिन सकिएन'));
        return;
      }
      invalidateRpc('search_spots');
      setPendingRequestId(null);
      setSpot((prev) => (prev ? { ...prev, my_request_status: 'withdrawn', my_request_id: null } : prev));
      toast.success(tx('Your spot request has been withdrawn.', 'तपाईंको स्थान अनुरोध फिर्ता लिइयो।'), tx('Withdrawn', 'फिर्ता लिइयो'));
    } finally {
      setWithdrawing(false);
    }
  };

  const offlineBanner = !isOnline ? (
    <View style={styles.offlineBanner} accessibilityRole="alert">
      <Text style={styles.offlineText}>
        {tx('You appear to be offline. Showing cached spots.', 'तपाईं अफलाइन देखिनुहुन्छ. भण्डारित स्थानहरू देखाउँदै.')}
      </Text>
    </View>
  ) : null;

  const renderContent = () => {
    if (loading) {
      return (
        <View style={styles.skeletonWrap} accessibilityRole="progressbar" accessibilityLabel={tx('Loading spot details', 'स्थानको विवरण लोड हुँदैछ')}>
          <Skeleton variant="card" height={96} />
          <Skeleton lines={1} height={20} width="60%" />
          <Skeleton lines={1} height={20} width="40%" />
          <Skeleton variant="card" height={80} />
        </View>
      );
    }

    if (error) {
      return (
        <ErrorState
          title={tx('Could not load the spot', 'स्थान लोड गर्न सकिएन')}
          message={error}
          retryLabel={tx('Try Again', 'फेरि प्रयास')}
          onRetry={() => void loadSpot(false)}
        />
      );
    }

    if (!spot) {
      if (availableSpots.length === 0) {
        return (
          <EmptyState
            emoji="🗓️"
            title={tx('No open player spots', 'कुनै खुला खेलाडी स्थान छैन')}
            subtitle={tx('No open player spots are available right now.', 'अहिले कुनै खुला खेलाडी स्थान उपलब्ध छैन।')}
            actions={<Button label={tx('Browse Teams', 'टोलीहरू हेर्नुहोस्')} variant="outline" size="sm" onPress={() => navigation.navigate('TeamDirectory')} />}
          />
        );
      }

      return (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, formColumn]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadSpot(true)} tintColor={colors.accent} />}
        >
          {offlineBanner}
          <Text style={styles.sectionLabel}>{tx('Choose an open match spot to apply', 'आवेदन गर्न खुला खेल स्थान छान्नुहोस्')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
            <Select
              label={tx('Open spot', 'खुला स्थान')}
              style={styles.dropdownItem}
              value={selectedSpotId || null}
              options={availableSpots.map((item) => ({
                value: item.spot_post_id,
                label: `${item.team_name} · ${item.spots} ${tx('open', 'खुला')}`,
                sublabel: `${item.sport_name} · ${new Date(item.starts_at).toLocaleString()} · ${item.ground_name}`,
                icon: 'person-add-outline',
              }))}
              onChange={(value) => {
                const item = availableSpots.find((s) => s.spot_post_id === value);
                if (!item) return;
                setSelectedSpotId(item.spot_post_id);
                setSpot(item);
                setPosition(item.positions[0] ?? '');
              }}
              placeholder={tx('Select a spot', 'स्थान छान्नुहोस्')}
              searchable
            />
          </ScrollView>
        </ScrollView>
      );
    }

    const positionLabels = ['Any', ...spot.positions].filter((value, index, all) => all.indexOf(value) === index);
    const isPendingRequest = spot.my_request_status === 'pending';
    const alreadyRequested = !!spot.my_request_status && spot.my_request_status !== 'withdrawn';
    const submitDisabled = sending || alreadyRequested || withdrawing;
    const submitLabel = sending
      ? tx('Sending…', 'पठाउँदै…')
      : alreadyRequested
        ? `${tx('Request', 'अनुरोध')} ${spot.my_request_status}`
        : tx('Send request', 'अनुरोध पठाउनुहोस्');

    return (
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, formColumn]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadSpot(true)} tintColor={colors.accent} />}
      >
        {offlineBanner}
        <Card style={styles.matchSummary}>
          <Pressable
            style={styles.matchLink}
            onPress={() => navigation.navigate('TeamProfileDetail', { id: spot.team_id })}
            accessibilityRole="button"
            accessibilityLabel={tx(`View ${spot.team_name} team profile`, `${spot.team_name} टोली प्रोफाइल हेर्नुहोस्`)}
          >
            <Text style={styles.matchTitle}>{spot.team_name} →</Text>
          </Pressable>
          <Text style={styles.matchSub}>
            {spot.sport_name} · {new Date(spot.starts_at).toLocaleString()} · {spot.ground_name}
          </Text>
          <Text style={styles.matchNeeds}>
            {spot.spots} {tx('open', 'खुला')} · {spot.positions.join(', ') || tx('Any position', 'कुनै पनि स्थान')} · {spot.min_skill === 'any' ? tx('All skill levels', 'सबै स्तर') : spot.min_skill}
          </Text>
          {spot.note ? <Text style={styles.matchNote}>{spot.note}</Text> : null}
          <GroundLocationActions groundName={spot.ground_name} userLocation={userLocation} compact />
        </Card>

        {!spotId && availableSpots.length > 1 ? (
          <Button
            label={tx('Pick a different open spot', 'अर्को खुला स्थान छान्नुहोस्')}
            variant="outline"
            size="sm"
            onPress={() => { setSelectedSpotId(''); setSpot(null); }}
            style={{ marginBottom: spacing.sm }}
          />
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
          <Select
            label={tx('Position you can play', 'तपाईं खेल्न सक्ने स्थान')}
            placeholder={tx('Any', 'कुनै पनि')}
            style={styles.positionSelect}
            value={position || 'Any'}
            options={positionLabels.map((p) => ({ value: p, label: p === 'Any' ? tx('Any', 'कुनै पनि') : p }))}
            onChange={(v) => setPosition(v === 'Any' ? '' : v)}
          />
        </ScrollView>

        <TextArea
          label={tx('Message to the captain', 'कप्तानलाई सन्देश')}
          maxLength={200}
          value={message}
          onChangeText={setMessage}
          placeholder={tx('Introduce yourself (optional)', 'आफ्नो परिचय दिनुहोस् (वैकल्पिक)')}
          autoCapitalize="sentences"
        />

        <View style={styles.noteBox}>
          <Text style={styles.noteText}>
            {tx('If accepted, you are added to this match only and can join its chat. You do not become a team member.', 'स्वीकार भएमा, तपाईं केवल यही खेलमा थपिनुहुन्छ र यसको कुराकानीमा सामेल हुन सक्नुहुन्छ। तपाईं टोलीका सदस्य बन्नुहुन्न।')}
          </Text>
        </View>

        <Button
          label={submitLabel}
          onPress={() => void submit()}
          loading={sending}
          disabled={submitDisabled}
          block
          accessibilityLabel={tx('Send request to play', 'खेल्न अनुरोध पठाउनुहोस्')}
        />
        {isPendingRequest ? (
          <Button
            label={tx('Withdraw request', 'अनुरोध फिर्ता लिनुहोस्')}
            variant="danger"
            onPress={() => void handleWithdraw()}
            loading={withdrawing}
            disabled={withdrawing}
            block
            style={{ marginTop: spacing.sm }}
            accessibilityLabel={tx('Withdraw spot request', 'स्थान अनुरोध फिर्ता लिनुहोस्')}
          />
        ) : null}
      </ScrollView>
    );
  };

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Ask to play', 'खेल्न अनुरोध')}
          left={<IconButton icon="chevron-back" onPress={navigation.goBack} accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} />}
        />
      }
    >
      {renderContent()}
    </Screen>
  );
}
