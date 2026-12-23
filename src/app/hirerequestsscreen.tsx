import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme/theme-context';
import { screenColumn } from '@/lib/responsive';
import { cachedRpc } from '@/lib/queries';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { useNetworkStatus } from '@/hooks/use-network-status';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Screen,
  ScreenHeader,
  Segmented,
  StatusPill,
  VirtualizedList,
  showConfirm,
  showToast,
  useToast,
  type StatusTone,
} from '@/components/ui';

type HireRequest = {
  id: string;
  direction: 'incoming' | 'outgoing';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  match_date: string | null;
  offered_fee_npr: number | null;
  message: string | null;
  created_at: string;
  requester_id: string;
  requester_name: string;
  player_id: string;
  player_name: string;
  team_id: string | null;
  team_name: string | null;
  sport_id: number | null;
};

export default function HireRequestsScreen() {
  const { colors, spacing, radii } = useTheme();
  const { language } = useLanguage();
  const tx = useCallback(
    (en: string, ne: string) => (language === 'ne' ? ne : en),
    [language],
  );
  const navigation = useAppNavigation();
  const toast = useToast();
  const { sports } = useSports();
  const { isOnline } = useNetworkStatus();

  const [tab, setTab] = useState<'incoming' | 'outgoing'>('incoming');
  const [rows, setRows] = useState<HireRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        list: { padding: spacing.base, paddingBottom: spacing.xxl },
        card: { marginBottom: spacing.sm, borderRadius: radii.lg },
        headerRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: spacing.xs + 2,
        },
        title: {
          color: colors.text,
          fontSize: 15,
          fontWeight: '800',
          flex: 1,
          marginRight: spacing.sm,
        },
        meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
        msg: { color: colors.textSecondary, fontSize: 13, marginTop: spacing.xs + 2, lineHeight: 18 },
        actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs + 6 },
        segmentedWrap: { paddingHorizontal: spacing.base, marginBottom: spacing.xs + 4 },
        errorWrap: { padding: spacing.base },
      }),
    [colors, spacing, radii],
  );

  const load = useCallback(
    async (opts?: { refresh?: boolean; forceFresh?: boolean }) => {
      const refresh = opts?.refresh ?? false;
      const forceFresh = opts?.forceFresh ?? false;
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      if (!isSupabaseConfigured) {
        setError(tx('Service temporarily unavailable.', 'सेवा अस्थायी रूपमा अनुपलब्ध छ।'));
        setLoading(false);
        setRefreshing(false);
        return;
      }
      try {
        const { data, error: rpcErr } = await cachedRpc<HireRequest[]>(
          'list_hire_requests',
          { p_direction: tab },
          undefined,
          undefined,
          forceFresh,
        );
        if (rpcErr) throw rpcErr;
        setRows((data ?? []) as HireRequest[]);
      } catch (err) {
        setError(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tab, tx],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useRealtimeChannel({
    name: 'hire-requests-live',
    table: 'player_hire_requests',
    event: '*',
    debounceMs: 600,
    enabled: isSupabaseConfigured,
    onEvent: () => void load({ forceFresh: true }),
  });

  const respond = useCallback(
    async (id: string, accept: boolean) => {
      if (workingId) return;
      setWorkingId(id);
      const { error: err } = await supabase.rpc('respond_hire_request', { p_request_id: id, p_accept: accept });
      setWorkingId(null);
      if (err) {
        showToast.error(friendlyError(err), tx('Action failed', 'कार्य असफल'));
        return;
      }
      toast.success(accept ? tx('Request accepted!', 'अनुरोध स्वीकार भयो!') : tx('Request declined.', 'अनुरोध अस्वीकार भयो।'));
      void load({ refresh: true, forceFresh: true });
    },
    [workingId, tx, toast, load],
  );

  const cancel = useCallback(
    async (id: string) => {
      if (workingId) return;
      setWorkingId(id);
      const { error: err } = await supabase.rpc('cancel_hire_request', { p_request_id: id });
      setWorkingId(null);
      if (err) {
        showToast.error(friendlyError(err), tx('Could not cancel', 'रद्द गर्न सकिएन'));
        return;
      }
      toast.success(tx('Request cancelled.', 'अनुरोध रद्द भयो।'));
      void load({ refresh: true, forceFresh: true });
    },
    [workingId, tx, toast, load],
  );

  const confirmDecline = useCallback(
    async (item: HireRequest) => {
      const name = tab === 'incoming' ? item.requester_name : item.player_name;
      const ok = await showConfirm({
        title: tx('Decline this request?', 'यो अनुरोध अस्वीकार गर्ने?'),
        message: tx(
          `Decline the hire request from ${name}? This cannot be undone.`,
          `${name} बाट आएको भाडा अनुरोध अस्वीकार गर्ने? यो फिर्ता हुँदैन।`,
        ),
        confirmText: tx('Decline', 'अस्वीकार'),
        cancelText: tx('Keep', 'राख्नुहोस्'),
        destructive: true,
      });
      if (ok) void respond(item.id, false);
    },
    [tab, tx, respond],
  );

  const confirmCancel = useCallback(
    async (item: HireRequest) => {
      const ok = await showConfirm({
        title: tx('Cancel this request?', 'यो अनुरोध रद्द गर्ने?'),
        message: tx(
          'Cancel the hire request you sent? This cannot be undone.',
          'तपाईंले पठाएको भाडा अनुरोध रद्द गर्ने? यो फिर्ता हुँदैन।',
        ),
        confirmText: tx('Cancel Request', 'अनुरोध रद्द'),
        cancelText: tx('Keep', 'राख्नुहोस्'),
        destructive: true,
      });
      if (ok) void cancel(item.id);
    },
    [tx, cancel],
  );

  const statusTone = (s: HireRequest['status']): StatusTone => {
    if (s === 'accepted') return 'success';
    if (s === 'declined' || s === 'cancelled') return 'danger';
    return 'warn';
  };

  const keyOf = useCallback((item: HireRequest) => item.id, []);

  const rowAccessibilityLabel = useCallback(
    (item: HireRequest) => {
      const name = tab === 'incoming' ? item.requester_name : item.player_name;
      return tx(
        `${name}, ${item.status}`,
        `${name}, ${item.status}`,
      );
    },
    [tab, tx],
  );

  const renderItem = useCallback(
    (item: HireRequest) => (
      <Card style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.title} numberOfLines={2}>
            {tab === 'incoming' ? item.requester_name : item.player_name}
          </Text>
          <StatusPill label={item.status.toUpperCase()} tone={statusTone(item.status)} />
        </View>
        <Text style={styles.meta}>
          {item.team_name ? `${item.team_name} · ` : ''}
          {item.sport_id ? `${sportName(sports, item.sport_id)} · ` : ''}
          {item.match_date ?? tx('Flexible date', 'लचिलो मिति')}
          {item.offered_fee_npr != null ? ` · NPR ${Number(item.offered_fee_npr).toFixed(0)}` : ''}
        </Text>
        {item.message ? <Text style={styles.msg}>{item.message}</Text> : null}
        {item.status === 'pending' ? (
          <View style={styles.actions}>
            {tab === 'incoming' ? (
              <>
                <Button
                  block
                  label={tx('Accept', 'स्वीकार')}
                  loading={workingId === item.id}
                  disabled={workingId != null && workingId !== item.id}
                  accessibilityLabel={tx(`Accept hire request from ${item.requester_name}`, `${item.requester_name} को अनुरोध स्वीकार`)}
                  onPress={() => void respond(item.id, true)}
                />
                <Button
                  block
                  variant="outline"
                  label={tx('Decline', 'अस्वीकार')}
                  disabled={workingId != null}
                  accessibilityLabel={tx(`Decline hire request from ${item.requester_name}`, `${item.requester_name} को अनुरोध अस्वीकार`)}
                  onPress={() => void confirmDecline(item)}
                />
              </>
            ) : (
              <Button
                block
                variant="outline"
                label={tx('Cancel Request', 'अनुरोध रद्द')}
                loading={workingId === item.id}
                disabled={workingId != null && workingId !== item.id}
                accessibilityLabel={tx(`Cancel hire request to ${item.player_name}`, `${item.player_name} लाई पठाएको अनुरोध रद्द`)}
                onPress={() => void confirmCancel(item)}
              />
            )}
          </View>
        ) : null}
      </Card>
    ),
    [styles, tab, sports, tx, workingId, respond, confirmDecline, confirmCancel],
  );

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Hire Requests', 'खेलाडी भाडा अनुरोधहरू')}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि')}
              onPress={navigation.goBack}
            />
          }
        />
      }
    >
      <View style={styles.segmentedWrap}>
        <Segmented
          options={[
            { label: tx('Incoming', 'आएका'), value: 'incoming' },
            { label: tx('Sent', 'पठाइएका'), value: 'outgoing' },
          ]}
          value={tab}
          onChange={(v) => setTab(v as 'incoming' | 'outgoing')}
        />
      </View>

      {error && rows.length === 0 ? (
        <View style={styles.errorWrap}>
          <ErrorState
            title={tx('Could not load hire requests', 'अनुरोधहरू लोड गर्न सकिएन')}
            message={error}
            retryLabel={tx('Try again', 'फेरि प्रयास')}
            onRetry={() => void load({ forceFresh: true })}
          />
        </View>
      ) : (
        <VirtualizedList<HireRequest>
          data={rows}
          loading={loading}
          error={error}
          onRetry={() => void load({ forceFresh: true })}
          keyOf={keyOf}
          renderItem={renderItem}
          extraData={workingId}
          contentContainerStyle={[styles.list, screenColumn]}
          refreshing={refreshing}
          onRefresh={() => void load({ refresh: true, forceFresh: true })}
          refreshTintColor={colors.primary}
          skeleton={4}
          skeletonVariant="card"
          rowAccessibilityLabel={rowAccessibilityLabel}
          ListEmptyComponent={
            !isOnline && !loading ? (
              <EmptyState
                emoji="📡"
                title={tx('You are offline', 'तपाईं अफलाइन हुनुहुन्छ')}
                subtitle={tx(
                  'Reconnect to load your hire requests.',
                  'अनुरोधहरू लोड गर्न इन्टरनेटमा जडान हुनुहोस्।',
                )}
              />
            ) : (
              <EmptyState
                emoji="🤝"
                title={tab === 'incoming' ? tx('No incoming hire requests', 'कुनै आएको अनुरोध छैन') : tx('No sent hire requests', 'कुनै पठाइएको अनुरोध छैन')}
                subtitle={tx(
                  'Browse the players directory to invite or hire players for your next match.',
                  'आफ्नो अर्को खेलका लागि खेलाडीहरू भाडामा लिन खेलाडी निर्देशिका हेर्नुहोस्।',
                )}
              />
            )
          }
        />
      )}
    </Screen>
  );
}
