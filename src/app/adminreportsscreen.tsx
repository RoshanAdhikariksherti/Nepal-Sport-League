import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, Alert, TextInput, Modal, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, Pill, EmptyState, ErrorState, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { radii } from '@/theme/colors';

type ReportRow = {
  id: string;
  reporter_id: string;
  reporter_name: string;
  target_type: string;
  target_id: string;
  reason: string;
  details: string | null;
  status: 'open' | 'reviewing' | 'closed';
  admin_note: string | null;
  created_at: string;
};

type FilterTab = 'open' | 'reviewing' | 'closed' | 'all';

export default function AdminReportsScreen() {
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const toast = useToast();
  const adminState = usePlatformAdmin();

  const [filter, setFilter] = useState<FilterTab>('open');
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeReport, setActiveReport] = useState<ReportRow | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [resolving, setResolving] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  const styles = useMemo(() => StyleSheet.create({
    header: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    tabRow: {
      flexDirection: 'row',
      gap: 8,
      paddingVertical: 10,
    },
    tabChip: {
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    tabChipActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    tabText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
      textTransform: 'capitalize',
    },
    tabTextActive: {
      color: colors.onPrimary,
      fontWeight: 'bold',
    },
    reportCard: {
      padding: 14,
      marginBottom: 12,
      gap: 10,
    },
    reportHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    badgeRow: {
      flexDirection: 'row',
      gap: 6,
      alignItems: 'center',
    },
    timeText: {
      fontSize: 11,
      color: colors.textMuted,
    },
    reasonText: {
      fontSize: 14,
      fontWeight: 'bold',
      color: colors.text,
    },
    detailsBox: {
      backgroundColor: colors.surfaceAlt,
      padding: 10,
      borderRadius: radii.sm,
    },
    detailsLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
      marginBottom: 2,
    },
    detailsText: {
      fontSize: 13,
      color: colors.text,
      lineHeight: 18,
    },
    reporterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    reporterText: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    noteBox: {
      backgroundColor: colors.surfaceNeutral,
      padding: 8,
      borderRadius: radii.sm,
      borderLeftWidth: 3,
      borderLeftColor: colors.accent,
    },
    noteText: {
      fontSize: 12,
      color: colors.text,
    },
    actionRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 4,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      padding: 20,
    },
    modalContent: {
      backgroundColor: colors.surface,
      borderRadius: radii.lg,
      padding: 18,
      gap: 12,
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      color: colors.text,
    },
    noteInput: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radii.md,
      padding: 10,
      color: colors.text,
      fontSize: 13,
      minHeight: 80,
      textAlignVertical: 'top',
    },
    modalBtns: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 6,
    },
    blocked: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: 28,
      gap: 10,
    },
    blockedTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      color: colors.text,
    },
    blockedText: {
      fontSize: 13,
      textAlign: 'center',
      color: colors.textMuted,
    },
  }), [colors]);

  const fetchReports = useCallback(async (isActive: () => boolean, offset = 0) => {
    if (!isSupabaseConfigured || adminState === 'no') {
      if (isActive()) {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
      return;
    }
    try {
      setLoadError(null);
      const statusParam = filter === 'all' ? null : filter;
      const { data, error } = await supabase.rpc('admin_list_reports', {
        p_status: statusParam,
        p_limit: 50,
        p_offset: offset,
      });
      if (!isActive()) return;
      if (error) throw error;
      const rows = (data ?? []) as ReportRow[];
      setHasMore(rows.length >= 50);
      setReports((prev) => (offset === 0 ? rows : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))]));
    } catch (err) {
      if (isActive()) {
        const msg = friendlyError(err);
        setLoadError(msg);
        toast.error(msg, 'Reports Error');
      }
    } finally {
      if (isActive()) {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    }
  }, [adminState, filter, toast]);

  useFocusEffect(useCallback(() => {
    if (adminState === 'no') return;
    let active = true;
    setLoading(true);
    void fetchReports(() => active, 0);
    return () => { active = false; };
  }, [adminState, fetchReports]));

  const handleResolveAction = async (reportId: string, newStatus: 'reviewing' | 'closed', note?: string) => {
    setResolving(true);
    try {
      const { error } = await supabase.rpc('admin_resolve_report', {
        p_report_id: reportId,
        p_status: newStatus,
        p_note: note?.trim() || null,
      });
      if (error) throw error;
      toast.success(
        newStatus === 'closed' ? 'Report closed and marked resolved.' : 'Report marked as under review.',
        'Report Updated'
      );
      setModalVisible(false);
      setActiveReport(null);
      setAdminNote('');
      void fetchReports(() => true);
    } catch (err) {
      toast.error(friendlyError(err), 'Update Failed');
    } finally {
      setResolving(false);
    }
  };

  const handleContextualModeration = (report: ReportRow) => {
    if (report.target_type === 'rating') {
      Alert.alert(
        'Moderate Rating',
        'Hide this rating from public profiles and leaderboard calculations?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Hide Rating',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                const { error } = await supabase.rpc('admin_hide_rating', {
                  p_kind: 'player',
                  p_id: report.target_id,
                  p_hidden: true,
                });
                if (error) {
                  Alert.alert('Action failed', friendlyError(error));
                } else {
                  toast.success('Reported rating has been hidden.', 'Rating Moderated');
                  void handleResolveAction(report.id, 'closed', 'Rating hidden by admin');
                }
              })();
            },
          },
        ]
      );
    } else if (report.target_type === 'post') {
      Alert.alert(
        'Delete Post',
        'Permanently delete this reported team post?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete Post',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                const { error } = await supabase.rpc('admin_delete_post', {
                  p_post_id: report.target_id,
                });
                if (error) {
                  Alert.alert('Action failed', friendlyError(error));
                } else {
                  toast.success('Reported post deleted.', 'Post Deleted');
                  void handleResolveAction(report.id, 'closed', 'Post deleted by admin');
                }
              })();
            },
          },
        ]
      );
    } else if (report.target_type === 'user') {
      Alert.alert(
        'Suspend User',
        'Suspend this reported user account and revoke active memberships?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Suspend Account',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                const { error } = await supabase.rpc('admin_set_user_status', {
                  p_user_id: report.target_id,
                  p_status: 'suspended',
                  p_reason: `Suspended following report ${report.id}`,
                });
                if (error) {
                  Alert.alert('Action failed', friendlyError(error));
                } else {
                  toast.success('User account has been suspended.', 'User Suspended');
                  void handleResolveAction(report.id, 'closed', 'User suspended by admin');
                }
              })();
            },
          },
        ]
      );
    }
  };

  const header = (
    <View style={styles.header}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <TouchableOpacity accessibilityRole="button" onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Admin Reports Queue</Text>
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => {
          setRefreshing(true);
          void fetchReports(() => true);
        }}
      >
        <Ionicons name="refresh" size={20} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>Platform Administrators Only</Text>
          <Text style={styles.blockedText}>You must be an admin to access the moderation reports queue.</Text>
          <Button label="Go Back" variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  const tabs: FilterTab[] = ['open', 'reviewing', 'closed', 'all'];

  return (
    <Screen header={header}>
      <View style={styles.container}>
        {/* Filter tabs */}
        <View style={styles.tabRow}>
          {tabs.map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tabChip, filter === tab && styles.tabChipActive]}
              onPress={() => setFilter(tab)}
            >
              <Text style={[styles.tabText, filter === tab && styles.tabTextActive]}>
                {tab}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <FlatList
          data={reports}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          onEndReached={() => {
            if (hasMore && !loadingMore && !loading) {
              setLoadingMore(true);
              void fetchReports(() => true, reports.length);
            }
          }}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void fetchReports(() => true);
              }}
              tintColor={colors.accent}
            />
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 14 }} /> : null
          }
          ListEmptyComponent={
            loading ? (
              <ListSkeleton rows={4} />
            ) : loadError ? (
              <ErrorState
                title="Could not load reports"
                message={loadError}
                onRetry={() => {
                  setLoading(true);
                  void fetchReports(() => true, 0);
                }}
              />
            ) : (
              <EmptyState
                emoji="🛡️"
                title="No reports in queue"
                subtitle={`There are currently no ${filter === 'all' ? '' : filter} moderation reports.`}
              />
            )
          }
          renderItem={({ item }) => (
            <Card style={styles.reportCard}>
                <View style={styles.reportHeader}>
                  <View style={styles.badgeRow}>
                    <Pill
                      label={item.target_type.toUpperCase()}
                      variant={item.target_type === 'user' ? 'danger' : item.target_type === 'post' ? 'info' : 'muted'}
                    />
                    <Pill
                      label={item.status}
                      variant={item.status === 'open' ? 'warn' : item.status === 'reviewing' ? 'info' : 'success'}
                    />
                  </View>
                  <Text style={styles.timeText}>
                    {new Date(item.created_at).toLocaleDateString()}
                  </Text>
                </View>

                <Text style={styles.reasonText}>{item.reason}</Text>

                {item.details ? (
                  <View style={styles.detailsBox}>
                    <Text style={styles.detailsLabel}>Report details:</Text>
                    <Text style={styles.detailsText}>{item.details}</Text>
                  </View>
                ) : null}

                <View style={styles.reporterRow}>
                  <Ionicons name="person-outline" size={14} color={colors.textMuted} />
                  <Text style={styles.reporterText}>
                    Reported by <Text style={{ fontWeight: '600' }}>{item.reporter_name || 'Anonymous'}</Text> · Target ID: {item.target_id.slice(0, 8)}…
                  </Text>
                </View>

                {item.admin_note ? (
                  <View style={styles.noteBox}>
                    <Text style={styles.noteText}>Admin note: {item.admin_note}</Text>
                  </View>
                ) : null}

                {/* Moderation Actions */}
                <View style={styles.actionRow}>
                  {item.target_type === 'user' || item.target_type === 'team' || item.target_type === 'challenge' ? (
                    <Button
                      label="Inspect"
                      variant="outline"
                      size="sm"
                      onPress={() => {
                        if (item.target_type === 'user') navigation.navigate('SinglePlayerProfile', { id: item.target_id });
                        else if (item.target_type === 'team') navigation.navigate('TeamProfileDetail', { id: item.target_id });
                        else if (item.target_type === 'challenge') navigation.navigate('ChallengeDetail', { id: item.target_id });
                      }}
                    />
                  ) : null}

                  {item.status === 'open' ? (
                    <Button
                      label="Mark Reviewing"
                      variant="soft"
                      size="sm"
                      onPress={() => void handleResolveAction(item.id, 'reviewing')}
                    />
                  ) : null}

                  {item.status !== 'closed' ? (
                    <Button
                      label="Resolve & Close"
                      variant="primary"
                      size="sm"
                      onPress={() => {
                        setActiveReport(item);
                        setAdminNote(item.admin_note || '');
                        setModalVisible(true);
                      }}
                    />
                  ) : null}

                  {['rating', 'post', 'user'].includes(item.target_type) && item.status !== 'closed' ? (
                    <Button
                      label={item.target_type === 'rating' ? 'Hide Rating' : item.target_type === 'post' ? 'Delete Post' : 'Suspend User'}
                      variant="danger"
                      size="sm"
                      onPress={() => handleContextualModeration(item)}
                    />
                  ) : null}
                </View>
              </Card>
            )}
          />
      </View>

      {/* Resolution Note Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setModalVisible(false);
          setActiveReport(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Resolve and Close Report</Text>
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>
              Provide an optional note summarizing the moderation resolution:
            </Text>
            <TextInput
              style={styles.noteInput}
              placeholder="e.g. Content inspected and found compliant / Warning issued to author"
              placeholderTextColor={colors.textMuted}
              value={adminNote}
              onChangeText={setAdminNote}
              multiline
            />
            <View style={styles.modalBtns}>
              <Button
                label="Cancel"
                variant="outline"
                size="sm"
                onPress={() => {
                  setModalVisible(false);
                  setActiveReport(null);
                }}
              />
              <Button
                label={resolving ? 'Saving…' : 'Close Report'}
                variant="primary"
                size="sm"
                loading={resolving}
                onPress={() => {
                  if (activeReport) {
                    void handleResolveAction(activeReport.id, 'closed', adminNote);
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
