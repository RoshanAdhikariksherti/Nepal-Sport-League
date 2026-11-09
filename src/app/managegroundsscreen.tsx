import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl, TextInput, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, Pill, EmptyState, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { radii } from '@/theme/colors';

type GroundRow = {
  id: string;
  name: string;
  area_label: string | null;
  lat: number | null;
  lng: number | null;
  verified: boolean;
  created_at: string;
};

type FilterType = 'all' | 'unverified' | 'verified';

export default function ManageGroundsScreen() {
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const toast = useToast();
  const adminState = usePlatformAdmin();

  const [grounds, setGrounds] = useState<GroundRow[]>([]);
  const [filter, setFilter] = useState<FilterType>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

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
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      marginBottom: 10,
    },
    info: { flex: 1 },
    name: { fontSize: 15, fontWeight: 'bold' },
    area: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
    actions: { justifyContent: 'center' },
    blocked: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: 28,
      gap: 10,
    },
    blockedTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text },
    blockedText: { fontSize: 13, textAlign: 'center', color: colors.textMuted },
  }), [colors]);

  const fetchGrounds = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured) {
      if (isActive()) setLoading(false);
      return;
    }
    try {
      let q = supabase
        .from('grounds')
        .select('*')
        .order('verified', { ascending: true })
        .order('name', { ascending: true });

      if (query.trim()) {
        q = q.ilike('name', `%${query.trim()}%`);
      }

      const { data, error } = await q.limit(100);
      if (!isActive()) return;
      if (error) throw error;
      setGrounds((data ?? []) as GroundRow[]);
    } catch (err) {
      if (isActive()) toast.error(friendlyError(err), 'Grounds Error');
    } finally {
      if (isActive()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [query, toast]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void fetchGrounds(() => active);
    return () => { active = false; };
  }, [fetchGrounds]));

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
                  'Ground Updated'
                );
                setGrounds((prev) =>
                  prev.map((g) => (g.id === ground.id ? { ...g, verified: nextStatus } : g))
                );
              } catch (err) {
                toast.error(friendlyError(err), 'Verification Failed');
              } finally {
                setBusyId(null);
              }
            })();
          },
        },
      ]
    );
  };

  const filteredGrounds = useMemo(() => {
    if (filter === 'verified') return grounds.filter((g) => g.verified);
    if (filter === 'unverified') return grounds.filter((g) => !g.verified);
    return grounds;
  }, [grounds, filter]);

  const header = (
    <View style={styles.header}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <TouchableOpacity accessibilityRole="button" onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Ground Verification</Text>
      </View>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => {
          setRefreshing(true);
          void fetchGrounds(() => true);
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
          <Text style={styles.blockedText}>Ground verification is restricted to platform administrators.</Text>
          <Button label="Go Back" variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  const tabs: FilterType[] = ['all', 'unverified', 'verified'];

  return (
    <Screen header={header}>
      <View style={styles.container}>
        {/* Search */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            placeholder="Search grounds by name..."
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
          {loading ? (
            <ListSkeleton rows={4} />
          ) : filteredGrounds.length > 0 ? (
            filteredGrounds.map((ground) => (
              <Card key={ground.id} style={styles.card}>
                <Ionicons
                  name={ground.verified ? 'shield-checkmark' : 'location-outline'}
                  size={28}
                  color={ground.verified ? colors.accent : colors.textMuted}
                />
                <View style={styles.info}>
                  <Text style={[styles.name, { color: colors.text }]}>{ground.name}</Text>
                  <Text style={styles.area}>{ground.area_label || 'Nepal'}</Text>
                  <View style={styles.badgeRow}>
                    <Pill
                      label={ground.verified ? 'Verified Ground' : 'Unverified'}
                      variant={ground.verified ? 'success' : 'warn'}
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
              </Card>
            ))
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
