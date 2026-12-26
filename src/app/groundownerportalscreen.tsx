import React, { useCallback, useMemo, useState } from 'react';
import {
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
import { useBlurOnDeactivate } from '@/hooks/use-blur-on-deactivate';
import { useLanguage } from '@/lib/i18n';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { screenColumn } from '@/lib/responsive';
import { listPerfProps } from '@/lib/list-perf';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { isPaidBookingEnabled } from '@/lib/launch-config';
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
  showToast,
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
  slot_duration_minutes?: number | null;
  opening_time?: string | null;
  closing_time?: string | null;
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
  start_time?: string | null;
  end_time?: string | null;
  duration_minutes?: number | null;
  hourly_rate_snapshot_npr?: number | null;
  amount_npr?: number | null;
  currency?: string | null;
  status: 'pending_owner_approval' | 'awaiting_payment' | 'confirmed' | 'rejected' | 'cancelled' | 'expired';
  payment_status?: 'not_required' | 'unpaid' | 'pending' | 'paid' | 'expired' | 'refunded';
  payment_expires_at?: string | null;
  paid_booking: boolean;
  notes: string | null;
  owner_note: string | null;
  created_at: string;
};

const SLOT_DURATION_OPTIONS = [30, 60, 90, 120] as const;
const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

type UnclaimedGround = { id: string; name: string; area_label: string | null };

// Mirrors list_my_ownership_claims() (20261221000003) — claimant-side status view.
type MyClaim = {
  id: string;
  ground_id: string;
  ground_name: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  evidence_note: string | null;
  review_note: string | null;
  created_at: string;
};

