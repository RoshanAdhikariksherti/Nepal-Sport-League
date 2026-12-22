import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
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
import { cachedRpc } from '@/lib/queries';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { useResponsive } from '@/lib/responsive';
import { radii } from '@/theme/colors';
import { Screen, Button, EmptyState, Select } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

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
  const { columns } = useResponsive();
  const { location: userLocation } = useLiveUserLocation(true);
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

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
    selectRow: { flexGrow: 0, marginBottom: 12 },
    selectRowContent: { gap: 10 },
    selectScope: { width: 160, marginBottom: 0 },
    selectSport: { width: 160, marginBottom: 0 },
    challengeCard: { padding: 14, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
    listContent: { paddingHorizontal: 16, paddingBottom: 24 },
    columnWrapper: { gap: 10 },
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
  const [forMyTeam, setForMyTeam] = useState(false);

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
      if (forMyTeam) {
        const { data, error } = await supabase.rpc('list_directed_challenges');
        if (error) throw error;
        const rows = ((data as { challenges?: Record<string, unknown>[] } | null)?.challenges ?? []) as {
          id: string; host_team_id: string; host_team_name: string; sport_id: number; ground_name: string;
          starts_at: string; players_per_side: number; skill: string; format: string | null; notes: string | null;
        }[];
        setChallenges(rows.map((r) => ({
          id: r.id, team_id: r.host_team_id, team_name: r.host_team_name, team_rating_avg: null, team_played: null,
          sport_id: r.sport_id, ground_name: r.ground_name, starts_at: r.starts_at, players_per_side: r.players_per_side,
          skill: r.skill, format: r.format, notes: r.notes, distance_km: null, is_mine: false, my_request_status: null,
        })));
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const { data, error } = await cachedRpc('search_challenges', {
        p_sport: selectedSport === 'all' ? null : selectedSport,
        p_lat: userLat,
        p_lng: userLng,
        p_from: new Date().toISOString(),
        p_limit: 40,
        p_offset: 0,
      }, 15000, `rpc:search_challenges:${selectedSport ?? 'all'}:${userLat != null ? Number(userLat).toFixed(2) : 'nl'}:${userLng != null ? Number(userLng).toFixed(2) : 'nl'}`);
      if (error) throw error;
      setChallenges((data ?? []) as unknown as OpenChallenge[]);
    } catch (error) {
      setChallenges([]);
      setErrorMsg(friendlyError(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedSport, userLat, userLng, forMyTeam]);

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
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>{tx('Open Challenges', 'खुला चुनौतीहरू')}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('New challenge', 'नयाँ चुनौती')} onPress={() => navigation.navigate('NewChallenge')}>
          <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
        </TouchableOpacity>
      </View>
    } scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        numColumns={columns}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={columns > 1 ? styles.columnWrapper : undefined}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadChallenges(true)} tintColor={colors.accent} />}
        ListHeaderComponent={
          <>
            <View style={styles.searchRow}>
              <Ionicons name="search-outline" size={16} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder={tx('Search host team or ground...', 'आयोजक टोली वा मैदान खोज्नुहोस्...')}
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

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectRow} contentContainerStyle={styles.selectRowContent}>
              <Select
                label={tx('Scope', 'दायरा')}
                style={styles.selectScope}
                value={forMyTeam ? 'mine' : 'all'}
                options={[
                  { value: 'all', label: tx('All open', 'सबै खुला') },
                  { value: 'mine', label: tx('For your team', 'तपाईंको टोलीको लागि') },
                ]}
                onChange={(v) => setForMyTeam(v === 'mine')}
              />
              {sports.length > 0 ? (
                <Select
                  label={tx('Sport', 'खेल')}
                  placeholder={tx('All Sports', 'सबै खेल')}
                  searchable
                  style={styles.selectSport}
                  value={String(selectedSport)}
                  options={[
                    { value: 'all', label: tx('All Sports', 'सबै खेल') },
                    ...sports.map((sp) => ({ value: String(sp.id), label: sp.name })),
                  ]}
                  onChange={(v) => setSelectedSport(v === 'all' ? 'all' : Number(v))}
                />
              ) : null}
            </ScrollView>
          </>
        }
        renderItem={({ item: c }) => (
          <View style={styles.challengeCard}>
            <View style={styles.challengeHeader}>
              <Ionicons name="flash-outline" size={20} color={colors.primary} />
              <TouchableOpacity style={{ flex: 1 }} onPress={() => navigation.navigate('TeamProfileDetail', { id: c.team_id })}>
                <Text style={[styles.challengeTitle, { color: colors.text }]} numberOfLines={1}>{c.team_name}</Text>
              </TouchableOpacity>
              {c.is_mine ? (
                <View style={styles.badge}><Text style={[styles.badgeText, { color: colors.accent }]}>{tx('YOUR TEAM', 'तपाईंको टोली')}</Text></View>
              ) : forMyTeam ? (
                <View style={styles.badge}><Text style={[styles.badgeText, { color: colors.accent }]}>{tx('FOR YOU', 'तपाईंको लागि')}</Text></View>
              ) : null}
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={tx(`Open challenge from ${c.team_name}`, `${c.team_name} को चुनौती हेर्नुहोस्`)}
              onPress={() => open(c.id)}
            >
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {sportName(sports, c.sport_id)} · {c.players_per_side} {tx('a side', 'जना प्रति टोली')} · {c.skill}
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
            </TouchableOpacity>

            <GroundLocationActions
              groundName={c.ground_name}
              userLocation={userLocation}
              compact
              hideTitle
            />

            <View style={styles.footer}>
              <Text style={[styles.meta, { color: colors.textSecondary, marginTop: 0 }]}>
                {c.team_rating_avg == null ? tx('New team', 'नयाँ टोली') : `★ ${Number(c.team_rating_avg).toFixed(1)} · ${c.team_played ?? 0} ${tx('played', 'खेलेको')}`}
              </Text>
              <Button
                label={c.my_request_status ? `${tx('Request', 'अनुरोध')} ${c.my_request_status}` : tx('View challenge', 'चुनौती हेर्नुहोस्')}
                variant="primary"
                size="sm"
                onPress={() => open(c.id)}
              />
            </View>
          </View>
        )}
        ListEmptyComponent={loading ? <ListSkeleton rows={4} /> : errorMsg ? (
          <View>
            <Text style={styles.errorText}>{errorMsg}</Text>
            <Button label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')} variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} />
          </View>
        ) : (
          <EmptyState
            emoji="⚔️"
            title={searchQuery ? tx('No matching challenges', 'मिल्दो चुनौती भेटिएन') : tx('No open challenges', 'कुनै खुला चुनौती छैन')}
            subtitle={searchQuery ? tx('Try adjusting your search or sport filter.', 'खोज वा खेल फिल्टर परिवर्तन गर्नुहोस्।') : tx('Be the first to issue a challenge!', 'पहिलो चुनौती दिनुहोस्!')}
            actions={<Button label={tx('Post Challenge', 'चुनौती पोस्ट गर्नुहोस्')} variant="primary" size="sm" onPress={() => navigation.navigate('NewChallenge')} />}
          />
        )}
      />
    </Screen>
  );
}
