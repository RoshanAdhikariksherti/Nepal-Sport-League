import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Card, EmptyState, Pill, Screen, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { radii } from '@/theme/colors';
import { addGround } from '@/lib/realtime-service';
import { groundSchema } from '@/lib/schemas';
import {
  formatGroundPriceBadge,
  normalizeGroundPricing,
  selectGroundsWithPricing,
} from '@/lib/ground-pricing';
import {
  formatCoordinates,
  getCurrentPositionOnce,
  isValidCoordinates,
  openGroundDirections,
  parseCoordinateString,
  shareGroundLocation,
} from '@/lib/ground-location';

type GroundRow = {
  id: string;
  name: string;
  area_label: string | null;
  lat: number | null;
  lng: number | null;
  verified: boolean;
  created_at: string;
  is_paid?: boolean | null;
  ownership_type?: string | null;
  hourly_rate_npr?: number | null;
};

type FilterType = 'all' | 'free' | 'paid' | 'unverified' | 'verified';

export default function ManageGroundsScreen() {
  const navigation = useAppNavigation();
  const router = useRouter();
  const colors = useThemeColors();
  const toast = useToast();
  const adminState = usePlatformAdmin();

  const [grounds, setGrounds] = useState<GroundRow[]>([]);
  const [filter, setFilter] = useState<FilterType>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add Ground form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newCoords, setNewCoords] = useState('');
  const [newIsPaid, setNewIsPaid] = useState(false);
  const [newHourlyRate, setNewHourlyRate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savingGround, setSavingGround] = useState(false);
  const [locating, setLocating] = useState(false);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          paddingHorizontal: 16,
          paddingVertical: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
        headerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        title: { fontSize: 18, fontWeight: 'bold' },
        container: { flex: 1, paddingHorizontal: 16 },
        searchBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.md,
          paddingHorizontal: 10,
          paddingVertical: 8,
          marginVertical: 10,
        },
        input: { flex: 1, fontSize: 13, color: colors.text },
        tabRow: {
          flexDirection: 'row',
          gap: 8,
          marginBottom: 12,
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
          color: colors.background,
          fontWeight: 'bold',
        },
        addCard: {
          padding: 14,
          marginBottom: 14,
          gap: 10,
        },
        formTitle: { fontSize: 15, fontWeight: 'bold', color: colors.text },
        formInput: {
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.sm,
          paddingHorizontal: 10,
          paddingVertical: 8,
          fontSize: 13,
          color: colors.text,
        },
        coordBtnRow: { flexDirection: 'row', gap: 8 },
        smallBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: radii.sm,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.border,
        },
        smallBtnText: { fontSize: 11, fontWeight: '600', color: colors.text },
        formErrorText: { fontSize: 12, color: colors.danger },
        card: {
          padding: 14,
          marginBottom: 10,
          gap: 10,
        },
        cardTop: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        },
        info: { flex: 1 },
        name: { fontSize: 15, fontWeight: 'bold' },
        area: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
        coordsText: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
        badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
        actions: { justifyContent: 'center' },
        cardFooter: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        },
        blocked: {
          alignItems: 'center',
          justifyContent: 'center',
          padding: 28,
          gap: 10,
        },
        blockedTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text },
        blockedText: { fontSize: 13, textAlign: 'center', color: colors.textMuted },
      }),
    [colors],
  );

  const fetchGrounds = useCallback(
    async (isActive: () => boolean) => {
      if (!isSupabaseConfigured) {
        if (isActive()) setLoading(false);
        return;
      }
      try {
        const rows = await selectGroundsWithPricing<GroundRow>({
          search: query.trim() || undefined,
          limit: 100,
          orderByVerifiedAsc: true,
        });
        if (!isActive()) return;
        setGrounds(rows);
      } catch (err) {
        if (isActive()) toast.error(friendlyError(err), 'Grounds Error');
      } finally {
        if (isActive()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [query, toast],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void fetchGrounds(() => active);
      return () => {
        active = false;
      };
    }, [fetchGrounds]),
  );

  const handleUseMyGps = async () => {
    setLocating(true);
    setFormError(null);
    const res = await getCurrentPositionOnce();
    setLocating(false);
    if (res.ok) {
      setNewCoords(formatCoordinates(res.location.latitude, res.location.longitude, 5));
      toast.success('Current GPS coordinates captured!');
    } else {
      setFormError(res.message);
    }
  };

  const handlePasteCoords = async () => {
    setFormError(null);
    const text = await Clipboard.getStringAsync();
    const parsed = parseCoordinateString(text ?? '');
    if (parsed) {
      setNewCoords(formatCoordinates(parsed.latitude, parsed.longitude, 5));
    } else {
      setFormError('No valid coordinates found in clipboard (expected: "27.70077, 85.30014").');
    }
  };

  const handleCreateGround = async () => {
    setFormError(null);
    const coords = parseCoordinateString(newCoords);
    const parsed = groundSchema.safeParse({
      name: newName.trim(),
      area: newArea.trim() || undefined,
      lat: coords?.latitude ?? Number.NaN,
      lng: coords?.longitude ?? Number.NaN,
    });

    if (!parsed.success) {
      if (!coords) {
        setFormError('Enter valid coordinates (e.g. 27.70077, 85.30014) or tap Use My GPS.');
      } else {
        setFormError(parsed.error.issues[0]?.message || 'Check ground details and try again.');
      }
      return;
    }

    setSavingGround(true);
    try {
      const parsedRate = newHourlyRate.trim() ? Number(newHourlyRate.trim()) : null;
      if (newIsPaid && parsedRate !== null && (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100000)) {
        setFormError('Hourly rate must be between 0 and 100,000 NPR.');
        setSavingGround(false);
        return;
      }
      await addGround({
        name: parsed.data.name,
        areaLabel: parsed.data.area || undefined,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        isPaid: newIsPaid,
        ownershipType: newIsPaid ? 'private' : 'public',
        hourlyRateNpr: newIsPaid ? parsedRate : null,
      });
      toast.success(`${parsed.data.name} added! You can now verify it below.`);
      setNewName('');
      setNewArea('');
      setNewCoords('');
      setNewIsPaid(false);
      setNewHourlyRate('');
      setShowAddForm(false);
      void fetchGrounds(() => true);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSavingGround(false);
    }
  };

  const toggleVerification = async (ground: GroundRow) => {
    const nextStatus = !ground.verified;
    const actionLabel = nextStatus ? 'Verify' : 'Unverify';

    Alert.alert(
      `${actionLabel} ground?`,
      nextStatus
        ? `Mark ${ground.name} as a verified official ground? Players and teams will see the verified checkmark.`
        : `Remove verification badge from ${ground.name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: actionLabel,
          style: nextStatus ? 'default' : 'destructive',
          onPress: () => {
            void (async () => {
              setBusyId(ground.id);
              try {
                const { error } = await supabase.rpc('admin_verify_ground', {
                  p_ground_id: ground.id,
                  p_verified: nextStatus,
                });
                if (error) throw error;
                toast.success(
                  `${ground.name} is now ${nextStatus ? 'verified' : 'unverified'}.`,
                  'Ground Updated',
                );
                setGrounds((prev) =>
                  prev.map((g) => (g.id === ground.id ? { ...g, verified: nextStatus } : g)),
                );
              } catch (err) {
                toast.error(friendlyError(err), 'Verification Failed');
              } finally {
                setBusyId(null);
              }
            })();
          },
        },
      ],
    );
  };

  const togglePricing = async (ground: GroundRow) => {
    const current = normalizeGroundPricing(ground);
    const nextIsPaid = !current.isPaid;
    setBusyId(ground.id);
    try {
      const { error } = await supabase.rpc('admin_set_ground_pricing', {
        p_ground_id: ground.id,
        p_is_paid: nextIsPaid,
        p_ownership_type: nextIsPaid ? 'private' : 'public',
        p_hourly_rate_npr: nextIsPaid ? current.hourlyRateNpr : null,
      });
      if (error) throw error;
      setGrounds((prev) =>
        prev.map((g) =>
          g.id === ground.id
            ? {
                ...g,
                is_paid: nextIsPaid,
                ownership_type: nextIsPaid ? 'private' : 'public',
                hourly_rate_npr: nextIsPaid ? current.hourlyRateNpr : null,
              }
            : g,
        ),
      );
      toast.success(`${ground.name} marked as ${nextIsPaid ? 'Paid (Private)' : 'Free (Public)'}.`);
    } catch (err) {
      toast.error(friendlyError(err), 'Pricing Update Failed');
    } finally {
      setBusyId(null);
    }
  };

  const filteredGrounds = useMemo(() => {
    if (filter === 'verified') return grounds.filter((g) => g.verified);
    if (filter === 'unverified') return grounds.filter((g) => !g.verified);
    if (filter === 'free') return grounds.filter((g) => !normalizeGroundPricing(g).isPaid);
    if (filter === 'paid') return grounds.filter((g) => normalizeGroundPricing(g).isPaid);
    return grounds;
  }, [grounds, filter]);

  const header = (
    <View style={styles.header}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <TouchableOpacity accessibilityRole="button" onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Manage Grounds</Text>
      </View>
      <View style={styles.headerRight}>
        {adminState === 'yes' ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={showAddForm ? 'Close add ground form' : 'Add new ground'}
            onPress={() => setShowAddForm((prev) => !prev)}
          >
            <Ionicons name={showAddForm ? 'close-circle' : 'add-circle'} size={24} color={colors.primary} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Refresh grounds"
          onPress={() => {
            setRefreshing(true);
            void fetchGrounds(() => true);
          }}
        >
          <Ionicons name="refresh" size={20} color={colors.accent} />
        </TouchableOpacity>
      </View>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>Platform Administrators Only</Text>
          <Text style={styles.blockedText}>Ground verification is restricted to platform administrators.</Text>
          <Button label="Go Back" variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  const tabs: FilterType[] = ['all', 'free', 'paid', 'unverified', 'verified'];

  return (
    <Screen header={header}>
      <View style={styles.container}>
        {/* Search */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            placeholder="Search grounds by name or area..."
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            style={styles.input}
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Filter chips */}
        <View style={styles.tabRow}>
          {tabs.map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tabChip, filter === tab && styles.tabChipActive]}
              onPress={() => setFilter(tab)}
            >
              <Text style={[styles.tabText, filter === tab && styles.tabTextActive]}>
                {tab === 'unverified' ? 'Needs Review' : tab}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void fetchGrounds(() => true);
              }}
              tintColor={colors.accent}
            />
          }
        >
          {showAddForm ? (
            <Card style={styles.addCard}>
              <Text style={styles.formTitle}>Add New Ground</Text>
              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder="Ground name (e.g. Chyasal Football Ground)"
                placeholderTextColor={colors.textMuted}
                style={styles.formInput}
              />
              <TextInput
                value={newArea}
                onChangeText={setNewArea}
                placeholder="Area / City (e.g. Lalitpur)"
                placeholderTextColor={colors.textMuted}
                style={styles.formInput}
              />
              <View style={styles.coordBtnRow}>
                <TouchableOpacity
                  style={[styles.smallBtn, !newIsPaid && { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}
                  onPress={() => setNewIsPaid(false)}
                >
                  <Ionicons name="leaf-outline" size={14} color={!newIsPaid ? colors.primary : colors.textSecondary} />
                  <Text style={[styles.smallBtnText, !newIsPaid && { color: colors.primary }]}>Free (Public)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.smallBtn, newIsPaid && { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}
                  onPress={() => setNewIsPaid(true)}
                >
                  <Ionicons name="cash-outline" size={14} color={newIsPaid ? colors.primary : colors.textSecondary} />
                  <Text style={[styles.smallBtnText, newIsPaid && { color: colors.primary }]}>Paid (Private)</Text>
                </TouchableOpacity>
              </View>
              {newIsPaid ? (
                <TextInput
                  value={newHourlyRate}
                  onChangeText={setNewHourlyRate}
                  keyboardType="number-pad"
                  placeholder="Hourly Rate in NPR (optional, e.g. 1500)"
                  placeholderTextColor={colors.textMuted}
                  style={styles.formInput}
                />
              ) : null}
              <TextInput
                value={newCoords}
                onChangeText={setNewCoords}
                placeholder="Coordinates: lat, lng (e.g. 27.67400, 85.33100)"
                placeholderTextColor={colors.textMuted}
                style={styles.formInput}
              />
              <View style={styles.coordBtnRow}>
                <TouchableOpacity style={styles.smallBtn} onPress={() => void handleUseMyGps()} disabled={locating}>
                  <Ionicons name="locate-outline" size={14} color={colors.primary} />
                  <Text style={[styles.smallBtnText, { color: colors.primary }]}>
                    {locating ? 'Locating...' : 'Use My GPS'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.smallBtn} onPress={() => void handlePasteCoords()}>
                  <Ionicons name="clipboard-outline" size={14} color={colors.text} />
                  <Text style={styles.smallBtnText}>Paste Coords</Text>
                </TouchableOpacity>
              </View>
              {formError ? <Text style={styles.formErrorText}>{formError}</Text> : null}
              <Button
                label="Save Ground"
                variant="primary"
                size="sm"
                loading={savingGround}
                onPress={() => void handleCreateGround()}
              />
            </Card>
          ) : null}

          {loading ? (
            <ListSkeleton rows={4} />
          ) : filteredGrounds.length > 0 ? (
            filteredGrounds.map((ground) => {
              const hasCoords = isValidCoordinates(ground.lat, ground.lng);
              return (
                <Card key={ground.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Ionicons
                      name={ground.verified ? 'shield-checkmark' : 'location-outline'}
                      size={28}
                      color={ground.verified ? colors.accent : colors.textMuted}
                    />
                    <View style={styles.info}>
                      <Text style={[styles.name, { color: colors.text }]}>{ground.name}</Text>
                      <Text style={styles.area}>{ground.area_label || 'Nepal'}</Text>
                      {hasCoords ? (
                        <Text style={styles.coordsText}>
                          {formatCoordinates(ground.lat as number, ground.lng as number, 5)}
                        </Text>
                      ) : null}
                      <View style={styles.badgeRow}>
                        <Pill
                          label={ground.verified ? 'Verified Ground' : 'Unverified'}
                          variant={ground.verified ? 'success' : 'warn'}
                        />
                        <Pill
                          label={formatGroundPriceBadge(ground)}
                          variant={normalizeGroundPricing(ground).isPaid ? 'warn' : 'success'}
                        />
                      </View>
                    </View>
                    <View style={styles.actions}>
                      <Button
                        label={ground.verified ? 'Unverify' : 'Verify'}
                        variant={ground.verified ? 'outline' : 'primary'}
                        size="sm"
                        loading={busyId === ground.id}
                        onPress={() => void toggleVerification(ground)}
                      />
                    </View>
                  </View>

                  {hasCoords ? (
                    <View style={styles.cardFooter}>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          router.push({
                            pathname: '/mapviewscreen',
                            params: { groundId: ground.id, mode: 'grounds', track: '1' },
                          })
                        }
                      >
                        <Ionicons name="navigate-outline" size={13} color={colors.primary} />
                        <Text style={[styles.smallBtnText, { color: colors.primary }]}>Map</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          void openGroundDirections({
                            name: ground.name,
                            area_label: ground.area_label,
                            lat: ground.lat as number,
                            lng: ground.lng as number,
                          })
                        }
                      >
                        <Ionicons name="map-outline" size={13} color={colors.text} />
                        <Text style={styles.smallBtnText}>Directions</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          void shareGroundLocation({
                            id: ground.id,
                            name: ground.name,
                            area_label: ground.area_label,
                            lat: ground.lat as number,
                            lng: ground.lng as number,
                          }).then((res) => {
                            if (res.copied) toast.success('Location link copied!');
                            else if (res.shared) toast.success('Location shared!');
                          })
                        }
                      >
                        <Ionicons name="share-social-outline" size={13} color={colors.text} />
                        <Text style={styles.smallBtnText}>Share</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        disabled={busyId === ground.id}
                        onPress={() => void togglePricing(ground)}
                      >
                        <Ionicons name="pricetag-outline" size={13} color={colors.text} />
                        <Text style={styles.smallBtnText}>
                          {normalizeGroundPricing(ground).isPaid ? 'Set Free' : 'Set Paid'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </Card>
              );
            })
          ) : (
            <EmptyState
              emoji="🏟️"
              title="No grounds found"
              subtitle={query ? 'No venues match your search query.' : 'No grounds in this category.'}
            />
          )}
        </ScrollView>
      </View>
    </Screen>
  );
}
