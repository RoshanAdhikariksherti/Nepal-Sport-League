import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, Button, EmptyState } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { queryWithCache } from '@/lib/query-cache';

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
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const loading = loadedQuery !== debouncedQuery;

  // Debounce search keystrokes to minimize 2G network requests
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    const cacheKey = `venues:search:${debouncedQuery.toLowerCase()}`;
    void queryWithCache(cacheKey, async () => {
      let q = supabase.from('grounds').select('id, name, area_label, verified');
      if (debouncedQuery) q = q.ilike('name', `%${debouncedQuery}%`);
      const { data: rows, error } = await q.limit(25);
      if (error) throw error;
      return (rows ?? []) as Venue[];
    }, { ttlMs: 60_000, offlineFallback: true }).then((data) => {
      if (active) {
        setLoadError(null);
        setVenues(data);
      }
    }).catch((error) => {
      if (active) setLoadError(friendlyError(error));
    }).finally(() => {
      if (active) setLoadedQuery(debouncedQuery);
    });
    return () => { active = false; };
  }, [debouncedQuery]);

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
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Browse grounds by region" onPress={() => go.navigate('GroundLocations')}>
            <Ionicons name="location-outline" size={20} color={colors.accent} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="View nearby challenges on map" onPress={() => go.navigate('MapView')}>
            <Ionicons name="map-outline" size={20} color={colors.accent} />
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput placeholder="Search venues..." value={query} onChangeText={setQuery} style={[styles.input, { color: colors.text }]} placeholderTextColor={colors.textMuted} />
      </View>
    </View>}>
      {loading && venues.length === 0 ? (
        <View style={styles.container}>
          <ListSkeleton rows={4} />
        </View>
      ) : loadError ? (
        <View style={[styles.container, { justifyContent: 'center' }]}>
          <EmptyState emoji="🏟️" title="Could not load venues" subtitle={loadError} />
        </View>
      ) : (
        <FlatList
          data={venues}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          ListEmptyComponent={<EmptyState emoji="🏟️" title="No venues found" subtitle="Try a different search." />}
          renderItem={({ item: venue }) => (
            <TouchableOpacity
              key={venue.id}
              accessibilityRole="button"
              accessibilityLabel={`Venue ${venue.name}, ${venue.area_label || 'Nepal'}`}
              style={styles.venueCard}
              onPress={() => go.navigate('BookGround', { id: venue.id })}
            >
              <Ionicons name="location" size={24} color={colors.primary} />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{venue.name}</Text>
                <Text style={[styles.district, { color: colors.textSecondary }]}>{venue.area_label || 'Nepal'}</Text>
                {venue.verified && <Text style={[styles.rate, { color: colors.accent }]}>Verified ground</Text>}
              </View>
              <Button label="Book" variant="primary" size="sm" onPress={() => go.navigate('BookGround', { id: venue.id })} />
            </TouchableOpacity>
          )}
        />
      )}
    </Screen>
  );
}