export default function GroundOwnerPortalScreen() {
  const colors = useThemeColors();
  const { tx } = useLanguage();
  const navigation = useAppNavigation();
  const toast = useToast();

  useBlurOnDeactivate();

  const [tab, setTab] = useState<'grounds' | 'bookings' | 'claims'>('grounds');
  const [bookingFilter, setBookingFilter] = useState<'all' | 'pending_owner_approval' | 'awaiting_payment' | 'confirmed' | 'rejected'>('all');
  const [grounds, setGrounds] = useState<OwnedGround[]>([]);
  const [bookings, setBookings] = useState<OwnerBooking[]>([]);
  const [unclaimed, setUnclaimed] = useState<UnclaimedGround[]>([]);
  const [claims, setClaims] = useState<MyClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);

  // Pricing & schedule modal state
  const [editingGround, setEditingGround] = useState<OwnedGround | null>(null);
  const [isPaid, setIsPaid] = useState(false);
  const [hourlyRate, setHourlyRate] = useState('');
  const [slotDuration, setSlotDuration] = useState<number>(60);
  const [openingTime, setOpeningTime] = useState('06:00');
  const [closingTime, setClosingTime] = useState('21:00');
  const [savingPricing, setSavingPricing] = useState(false);

  // Claim modal state
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimEvidence, setClaimEvidence] = useState('');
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
      const [gRes, bRes, cRes] = await Promise.all([
        supabase.rpc('list_my_owned_grounds'),
        supabase.rpc('list_owner_ground_bookings', {
          p_ground_id: null,
          p_status: bookingFilter,
        }),
        // Claim history is auxiliary: an error (or an un-deployed RPC) must not break the portal.
        (async () => {
          try {
            return await supabase.rpc('list_my_ownership_claims');
          } catch {
            return { data: null, error: null };
          }
        })(),
      ]);
      if (gRes.error) throw gRes.error;
      if (bRes.error) throw bRes.error;
      setGrounds((gRes.data ?? []) as OwnedGround[]);
      setBookings((bRes.data ?? []) as OwnerBooking[]);
      setClaims(cRes.error ? [] : ((cRes.data ?? []) as MyClaim[]));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [bookingFilter, tx]);

  useFocusEffect(
    useCallback(() => {
      void loadPortal(false);
      if (!isSupabaseConfigured) return;
      const scheduled = debounce(() => { void loadPortal(true); }, 700);
      const channel = supabase
        .channel(`ground-owner-bookings:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`)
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
    const { error: err } = await supabase.rpc('request_ground_ownership_claim', {
      p_ground_id: ground.id,
      p_evidence_note: claimEvidence.trim() || null,
    });
    setClaimingId(null);
    if (err) {
      showToast.error(friendlyError(err), tx('Could not submit claim', 'दाबी पठाउन सकिएन'));
      return;
    }
    setClaimOpen(false);
    setClaimEvidence('');
    toast.success(tx(`Ownership claim submitted for admin review (${ground.name})!`, `${ground.name} को स्वामित्व दाबी एडमिन समीक्षाको लागि पठाइयो!`));
    void loadPortal(true);
  };

  const openPricingModal = (ground: OwnedGround) => {
    setEditingGround(ground);
    setIsPaid(ground.is_paid);
    setHourlyRate(ground.hourly_rate_npr != null ? String(ground.hourly_rate_npr) : '');
    setSlotDuration(
      ground.slot_duration_minutes && SLOT_DURATION_OPTIONS.includes(ground.slot_duration_minutes as (typeof SLOT_DURATION_OPTIONS)[number])
        ? ground.slot_duration_minutes
        : (ground.slot_duration_minutes ?? 60),
    );
    setOpeningTime(ground.opening_time ? ground.opening_time.slice(0, 5) : '06:00');
    setClosingTime(ground.closing_time ? ground.closing_time.slice(0, 5) : '21:00');
  };

  const savePricing = async () => {
    if (!editingGround || savingPricing) return;
    const rate = isPaid && hourlyRate.trim() ? Number(hourlyRate.trim()) : null;
    if (isPaid && (rate === null || !Number.isFinite(rate) || rate <= 0 || rate > 100000)) {
      showToast.error(tx('Paid grounds require a positive hourly rate (1–100,000 NPR).', 'सशुल्क मैदानका लागि सकारात्मक प्रति घण्टा दर (१–१,००,००० रु.) अनिवार्य छ।'), tx('Invalid rate', 'अमान्य दर'));
      return;
    }
    const cleanOpen = openingTime.trim();
    const cleanClose = closingTime.trim();
    if (!CLOCK_RE.test(cleanOpen) || !CLOCK_RE.test(cleanClose) || cleanClose <= cleanOpen) {
      showToast.error(tx('Use HH:MM format and ensure closing time is after opening time.', 'HH:MM ढाँचा प्रयोग गर्नुहोस् र बन्द हुने समय खुल्ने समयभन्दा पछि राख्नुहोस्।'), tx('Invalid hours', 'अमान्य समय'));
      return;
    }
    setSavingPricing(true);
    const { error: err } = await supabase.rpc('owner_update_ground_pricing', {
      p_ground_id: editingGround.id,
      p_is_paid: isPaid,
      p_ownership_type: isPaid ? 'private' : 'public',
      p_hourly_rate_npr: isPaid ? Math.round(rate as number) : null,
      p_slot_duration_minutes: slotDuration,
      p_opening_time: `${cleanOpen}:00`,
      p_closing_time: `${cleanClose}:00`,
    });
    setSavingPricing(false);
    if (err) {
      showToast.error(friendlyError(err), tx('Could not save pricing', 'मूल्य सुरक्षित गर्न सकिएन'));
      return;
    }
    setEditingGround(null);
    toast.success(tx('Pricing & schedule updated!', 'मूल्य र समय तालिका अद्यावधिक भयो!'));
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
      showToast.error(friendlyError(err), tx('Request failed', 'अनुरोध असफल भयो'));
      return;
    }
    toast.success(tx('Verification requested!', 'प्रमाणीकरण अनुरोध पठाइयो!'));
    void loadPortal(true);
  };

  const decideBooking = async (booking: OwnerBooking, decision: 'approve' | 'reject') => {
    if (workingId) return;
    if (decision === 'approve' && booking.paid_booking && !isPaidBookingEnabled()) {
      toast.info(
        tx(
          'Online paid ground bookings are disabled until payment gateway integration is enabled.',
          'भुक्तानी गेटवे सुरु नभएसम्म अनलाइन सशुल्क मैदान बुकिङ बन्द छ।',
        ),
        tx('Paid booking unavailable', 'सशुल्क बुकिङ उपलब्ध छैन'),
      );
      return;
    }
    setWorkingId(booking.id);
    const { error: err } = await supabase.rpc('owner_decide_ground_booking', {
      p_booking_id: booking.id,
      p_decision: decision,
      p_reason: null,
    });
    setWorkingId(null);
    if (err) {
      showToast.error(friendlyError(err), tx('Action failed', 'कार्य असफल'));
      return;
    }
    toast.success(
      decision === 'approve'
        ? tx('Approved! Awaiting player payment verification.', 'स्वीकृत भयो! खेलाडीको भुक्तानी प्रतीक्षामा।')
        : tx('Booking rejected and slot released.', 'बुकिङ अस्वीकार गरियो र स्लट खाली भयो।'),
    );
    void loadPortal(true);
  };

  const bookingPillVariant = (s: OwnerBooking['status']): 'success' | 'danger' | 'warn' | 'info' | 'muted' => {
    if (s === 'confirmed') return 'success';
    if (s === 'awaiting_payment') return 'info';
    if (s === 'rejected' || s === 'cancelled' || s === 'expired') return 'danger';
    if (s === 'pending_owner_approval') return 'warn';
    return 'muted';
  };

  const statusLabel = (s: OwnerBooking['status']) => {
    switch (s) {
      case 'pending_owner_approval': return tx('NEEDS APPROVAL', 'स्वीकृति बाँकी');
      case 'awaiting_payment': return tx('AWAITING PAYMENT', 'भुक्तानी बाँकी');
      case 'confirmed': return tx('CONFIRMED', 'पुष्टि');
      case 'rejected': return tx('REJECTED', 'अस्वीकृत');
      case 'cancelled': return tx('CANCELLED', 'रद्द');
      case 'expired': return tx('EXPIRED', 'म्याद सकिएको');
    }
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
            { label: `${tx('My Claims', 'मेरा दाबी')} (${claims.length})`, value: 'claims' },
          ]}
          value={tab}
          onChange={(v) => setTab(v as 'grounds' | 'bookings' | 'claims')}
        />
      </View>

      {tab === 'bookings' ? (
        <View style={styles.chipRow}>
          {(['all', 'pending_owner_approval', 'awaiting_payment', 'confirmed', 'rejected'] as const).map((statusKey) => {
            const active = bookingFilter === statusKey;
            const labelMap = {
              all: tx('All', 'सबै'),
              pending_owner_approval: tx('Pending', 'स्वीकृति बाँकी'),
              awaiting_payment: tx('Awaiting Payment', 'भुक्तानी बाँकी'),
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
                {` · ${item.slot_duration_minutes ?? 60}m (${(item.opening_time ?? '06:00').slice(0, 5)}–${(item.closing_time ?? '21:00').slice(0, 5)})`}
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
      ) : tab === 'claims' ? (
        <FlatList
          data={claims}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, screenColumn]}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadPortal(true)} />}
          ListEmptyComponent={
            <EmptyState
              emoji="📮"
              title={tx('No ownership claims yet', 'अहिलेसम्म कुनै स्वामित्व दाबी छैन')}
              subtitle={tx(
                'Grounds you claim will show their review status here (pending, approved, or rejected).',
                'तपाईंले दाबी गरेका मैदानहरूको समीक्षा स्थिति यहाँ देखिनेछ (बाँकी, स्वीकृत वा अस्वीकृत)।',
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
                <Text style={styles.title} numberOfLines={1}>{item.ground_name}</Text>
                <Pill
                  label={
                    item.status === 'pending'
                      ? tx('Pending Review', 'समीक्षामा')
                      : item.status === 'approved'
                        ? tx('Approved', 'स्वीकृत')
                        : item.status === 'rejected'
                          ? tx('Rejected', 'अस्वीकृत')
                          : tx('Cancelled', 'रद्द')
                  }
                  variant={item.status === 'approved' ? 'success' : item.status === 'pending' ? 'warn' : item.status === 'rejected' ? 'danger' : 'muted'}
                />
              </View>
              <Text style={styles.meta}>
                {tx('Submitted', 'पेश गरिएको')}: {new Date(item.created_at).toLocaleDateString()}
              </Text>
              {item.evidence_note ? <Text style={styles.note}>{tx('Evidence:', 'प्रमाण:')} {item.evidence_note}</Text> : null}
              {item.review_note ? <Text style={styles.note}>{tx('Admin note:', 'एडमिन नोट:')} {item.review_note}</Text> : null}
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
                <Pill label={statusLabel(item.status)} variant={bookingPillVariant(item.status)} />
              </View>
              <Text style={styles.meta}>
                {item.date} ·{' '}
                {item.start_time && item.end_time
                  ? `${item.start_time.slice(0, 5)}–${item.end_time.slice(0, 5)}`
                  : item.time_slot}
                {item.duration_minutes ? ` (${item.duration_minutes}m)` : ''} · {item.booker_name}
                {item.paid_booking
                  ? ` · ${tx('PAID', 'सशुल्क')}${item.amount_npr != null ? ` · ${item.currency || 'NPR'} ${item.amount_npr}` : ''}`
                  : ` · ${tx('FREE', 'निःशुल्क')}`}
              </Text>
              {item.notes ? <Text style={styles.note}>{item.notes}</Text> : null}
              {item.status === 'pending_owner_approval' || item.status === 'awaiting_payment' ? (
                <View style={styles.actions}>
                  {item.status === 'pending_owner_approval' ? (
                    <Button
                      block
                      size="sm"
                      loading={workingId === item.id}
                      label={tx('Approve', 'स्वीकृत')}
                      onPress={() => void decideBooking(item, 'approve')}
                    />
                  ) : null}
                  <Button
                    block
                    size="sm"
                    variant="outline"
                    disabled={workingId === item.id}
                    label={tx('Reject', 'अस्वीकार')}
                    onPress={() => void decideBooking(item, 'reject')}
                  />
                </View>
              ) : null}
            </Card>
          )}
        />
      )}

      {/* Pricing Modal — only mounted while open so no focusable element stays
          inside the hidden (aria-hidden) Modal wrapper on web. */}
      {editingGround ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => setEditingGround(null)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalSheet}>
              <View style={styles.headerRow}>
                <Text style={styles.modalTitle}>{editingGround.name}</Text>
                <TouchableOpacity onPress={() => setEditingGround(null)} style={{ padding: 6 }}>
                  <Ionicons name="close" size={22} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.note}>{tx('Paid / Private ground (exclusive slots)', 'सशुल्क / निजी मैदान (आरक्षित स्लट)')}</Text>
                <Switch value={isPaid} onValueChange={setIsPaid} />
              </View>
              {isPaid ? (
                <>
                  <TextInput
                    style={styles.input}
                    value={hourlyRate}
                    onChangeText={setHourlyRate}
                    keyboardType="numeric"
                    placeholder={tx('Hourly rate in NPR (e.g. 1500)', 'प्रति घण्टा दर रु. (जस्तै १५००)')}
                    placeholderTextColor={colors.textPlaceholder}
                  />
                  {!isPaidBookingEnabled() ? (
                    <Text style={styles.meta}>
                      {tx(
                        'Note: Online paid booking is disabled for launch until eSewa/Khalti integration is live. Free/public grounds remain bookable.',
                        'नोट: eSewa/Khalti एकीकरण सुरु नभएसम्म अनलाइन सशुल्क बुकिङ बन्द छ। निःशुल्क/सार्वजनिक मैदान बुक गर्न मिल्छ।',
                      )}
                    </Text>
                  ) : null}
                </>
              ) : null}
              <Text style={styles.note}>{tx('Slot duration (minutes)', 'स्लट अवधि (मिनेट)')}</Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {SLOT_DURATION_OPTIONS.map((mins) => {
                  const active = slotDuration === mins;
                  return (
                    <TouchableOpacity
                      key={mins}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setSlotDuration(mins)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{mins}m</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={openingTime}
                  onChangeText={setOpeningTime}
                  placeholder="06:00"
                  placeholderTextColor={colors.textPlaceholder}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={closingTime}
                  onChangeText={setClosingTime}
                  placeholder="21:00"
                  placeholderTextColor={colors.textPlaceholder}
                />
              </View>
              <Button
                block
                loading={savingPricing}
                label={tx('Save Pricing & Schedule', 'मूल्य र समय सुरक्षित गर्नुहोस्')}
                onPress={() => void savePricing()}
              />
            </View>
          </View>
        </Modal>
      ) : null}

      {/* Claim Ground Modal — only mounted while open (see note above). */}
      {claimOpen ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => setClaimOpen(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalSheet}>
              <View style={styles.headerRow}>
                <Text style={styles.modalTitle}>{tx('Claim a Ground (Admin Review)', 'मैदान दाबी गर्नुहोस् (एडमिन समीक्षा)')}</Text>
                <TouchableOpacity onPress={() => setClaimOpen(false)} style={{ padding: 6 }}>
                  <Ionicons name="close" size={22} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
              <TextInput
                style={styles.input}
                value={claimEvidence}
                onChangeText={setClaimEvidence}
                placeholder={tx('Ownership proof / contact phone / note...', 'स्वामित्व प्रमाण / सम्पर्क फोन / विवरण...')}
                placeholderTextColor={colors.textPlaceholder}
              />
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
      ) : null}
    </Screen>
  );
}
