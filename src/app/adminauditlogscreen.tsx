import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, Pill, EmptyState, ErrorState, ScreenHeader, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { radii } from '@/theme/colors';
import { useLanguage } from '@/lib/i18n';

type AuditRow = {
  id: number;
  at: string;
  actor: string | null;
  actor_name: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  meta: Record<string, unknown> | null;
};

export default function AdminAuditLogScreen() {
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const toast = useToast();
  const adminState = usePlatformAdmin();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rpcMissing, setRpcMissing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const styles = useMemo(() => StyleSheet.create({
    container: { flex: 1, paddingHorizontal: 16 },
    logCard: { padding: 14, marginBottom: 12, gap: 8 },
    logHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    badgeRow: { flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
    timeText: { fontSize: 11, color: colors.textMuted },
    actionText: { fontSize: 14, fontWeight: '700', color: colors.text },
    actorRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    actorText: { fontSize: 12, color: colors.textSecondary },
    metaBox: { backgroundColor: colors.surfaceAlt, padding: 8, borderRadius: radii.sm },
    metaText: { fontSize: 11, color: colors.textSecondary, fontFamily: 'monospace' },
    blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
    blockedTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text },
    blockedText: { fontSize: 13, textAlign: 'center', color: colors.textMuted },
  }), [colors]);

  const fetchLogs = useCallback(async (isActive: () => boolean, offset = 0) => {
    if (!isSupabaseConfigured || adminState === 'no') {
      if (isActive()) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
      return;
    }
    try {
      setLoadError(null);
      const { data, error } = await supabase.rpc('admin_list_audit_logs', {
        p_action: null,
        p_entity: null,
        p_limit: 50,
        p_offset: offset,
      });
      if (!isActive()) return;
      // RPC not deployed yet (PostgREST PGRST202) — keep the console honest instead of failing.
      if (error && /PGRST202|does not exist|not found/i.test(error.message)) {
        setRpcMissing(true);
        return;
      }
      if (error) throw error;
      setRpcMissing(false);
      const rows = (data ?? []) as AuditRow[];
      setHasMore(rows.length >= 50);
      setLogs((prev) => (offset === 0 ? rows : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))]));
    } catch (err) {
      if (isActive()) {
        const msg = friendlyError(err);
        setLoadError(msg);
        toast.error(msg, tx('Audit Log Error', 'अडिट लग त्रुटि'));
      }
    } finally {
      if (isActive()) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [adminState, toast, tx]);

  useFocusEffect(useCallback(() => {
    if (adminState === 'no') return;
    let active = true;
    setLoading(true);
    void fetchLogs(() => active, 0);
    return () => { active = false; };
  }, [adminState, fetchLogs]));

  const header = (
    <ScreenHeader
      title={tx('Audit Log', 'अडिट लग')}
      left={<Button iconOnly variant="ghost" icon="chevron-back" accessibilityLabel="Go back" onPress={() => navigation.goBack()} />}
      right={<Button iconOnly variant="ghost" icon="refresh" accessibilityLabel="Refresh audit log" onPress={() => { setRefreshing(true); void fetchLogs(() => true, 0); }} />}
    />
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>{tx('Platform Administrators Only', 'केवल प्लेटफर्म व्यवस्थापक')}</Text>
          <Text style={styles.blockedText}>{tx('You must be an admin to view the platform audit log.', 'अडिट लग हेर्न तपाईं व्यवस्थापक हुनुपर्छ।')}</Text>
          <Button label={tx('Go Back', 'फर्कनुहोस्')} variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <View style={styles.container}>
        <FlatList
          data={logs}
          keyExtractor={(item) => String(item.id)}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          onEndReached={() => {
            if (hasMore && !loadingMore && !loading && !rpcMissing) {
              setLoadingMore(true);
              void fetchLogs(() => true, logs.length);
            }
          }}
          onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void fetchLogs(() => true, 0); }} tintColor={colors.accent} />}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 14 }} /> : null
          }
          ListEmptyComponent={
            loading ? (
              <ListSkeleton rows={4} />
            ) : rpcMissing ? (
              <EmptyState
                emoji="📋"
                title={tx('Audit viewer not deployed yet', 'अडिट दर्शक अझै परिनियोजित छैन')}
                subtitle={tx(
                  'Every admin action is already recorded server-side. The read RPC (admin_list_audit_logs) is drafted in supabase/drafts and appears here once applied.',
                  'हरेक व्यवस्थापक कार्य पहिले नै सर्भरमा रेकर्ड हुन्छ। पढ्ने RPC (admin_list_audit_logs) supabase/drafts मा ड्राफ्ट छ, लागू भएपछि यहाँ देखिनेछ।',
                )}
              />
            ) : loadError ? (
              <ErrorState
                title={tx('Could not load audit log', 'अडिट लोड गर्न सकिएन')}
                message={loadError}
                onRetry={() => { setLoading(true); void fetchLogs(() => true, 0); }}
              />
            ) : (
              <EmptyState
                emoji="🗂️"
                title={tx('No audit entries', 'कुनै अडिट प्रविष्टि छैन')}
                subtitle={tx('Admin and moderation actions will appear here as they are performed.', 'व्यवस्थापन कार्यहरू भएपछि यहाँ देखिनेछन्।')}
              />
            )
          }
          renderItem={({ item }) => (
            <Card style={styles.logCard}>
              <View style={styles.logHeader}>
                <View style={styles.badgeRow}>
                  <Pill label={item.action} variant="info" />
                  <Pill label={item.entity} variant="muted" />
                </View>
                <Text style={styles.timeText}>{new Date(item.at).toLocaleString()}</Text>
              </View>

              <View style={styles.actorRow}>
                <Ionicons name="person-outline" size={14} color={colors.textMuted} />
                <Text style={styles.actorText}>
                  {item.actor_name || tx('System / unknown actor', 'प्रणाली / अज्ञात कर्ता')}
                </Text>
              </View>

              {item.entity_id ? (
                <Text style={styles.actorText}>{tx('Entity ID:', 'वस्तु आईडी:')} {item.entity_id.slice(0, 18)}{item.entity_id.length > 18 ? '…' : ''}</Text>
              ) : null}

              {item.meta && Object.keys(item.meta).length > 0 ? (
                <View style={styles.metaBox}>
                  <Text style={styles.metaText}>{JSON.stringify(item.meta)}</Text>
                </View>
              ) : null}
            </Card>
          )}
        />
      </View>
    </Screen>
  );
}
