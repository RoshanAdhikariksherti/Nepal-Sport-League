import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, Button, EmptyState } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Venue = { id: string; name: string; area_label?: string | null; verified?: boolean };

export default function FindVenueScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, borderRadius: radii.sm, paddingHorizontal: 10, paddingVertical: 7 },
  input: { flex: 1, fontSize: 13 },
  container: { flex: 1, paddingHorizontal: 16 },
  venueCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  district: { fontSize: 11, marginTop: 2 },
  rate: { fontSize: 11, marginTop: 2, fontWeight: 'bold' },
}), [colors]);

  const go = useAppNavigation();
  const adminState = usePlatformAdmin();
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  const fetchVenues = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('grounds').select('*');
    if (query) q = q.ilike('name', `%${query}%`);
    const { data } = await q.limit(20);
    if (data) setVenues(data as Venue[]);
    setLoading(false);
  }, [query]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void fetchVenues(); }, [fetchVenues]);

  return (
    <Screen header={<View style={styles.header}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={[styles.title, { color: colors.text, marginBottom: 0 }]}>Find Venues</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {adminState === 'yes' ? (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Manage grounds" onPress={() => go.navigate('ManageGrounds')}>
              <Ionicons name="checkmark-circle-outline" size={22} color={colors.accent} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Map view" onPress={() => go.navigate('MapView')}>
            <Ionicons name="map-outline" size={20} color={colors.accent} />
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput placeholder="Search venues..." value={query} onChangeText={setQuery} style={[styles.input, { color: colors.text }]} placeholderTextColor={colors.textMuted} />
      </View>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : venues.length > 0 ? (
          venues.map((venue) => (
            <TouchableOpacity key={venue.id} style={styles.venueCard} onPress={() => go.navigate('BookGround', { id: venue.id })}>
              <Ionicons name="location" size={24} color={colors.primary} />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{venue.name}</Text>
                <Text style={[styles.district, { color: colors.textSecondary }]}>{venue.area_label || 'Nepal'}</Text>
                {venue.verified && <Text style={[styles.rate, { color: colors.accent }]}>Verified ground</Text>}
              </View>
              <Button label="Book" variant="primary" size="sm" onPress={() => go.navigate('BookGround', { id: venue.id })} />
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="🏟️" title="No venues found" subtitle="Try a different search." />
        )}
      </ScrollView>
    </Screen>
  );
}

