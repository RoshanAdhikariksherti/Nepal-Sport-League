import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { screenColumn } from '@/lib/responsive';
import { listPerfProps } from '@/lib/list-perf';
import { Button, Card, EmptyState, ErrorState, Pill, Screen, ScreenHeader, Segmented, showToast, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';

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
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (en: string, ne: string) => (language === 'ne' ? ne : en);
  const navigation = useAppNavigation();
  const toast = useToast();
  const { sports } = useSports();

  const [tab, setTab] = useState<'incoming' | 'outgoing'>('incoming');
  const [rows, setRows] = useState<HireRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        list: { padding: 16, paddingBottom: 32 },
        cardGap: { marginBottom: 10 },
        headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
        title: { color: colors.text, fontSize: 15, fontWeight: '800', flex: 1, marginRight: 8 },
        meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
        msg: { color: colors.textSecondary, fontSize: 13, marginTop: 6, lineHeight: 18 },
        actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
      }),
    [colors],
  );

  const load = useCallback(async (isRefresh = false) => {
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
      const { data, error: rpcErr } = await supabase.rpc('list_hire_requests', { p_direction: tab });
      if (rpcErr) throw rpcErr;
      setRows((data ?? []) as HireRequest[]);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tab, language]);

  useFocusEffect(
    useCallback(() => {
      void load(false);
      if (!isSupabaseConfigured) return;
      const scheduled = debounce(() => { void load(false); }, 600);
      const channel = supabase
        .channel('hire-requests-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'player_hire_requests' }, () => scheduled.run())
        .subscribe(realtimeStatusLogger('hire-requests-live'));
      return () => {
        scheduled.cancel();
        void supabase.removeChannel(channel);
      };
    }, [load]),
  );

  const respond = async (id: string, accept: boolean) => {
    if (workingId) return;
    setWorkingId(id);
    const { error: err } = await supabase.rpc('respond_hire_request', { p_request_id: id, p_accept: accept });
    setWorkingId(null);
    if (err) {
      showToast.error(friendlyError(err), tx('Action failed', 'कार्य असफल'));
      return;
    }
    toast.success(accept ? tx('Request accepted!', 'अनुरोध स्वीकार भयो!') : tx('Request declined.', 'अनुरोध अस्वीकार भयो।'));
    void load(true);
  };

  const cancel = async (id: string) => {
    if (workingId) return;
    setWorkingId(id);
    const { error: err } = await supabase.rpc('cancel_hire_request', { p_request_id: id });
    setWorkingId(null);
    if (err) {
      showToast.error(friendlyError(err), tx('Could not cancel', 'रद्द गर्न सकिएन'));
      return;
    }
    toast.success(tx('Request cancelled.', 'अनुरोध रद्द भयो।'));
    void load(true);
  };

  const pillVariant = (s: HireRequest['status']): 'success' | 'danger' | 'warn' => {
    if (s === 'accepted') return 'success';
    if (s === 'declined' || s === 'cancelled') return 'danger';
    return 'warn';
  };

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Hire Requests', 'खेलाडी भाडा अनुरोधहरू')}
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
    >
      <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
        <Segmented
          options={[
            { label: tx('Incoming', 'आएका'), value: 'incoming' },
            { label: tx('Sent', 'पठाइएका'), value: 'outgoing' },
          ]}
          value={tab}
          onChange={(v) => setTab(v as 'incoming' | 'outgoing')}
        />
      </View>

      {loading ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <View style={{ padding: 16 }}>
          <ErrorState
            title={tx('Could not load hire requests', 'अनुरोधहरू लोड गर्न सकिएन')}
            message={error}
            onRetry={() => void load(false)}
          />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, screenColumn]}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
          ListEmptyComponent={
            <EmptyState
              emoji="🤝"
              title={tab === 'incoming' ? tx('No incoming hire requests', 'कुनै आएको अनुरोध छैन') : tx('No sent hire requests', 'कुनै पठाइएको अनुरोध छैन')}
              subtitle={tx(
                'Browse the players directory to invite or hire players for your next match.',
                'आफ्नो अर्को खेलका लागि खेलाडीहरू भाडामा लिन खेलाडी निर्देशिका हेर्नुहोस्।',
              )}
            />
          }
          renderItem={({ item }) => (
            <Card style={styles.cardGap}>
              <View style={styles.headerRow}>
                <Text style={styles.title} numberOfLines={1}>
                  {tab === 'incoming' ? item.requester_name : item.player_name}
                </Text>
                <Pill label={item.status.toUpperCase()} variant={pillVariant(item.status)} />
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
                        onPress={() => void respond(item.id, true)}
                      />
                      <Button
                        block
                        variant="outline"
                        label={tx('Decline', 'अस्वीकार')}
                        disabled={workingId === item.id}
                        onPress={() => void respond(item.id, false)}
                      />
                    </>
                  ) : (
                    <Button
                      block
                      variant="outline"
                      label={tx('Cancel Request', 'अनुरोध रद्द')}
                      loading={workingId === item.id}
                      onPress={() => void cancel(item.id)}
                    />
                  )}
                </View>
              ) : null}
            </Card>
          )}
        />
      )}
    </Screen>
  );
}
