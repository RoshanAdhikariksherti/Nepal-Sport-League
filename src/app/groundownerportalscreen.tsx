import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { screenColumn } from '@/lib/responsive';
import { listPerfProps } from '@/lib/list-perf';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pill,
  Screen,
  ScreenHeader,
  Segmented,
  useToast,
} from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

type OwnedGround = {
  id: string;
  name: string;
  area_label: string | null;
  verified: boolean;
  verification_requested_at: string | null;
  is_paid: boolean;
  ownership_type: 'public' | 'private';
  hourly_rate_npr: number | null;
  owner_id: string | null;
  pending_count: number;
  confirmed_count: number;
};

type OwnerBooking = {
  id: string;
  ground_id: string;
  ground_name: string;
  user_id: string;
  booker_name: string;
  date: string;
  time_slot: string;
  status: 'pending' | 'confirmed' | 'rejected' | 'cancelled';
  paid_booking: boolean;
  notes: string | null;
  owner_note: string | null;
  created_at: string;
};

type UnclaimedGround = { id: string; name: string; area_label: string | null };

export default function GroundOwnerPortalScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (en: string, ne: string) => (language === 'ne' ? ne : en);
  const navigation = useAppNavigation();
  const toast = useToast();

  const [tab, setTab] = useState<'grounds' | 'bookings'>('grounds');
  const [bookingFilter, setBookingFilter] = useState<'all' | 'pending' | 'confirmed' | 'rejected'>('all');
  const [grounds, setGrounds] = useState<OwnedGround[]>([]);
  const [bookings, setBookings] = useState<OwnerBooking[]>([]);
  const [unclaimed, setUnclaimed] = useState<UnclaimedGround[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);

  // Pricing modal state
  const [editingGround, setEditingGround] = useState<OwnedGround | null>(null);
  const [isPaid, setIsPaid] = useState(false);
  const [hourlyRate, setHourlyRate] = useState('');
  const [savingPricing, setSavingPricing] = useState(false);

  // Claim modal state
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        list: { padding: 16, paddingBottom: 32 },
        cardGap: { marginBottom: 10 },
        headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
        title: { color: colors.text, fontSize: 15, fontWeight: '800', flex: 1, marginRight: 8 },
        meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
        note: { color: colors.textSecondary, fontSize: 12, marginTop: 6 },
        statsRow: { flexDirection: 'row', gap: 12, marginTop: 8, marginBottom: 8 },
        statPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
        statText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
        chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginBottom: 8 },
        chip: {
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
        chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
        chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        chipTextActive: { color: colors.onPrimary },
        modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
        modalSheet: {
          backgroundColor: colors.surface,
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          padding: 16,
          borderWidth: 1,
          borderColor: colors.border,
          gap: 12,
          maxHeight: '80%',
        },
        modalTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
        switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
        input: {
          backgroundColor: colors.surfaceMuted,
          color: colors.text,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          paddingVertical: 10,
          fontSize: 14,
        },
      }),
    [colors],
  );

  const loadPortal = useCallback(async (isRefresh = false) => {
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
      const [gRes, bRes] = await Promise.all([
        supabase.rpc('list_my_owned_grounds'),
        supabase.rpc('list_owner_ground_bookings', {
          p_ground_id: null,
          p_status: bookingFilter,
        }),
      ]);
      if (gRes.error) throw gRes.error;
      if (bRes.error) throw bRes.error;
      setGrounds((gRes.data ?? []) as OwnedGround[]);
      setBookings((bRes.data ?? []) as OwnerBooking[]);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [bookingFilter, language]);

  useFocusEffect(
    useCallback(() => {
      void loadPortal(false);
      if (!isSupabaseConfigured) return;
      const scheduled = debounce(() => { void loadPortal(true); }, 700);
      const channel = supabase
        .channel('ground-owner-bookings')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ground_bookings' }, () => scheduled.run())
        .subscribe(realtimeStatusLogger('ground-owner-bookings'));
      return () => {
        scheduled.cancel();
        void supabase.removeChannel(channel);
      };
    }, [loadPortal]),
  );

  const openClaimModal = async () => {
    setClaimOpen(true);
    try {
      const { data } = await supabase
        .from('grounds')
        .select('id, name, area_label')
        .is('owner_id', null)
        .order('name', { ascending: true })
        .limit(50);
      setUnclaimed((data ?? []) as UnclaimedGround[]);
    } catch {
      setUnclaimed([]);
    }
  };

  const claimGround = async (ground: UnclaimedGround) => {
    if (claimingId) return;
    setClaimingId(ground.id);
    const { error: err } = await supabase.rpc('claim_ground_ownership', { p_ground_id: ground.id });
    setClaimingId(null);
    if (err) {
      Alert.alert(tx('Could not claim ground', 'मैदान दाबी गर्न सकिएन'), friendlyError(err));
      return;
    }
    setClaimOpen(false);
    toast.success(tx(`${ground.name} added to your portal!`, `${ground.name} तपाईंको पोर्टलमा थपियो!`));
    void loadPortal(true);
  };

  const openPricingModal = (ground: OwnedGround) => {
    setEditingGround(ground);
    setIsPaid(ground.is_paid);
    setHourlyRate(ground.hourly_rate_npr != null ? String(ground.hourly_rate_npr) : '');
  };

  const savePricing = async () => {
    if (!editingGround || savingPricing) return;
    const rate = isPaid && hourlyRate.trim() ? Number(hourlyRate.trim()) : null;
    if (isPaid && rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100000)) {
      Alert.alert(tx('Invalid rate', 'अमान्य दर'), tx('Enter a valid hourly rate between 0 and 100,000 NPR.', '० देखि १,००,००० रु. भित्र मान्य दर लेख्नुहोस्।'));
      return;
    }
    setSavingPricing(true);
    const { error: err } = await supabase.rpc('owner_update_ground_pricing', {
      p_ground_id: editingGround.id,
      p_is_paid: isPaid,
      p_ownership_type: isPaid ? 'private' : 'public',
      p_hourly_rate_npr: isPaid ? (rate !== null ? Math.round(rate) : null) : null,
    });
    setSavingPricing(false);
    if (err) {
      Alert.alert(tx('Could not save pricing', 'मूल्य सुरक्षित गर्न सकिएन'), friendlyError(err));
      return;
    }
    setEditingGround(null);
    toast.success(tx('Pricing updated!', 'मूल्य अद्यावधिक भयो!'));
    void loadPortal(true);
  };

  const requestVerification = async (ground: OwnedGround) => {
    if (workingId) return;
    setWorkingId(ground.id);
    const { error: err } = await supabase.rpc('owner_request_ground_verification', {
      p_ground_id: ground.id,
    });
    setWorkingId(null);
    if (err) {
      Alert.alert(tx('Request failed', 'अनुरोध असफल भयो'), friendlyError(err));
      return;
    }
    toast.success(tx('Verification requested!', 'प्रमाणीकरण अनुरोध पठाइयो!'));
    void loadPortal(true);
  };

  const decideBooking = async (booking: OwnerBooking, decision: 'approve' | 'reject') => {
    if (workingId) return;
    setWorkingId(booking.id);
    const { error: err } = await supabase.rpc('owner_decide_ground_booking', {
      p_booking_id: booking.id,
      p_decision: decision,
      p_reason: null,
    });
    setWorkingId(null);
    if (err) {
      Alert.alert(tx('Action failed', 'कार्य असफल'), friendlyError(err));
      return;
    }
    toast.success(
      decision === 'approve'
        ? tx('Booking approved!', 'बुकिङ स्वीकृत भयो!')
        : tx('Booking rejected.', 'बुकिङ अस्वीकार गरियो।'),
    );
    void loadPortal(true);
  };

  const bookingPillVariant = (s: OwnerBooking['status']): 'success' | 'danger' | 'warn' | 'muted' => {
    if (s === 'confirmed') return 'success';
    if (s === 'rejected' || s === 'cancelled') return 'danger';
    if (s === 'pending') return 'warn';
    return 'muted';
  };

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Ground Owner Portal', 'मैदान मालिक पोर्टल')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि')}
              onPress={navigation.goBack}
            />
          }
          right={
            <Button
              iconOnly
              variant="ghost"
              icon="add-circle-outline"
              accessibilityLabel={tx('Claim ground', 'मैदान दाबी गर्नुहोस्')}
              onPress={() => void openClaimModal()}
            />
          }
        />
      }
    >
      <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
        <Segmented
          options={[
            { label: `${tx('My Grounds', 'मेरा मैदान')} (${grounds.length})`, value: 'grounds' },
            { label: `${tx('Bookings', 'बुकिङहरू')} (${bookings.length})`, value: 'bookings' },
          ]}
          value={tab}
          onChange={(v) => setTab(v as 'grounds' | 'bookings')}
        />
      </View>

      {tab === 'bookings' ? (
        <View style={styles.chipRow}>
          {(['all', 'pending', 'confirmed', 'rejected'] as const).map((statusKey) => {
            const active = bookingFilter === statusKey;
            const labelMap = {
              all: tx('All', 'सबै'),
              pending: tx('Pending', 'बाँकी'),
              confirmed: tx('Confirmed', 'पुष्टि'),
              rejected: tx('Rejected', 'अस्वीकृत'),
            };
            return (
              <TouchableOpacity
                key={statusKey}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setBookingFilter(statusKey)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{labelMap[statusKey]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {loading ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <View style={{ padding: 16 }}>
          <ErrorState
            title={tx('Could not load owner portal', 'पोर्टल लोड गर्न सकिएन')}
            message={error}
            onRetry={() => void loadPortal(false)}
          />
        </View>
      ) : tab === 'grounds' ? (
        <FlatList
          data={grounds}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, screenColumn]}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadPortal(true)} />}
          ListEmptyComponent={
            <EmptyState
              emoji="🏟️"
              title={tx('No grounds linked yet', 'अहिलेसम्म कुनै मैदान जोडिएको छैन')}
              subtitle={tx(
                'Claim your ground to manage pricing, request verification, and approve bookings.',
                'मूल्य व्यवस्थापन, प्रमाणीकरण र बुकिङ स्वीकृत गर्न आफ्नो मैदान दाबी गर्नुहोस्।',
              )}
              actions={
                <Button
                  size="sm"
                  label={tx('Claim a Ground', 'मैदान दाबी गर्नुहोस्')}
                  onPress={() => void openClaimModal()}
                />
              }
            />
          }
          renderItem={({ item }) => (
            <Card style={styles.cardGap}>
              <View style={styles.headerRow}>
                <Text style={styles.title} numberOfLines={1}>{item.name}</Text>
                <Pill
                  label={
                    item.verified
                      ? tx('Verified', 'प्रमाणित')
                      : item.verification_requested_at
                        ? tx('Pending Review', 'समीक्षामा')
                        : tx('Unverified', 'अप्रमाणित')
                  }
                  variant={item.verified ? 'success' : item.verification_requested_at ? 'warn' : 'muted'}
                />
              </View>
              <Text style={styles.meta}>
                {item.area_label || tx('Nepal', 'नेपाल')} ·{' '}
                {item.is_paid
                  ? `${tx('Paid', 'सशुल्क')}${item.hourly_rate_npr != null ? ` · NPR ${item.hourly_rate_npr}/hr` : ''}`
                  : tx('Free / Public', 'निःशुल्क / सार्वजनिक')}
              </Text>
              <View style={styles.statsRow}>
                <View style={styles.statPill}>
                  <Ionicons name="time-outline" size={14} color={colors.warningAccent} />
                  <Text style={styles.statText}>
                    {Number(item.pending_count)} {tx('pending', 'बाँकी')}
                  </Text>
                </View>
                <View style={styles.statPill}>
                  <Ionicons name="checkmark-circle-outline" size={14} color={colors.success} />
                  <Text style={styles.statText}>
                    {Number(item.confirmed_count)} {tx('upcoming', 'आगामी')}
                  </Text>
                </View>
              </View>
              <View style={styles.actions}>
                <Button
                  block
                  size="sm"
                  variant="outline"
                  label={tx('Edit Pricing', 'मूल्य सम्पादन')}
                  onPress={() => openPricingModal(item)}
                />
                {!item.verified && !item.verification_requested_at ? (
                  <Button
                    block
                    size="sm"
                    loading={workingId === item.id}
                    label={tx('Request Verify', 'प्रमाणीकरण')}
                    onPress={() => void requestVerification(item)}
                  />
                ) : (
                  <Button
                    block
                    size="sm"
                    variant="outline"
                    label={tx('View Bookings', 'बुकिङ हेर्नुहोस्')}
                    onPress={() => setTab('bookings')}
                  />
                )}
              </View>
            </Card>
          )}
        />
      ) : (
        <FlatList
          data={bookings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, screenColumn]}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadPortal(true)} />}
          ListEmptyComponent={
            <EmptyState
              emoji="📅"
              title={tx('No bookings found', 'कुनै बुकिङ भेटिएन')}
              subtitle={tx(
                'Bookings made on your grounds will appear here in real time.',
                'तपाईंका मैदानमा भएका बुकिङहरू यहाँ तुरुन्तै देखिनेछन्।',
              )}
            />
          }
          renderItem={({ item }) => (
            <Card style={styles.cardGap}>
              <View style={styles.headerRow}>
                <Text style={styles.title} numberOfLines={1}>{item.ground_name}</Text>
                <Pill label={item.status.toUpperCase()} variant={bookingPillVariant(item.status)} />
              </View>
              <Text style={styles.meta}>
                {item.date} · {item.time_slot} · {item.booker_name}
                {item.paid_booking ? ` · ${tx('PAID', 'सशुल्क')}` : ` · ${tx('FREE', 'निःशुल्क')}`}
              </Text>
              {item.notes ? <Text style={styles.note}>{item.notes}</Text> : null}
              {item.status !== 'cancelled' ? (
                <View style={styles.actions}>
                  {item.status !== 'confirmed' ? (
                    <Button
                      block
                      size="sm"
                      loading={workingId === item.id}
                      label={tx('Approve', 'स्वीकृत')}
                      onPress={() => void decideBooking(item, 'approve')}
                    />
                  ) : null}
                  {item.status !== 'rejected' ? (
                    <Button
                      block
                      size="sm"
                      variant="outline"
                      disabled={workingId === item.id}
                      label={tx('Reject', 'अस्वीकार')}
                      onPress={() => void decideBooking(item, 'reject')}
                    />
                  ) : null}
                </View>
              ) : null}
            </Card>
          )}
        />
      )}

      {/* Pricing Modal */}
      <Modal visible={Boolean(editingGround)} transparent animationType="slide" onRequestClose={() => setEditingGround(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.headerRow}>
              <Text style={styles.modalTitle}>{editingGround?.name}</Text>
              <TouchableOpacity onPress={() => setEditingGround(null)} style={{ padding: 6 }}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.note}>{tx('Paid / Private ground (exclusive slots)', 'सशुल्क / निजी मैदान (आरक्षित स्लट)')}</Text>
              <Switch value={isPaid} onValueChange={setIsPaid} />
            </View>
            {isPaid ? (
              <TextInput
                style={styles.input}
                value={hourlyRate}
                onChangeText={setHourlyRate}
                keyboardType="numeric"
                placeholder={tx('Hourly rate in NPR (e.g. 1500)', 'प्रति घण्टा दर रु. (जस्तै १५००)')}
                placeholderTextColor={colors.textPlaceholder}
              />
            ) : null}
            <Button
              block
              loading={savingPricing}
              label={tx('Save Pricing', 'मूल्य सुरक्षित गर्नुहोस्')}
              onPress={() => void savePricing()}
            />
          </View>
        </View>
      </Modal>

      {/* Claim Ground Modal */}
      <Modal visible={claimOpen} transparent animationType="slide" onRequestClose={() => setClaimOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.headerRow}>
              <Text style={styles.modalTitle}>{tx('Claim a Ground', 'मैदान दाबी गर्नुहोस्')}</Text>
              <TouchableOpacity onPress={() => setClaimOpen(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 340 }}>
              {unclaimed.length === 0 ? (
                <Text style={styles.meta}>{tx('No unclaimed grounds available.', 'दाबी गर्न मिल्ने मैदान उपलब्ध छैनन्।')}</Text>
              ) : (
                unclaimed.map((g) => (
                  <Card key={g.id} style={styles.cardGap}>
                    <View style={styles.headerRow}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.title} numberOfLines={1}>{g.name}</Text>
                        <Text style={styles.meta}>{g.area_label || tx('Nepal', 'नेपाल')}</Text>
                      </View>
                      <Button
                        size="sm"
                        loading={claimingId === g.id}
                        label={tx('Claim', 'दाबी')}
                        onPress={() => void claimGround(g)}
                      />
                    </View>
                  </Card>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
