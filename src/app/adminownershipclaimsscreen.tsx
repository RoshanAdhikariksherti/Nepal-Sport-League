import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, Modal } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, Pill, EmptyState, ErrorState, ScreenHeader, TextArea, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { radii } from '@/theme/colors';
import { useLanguage } from '@/lib/i18n';

type ClaimRow = {
  id: string;
  ground_id: string;
  ground_name: string;
  claimant_id: string;
  claimant_name: string | null;
  evidence_note: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
};

type FilterTab = 'pending' | 'approved' | 'rejected' | 'all';

export default function AdminOwnershipClaimsScreen() {
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const toast = useToast();
  const adminState = usePlatformAdmin();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

  const [filter, setFilter] = useState<FilterTab>('pending');
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ClaimRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [saving, setSaving] = useState(false);

  const tabLabel = (s: string) => {
    const ne = s === 'pending' ? 'बाँकी' : s === 'approved' ? 'स्वीकृत' : s === 'rejected' ? 'अस्वीकृत' : s === 'cancelled' ? 'रद्द' : s === 'all' ? 'सबै' : s;
    return tx(s.charAt(0).toUpperCase() + s.slice(1), ne);
  };

  const styles = useMemo(() => StyleSheet.create({
    container: { flex: 1, paddingHorizontal: 16 },
    tabRow: { flexDirection: 'row', gap: 8, paddingVertical: 10 },
    tabChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    tabChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    tabText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
    tabTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
    claimCard: { padding: 14, marginBottom: 12, gap: 10 },
    claimHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    groundRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    groundName: { fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 },
    timeText: { fontSize: 11, color: colors.textMuted },
    metaText: { fontSize: 12, color: colors.textSecondary },
    evidenceBox: { backgroundColor: colors.surfaceAlt, padding: 10, borderRadius: radii.sm },
    evidenceLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted, marginBottom: 2 },
    evidenceText: { fontSize: 13, color: colors.text, lineHeight: 18 },
    reviewBox: { backgroundColor: colors.surfaceNeutral, padding: 8, borderRadius: radii.sm, borderLeftWidth: 3, borderLeftColor: colors.accent },
    reviewText: { fontSize: 12, color: colors.text },
    actionRow: { flexDirection: 'row', gap: 8, marginTop: 4, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
    modalContent: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: 18, gap: 12 },
    modalTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text },
    modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
    blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
    blockedTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text },
    blockedText: { fontSize: 13, textAlign: 'center', color: colors.textMuted },
  }), [colors]);

  const fetchClaims = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured || adminState === 'no') {
      if (isActive()) { setLoading(false); setRefreshing(false); }
      return;
    }
    try {
      setLoadError(null);
      const { data, error } = await supabase.rpc('admin_list_ground_ownership_claims', {
        p_status: filter === 'all' ? null : filter,
        p_limit: 100,
        p_offset: 0,
      });
      if (!isActive()) return;
      if (error) throw error;
      setClaims((data ?? []) as ClaimRow[]);
    } catch (err) {
      if (isActive()) {
        const msg = friendlyError(err);
        setLoadError(msg);
        toast.error(msg, tx('Claims Error', 'दाबी त्रुटि'));
      }
    } finally {
      if (isActive()) { setLoading(false); setRefreshing(false); }
    }
  }, [adminState, filter, toast, tx]);

  useFocusEffect(useCallback(() => {
    if (adminState === 'no') return;
    let active = true;
    setLoading(true);
    void fetchClaims(() => active);
    return () => { active = false; };
  }, [adminState, fetchClaims]));

  const reviewClaim = async (claim: ClaimRow, decision: 'approve' | 'reject', reason?: string) => {
    setBusyId(claim.id);
    try {
      const { error } = await supabase.rpc('admin_review_ground_ownership_claim', {
        p_claim_id: claim.id,
        p_decision: decision,
        p_reason: reason?.trim() || null,
      });
      if (error) throw error;
      toast.success(
        decision === 'approve'
          ? tx(`Ownership approved for ${claim.ground_name}.`, `${claim.ground_name} को स्वामित्व स्वीकृत भयो।`)
          : tx(`Ownership claim rejected.`, `स्वामित्व दाबी अस्वीकृत भयो।`),
        tx('Claim Reviewed', 'दाबी समीक्षित'),
      );
      setRejectTarget(null);
      setRejectReason('');
      void fetchClaims(() => true);
    } catch (err) {
      toast.error(friendlyError(err), tx('Review Failed', 'समीक्षा असफल'));
    } finally {
      setBusyId(null);
      setSaving(false);
    }
  };

  const header = (
    <ScreenHeader
      title={tx('Ground Ownership Claims', 'मैदान स्वामित्व दाबी')}
      left={<Button iconOnly variant="ghost" icon="chevron-back" accessibilityLabel="Go back" onPress={() => navigation.goBack()} />}
      right={<Button iconOnly variant="ghost" icon="refresh" accessibilityLabel="Refresh claims" onPress={() => { setRefreshing(true); void fetchClaims(() => true); }} />}
    />
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>{tx('Platform Administrators Only', 'केवल प्लेटफर्म व्यवस्थापक')}</Text>
          <Text style={styles.blockedText}>{tx('You must be an admin to review ground ownership claims.', 'दाबी समीक्षा गर्न तपाईं व्यवस्थापक हुनुपर्छ।')}</Text>
          <Button label={tx('Go Back', 'फर्कनुहोस्')} variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  const tabs: FilterTab[] = ['pending', 'approved', 'rejected', 'all'];

  return (
    <Screen header={header}>
      <View style={styles.container}>
        <View style={styles.tabRow}>
          {tabs.map((tab) => (
            <TouchableOpacity key={tab} style={[styles.tabChip, filter === tab && styles.tabChipActive]} onPress={() => setFilter(tab)}>
              <Text style={[styles.tabText, filter === tab && styles.tabTextActive]}>{tabLabel(tab)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <FlatList
          data={claims}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void fetchClaims(() => true); }} tintColor={colors.accent} />}
          ListEmptyComponent={
            loading ? (
              <ListSkeleton rows={4} />
            ) : loadError ? (
              <ErrorState
                title={tx('Could not load claims', 'दाबीहरू लोड गर्न सकिएन')}
                message={loadError}
                onRetry={() => { setLoading(true); void fetchClaims(() => true); }}
              />
            ) : (
              <EmptyState
                emoji="🏞️"
                title={tx('No ownership claims', 'कुनै स्वामित्व दाबी छैन')}
                subtitle={tx(`There are currently no ${filter === 'all' ? '' : tabLabel(filter).toLowerCase()} claims to review.`, `वर्तमानमा ${filter === 'all' ? '' : tabLabel(filter)} दाबी समीक्षा गर्न छैन।`)}
              />
            )
          }
          renderItem={({ item }) => (
            <Card style={styles.claimCard}>
              <View style={styles.claimHeader}>
                <View style={styles.groundRow}>
                  <Ionicons name="business-outline" size={16} color={colors.accent} />
                  <Text style={styles.groundName}>{item.ground_name}</Text>
                </View>
                <Pill
                  label={tabLabel(item.status)}
                  variant={item.status === 'pending' ? 'warn' : item.status === 'approved' ? 'success' : 'muted'}
                />
              </View>

              <Text style={styles.metaText}>
                {tx('Claimant', 'दाबीकर्ता')}: <Text style={{ fontWeight: '600' }}>{item.claimant_name || tx('Unknown', 'अज्ञात')}</Text> · {new Date(item.created_at).toLocaleDateString()}
              </Text>

              {item.evidence_note ? (
                <View style={styles.evidenceBox}>
                  <Text style={styles.evidenceLabel}>{tx('Evidence provided:', 'प्रमाण:')}</Text>
                  <Text style={styles.evidenceText}>{item.evidence_note}</Text>
                </View>
              ) : null}

              {item.review_note ? (
                <View style={styles.reviewBox}>
                  <Text style={styles.reviewText}>{tx('Review note:', 'समीक्षा नोट:')} {item.review_note}</Text>
                </View>
              ) : null}

              {item.status === 'pending' ? (
                <View style={styles.actionRow}>
                  <Button
                    label={busyId === item.id ? tx('Working…', 'प्रक्रिया हुँदै…') : tx('Approve', 'स्वीकृत')}
                    variant="primary"
                    size="sm"
                    loading={busyId === item.id}
                    onPress={() => void reviewClaim(item, 'approve')}
                  />
                  <Button
                    label={tx('Reject', 'अस्वीकृत')}
                    variant="danger"
                    size="sm"
                    disabled={busyId === item.id}
                    onPress={() => { setRejectTarget(item); setRejectReason(''); }}
                  />
                </View>
              ) : null}
            </Card>
          )}
        />
      </View>

      <Modal
        visible={!!rejectTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{tx('Reject Ownership Claim', 'स्वामित्व दाबी अस्वीकृत')}</Text>
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>
              {tx(`Reject the claim for ${rejectTarget?.ground_name ?? 'this ground'}? The claimant will be notified.`, `${rejectTarget?.ground_name ?? 'यो मैदान'} को दाबी अस्वीकृत गर्ने? दाबीकर्तालाई सूचित गरिनेछ।`)}
            </Text>
            <TextArea
              placeholder={tx('Reason (optional) — e.g. insufficient evidence', 'कारण (वैकल्पिक) — जस्तै: पर्याप्त प्रमाण छैन')}
              value={rejectReason}
              onChangeText={setRejectReason}
            />
            <View style={styles.modalBtns}>
              <Button label={tx('Cancel', 'रद्द')} variant="outline" size="sm" onPress={() => setRejectTarget(null)} />
              <Button
                label={saving ? tx('Saving…', 'सुरक्षित हुँदै…') : tx('Reject Claim', 'दाबी अस्वीकृत')}
                variant="danger"
                size="sm"
                loading={saving}
                onPress={() => {
                  if (rejectTarget) {
                    setSaving(true);
                    void reviewClaim(rejectTarget, 'reject', rejectReason);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
