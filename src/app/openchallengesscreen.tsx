import React, { useCallback, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { radii } from '@/theme/colors';
import { Screen, Button, EmptyState } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

type OpenChallenge = {
  id: string;
  team_id: string;
  team_name: string;
  team_rating_avg: number | null;
  team_played: number | null;
  sport_id: number;
  ground_name: string;
  starts_at: string;
  players_per_side: number;
  skill: string;
  format: string | null;
  notes: string | null;
  distance_km: number | null;
  is_mine: boolean | null;
  my_request_status: string | null;
};

const formatWhen = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time to be confirmed';
  return date.toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function OpenChallengesScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const router = useRouter();
  const { sports } = useSports();
  const { location: userLocation } = useLiveUserLocation(true);

  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      height: 40,
      marginBottom: 10,
      gap: 8,
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 13 },
    filterRow: { gap: 6, paddingBottom: 12 },
    sportChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, borderWidth: 1 },
    challengeCard: { padding: 14, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
    challengeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
    challengeTitle: { flex: 1, fontSize: 15, fontWeight: 'bold' },
    meta: { fontSize: 11.5, marginTop: 3 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
    footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8 },
    badge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.surfaceAlt, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4 },
    badgeText: { fontSize: 10, fontWeight: '700' },
    errorText: { color: colors.danger, textAlign: 'center', paddingVertical: 16 },
    retry: { marginTop: 12, alignSelf: 'center' },
  }), [colors]);

  const [challenges, setChallenges] = useState<OpenChallenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedSport, setSelectedSport] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const userLat = userLocation?.latitude ?? null;
  const userLng = userLocation?.longitude ?? null;

  const loadChallenges = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    if (!isSupabaseConfigured) {
      setChallenges([]);
      setErrorMsg('Challenges are temporarily unavailable. Please try again later.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const { data, error } = await supabase.rpc('search_challenges', {
        p_sport: selectedSport === 'all' ? null : selectedSport,
        p_lat: userLat,
        p_lng: userLng,
        p_from: new Date().toISOString(),
        p_limit: 40,
        p_offset: 0,
      });
      if (error) throw error;
      setChallenges((data ?? []) as unknown as OpenChallenge[]);
    } catch (error) {
      setChallenges([]);
      setErrorMsg(friendlyError(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedSport, userLat, userLng]);

  useFocusEffect(useCallback(() => {
    void reloadKey;
    void loadChallenges(false);
  }, [loadChallenges, reloadKey]));

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return challenges;
    return challenges.filter(
      (c) =>
        c.team_name.toLowerCase().includes(q) ||
        c.ground_name.toLowerCase().includes(q) ||
        (c.notes ?? '').toLowerCase().includes(q),
    );
  }, [challenges, searchQuery]);

  const open = (id: string) => router.navigate({ pathname: '/challengedetailscreen', params: { id } });

  return (
    <Screen header={
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Open Challenges</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="New challenge" onPress={() => navigation.navigate('NewChallenge')}>
          <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
        </TouchableOpacity>
      </View>
    }>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadChallenges(true)} tintColor={colors.accent} />}
      >
        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search host team or ground..."
            placeholderTextColor={colors.textPlaceholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {sports.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <TouchableOpacity
              style={[
                styles.sportChip,
                {
                  backgroundColor: selectedSport === 'all' ? colors.accent : colors.surface,
                  borderColor: selectedSport === 'all' ? colors.accent : colors.border,
                },
              ]}
              onPress={() => setSelectedSport('all')}
            >
              <Text style={{ color: selectedSport === 'all' ? colors.onPrimary : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                All Sports
              </Text>
            </TouchableOpacity>
            {sports.map((sp) => {
              const active = selectedSport === sp.id;
              return (
                <TouchableOpacity
                  key={sp.id}
                  style={[
                    styles.sportChip,
                    {
                      backgroundColor: active ? colors.accent : colors.surface,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                  onPress={() => setSelectedSport(sp.id)}
                >
                  <Text style={{ color: active ? colors.onPrimary : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                    {sp.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.errorText}>{errorMsg}</Text>
            <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} />
          </View>
        ) : filtered.length > 0 ? (
          filtered.map((c) => (
            <TouchableOpacity
              key={c.id}
              style={styles.challengeCard}
              accessibilityRole="button"
              accessibilityLabel={`Open challenge from ${c.team_name}`}
              onPress={() => open(c.id)}
            >
              <View style={styles.challengeHeader}>
                <Ionicons name="flash-outline" size={20} color={colors.primary} />
                <TouchableOpacity style={{ flex: 1 }} onPress={() => navigation.navigate('TeamProfileDetail', { id: c.team_id })}>
                  <Text style={[styles.challengeTitle, { color: colors.text }]} numberOfLines={1}>{c.team_name}</Text>
                </TouchableOpacity>
                {c.is_mine ? (
                  <View style={styles.badge}><Text style={[styles.badgeText, { color: colors.accent }]}>YOUR TEAM</Text></View>
                ) : null}
              </View>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {sportName(sports, c.sport_id)} · {c.players_per_side} a side · {c.skill}
              </Text>
              <View style={styles.metaRow}>
                <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
                <Text style={[styles.meta, { color: colors.textMuted, marginTop: 0 }]}>{formatWhen(c.starts_at)}</Text>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={13} color={colors.textMuted} />
                <Text style={[styles.meta, { color: colors.textMuted, marginTop: 0 }]} numberOfLines={1}>
                  {c.ground_name}{c.distance_km == null ? '' : ` · ${Number(c.distance_km).toFixed(1)} km`}
                </Text>
              </View>

              <GroundLocationActions
                groundName={c.ground_name}
                userLocation={userLocation}
                compact
                hideTitle
              />

              <View style={styles.footer}>
                <Text style={[styles.meta, { color: colors.textSecondary, marginTop: 0 }]}>
                  {c.team_rating_avg == null ? 'New team' : `★ ${Number(c.team_rating_avg).toFixed(1)} · ${c.team_played ?? 0} played`}
                </Text>
                <Button
                  label={c.my_request_status ? `Request ${c.my_request_status}` : 'View challenge'}
                  variant="primary"
                  size="sm"
                  onPress={() => open(c.id)}
                />
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState
            emoji="⚔️"
            title={searchQuery ? 'No matching challenges' : 'No open challenges'}
            subtitle={searchQuery ? 'Try adjusting your search or sport filter.' : 'Be the first to issue a challenge!'}
            actions={<Button label="Post Challenge" variant="primary" size="sm" onPress={() => navigation.navigate('NewChallenge')} />}
          />
        )}
      </ScrollView>
    </Screen>
  );
}
