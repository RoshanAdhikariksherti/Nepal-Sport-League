import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { layout, screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type TeamRow = { id: string; name: string; sport_id: number; skill: string; team_size: number; members: number; rating_avg: number | null; r_count: number; distance_km: number | null; home_area: string | null };

export default function TeamsDirectoryScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: { padding: 16, paddingBottom: 10 }, headerTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }, backBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' }, title: { color: colors.text, fontSize: 20, fontWeight: 'bold' }, sub: { color: colors.textMuted, fontSize: 12 }, searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8, paddingHorizontal: 12, minHeight: 44, backgroundColor: colors.surface, borderRadius: 10 }, gutter: { paddingHorizontal: 16 }, searchInput: { flex: 1, color: colors.text, paddingVertical: 10, fontSize: 14 }, sortRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginVertical: 8 }, filterLabel: { color: colors.textMuted, fontSize: 12, marginRight: 2 }, sortChip: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 }, activeSortChip: { backgroundColor: colors.accent }, sortText: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' }, activeSortText: { color: colors.background }, sportRow: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 }, sportChip: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 }, activeSportChip: { backgroundColor: colors.accentGreen }, sportText: { color: colors.textSecondary, fontSize: 11 }, activeSportText: { color: colors.text, fontWeight: 'bold' }, content: { padding: 16, flexGrow: 1 }, resultsText: { color: colors.textMuted, fontSize: 11, marginBottom: 10 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, card: { backgroundColor: colors.surface, borderRadius: 10, padding: 14 }, cardHeader: { flexDirection: 'row', alignItems: 'center' }, badge: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' }, badgeText: commonStyles.avatarText, teamCopy: { flex: 1, marginLeft: 10, minWidth: 0 }, teamName: { color: colors.text, fontWeight: 'bold', fontSize: 15 }, teamInfo: { color: colors.textMuted, fontSize: 11 }, ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 }, rating: { color: colors.accent, fontSize: 12 }, distance: { color: colors.textMuted, fontSize: 11, marginLeft: 'auto' }, emptyState: { alignItems: 'center', gap: 8, paddingVertical: 36 }, emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' } }), [colors]);

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const { width, columns, gutter } = useResponsive();
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(params.q ?? '');
  const [activeSport, setActiveSport] = useState('All sports');
  const [topRated, setTopRated] = useState(false);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true); setError('');
    if (!isSupabaseConfigured) { setTeams([]); setError('The team directory is temporarily unavailable. Please try again later.'); setLoading(false); return () => { active = false; }; }
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { data, error: rpcError } = await supabase.rpc('search_teams', {
        p_q: query.trim() || null,
            p_sport: activeSport === 'All sports' ? null : sports.find((sport) => sport.name === activeSport)?.id ?? null,
        p_sort: topRated ? 'top' : 'distance', p_limit: 50, p_offset: 0,
          });
          if (!active) return;
          if (rpcError) throw rpcError;
          setTeams((data ?? []) as TeamRow[]);
        } catch (cause) { if (active) { setTeams([]); setError(friendlyError(cause)); } }
        finally { if (active) setLoading(false); }
      })();
    }, query ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [activeSport, query, topRated, sports]));

  const contentWidth = Math.min(width, layout.contentMaxWidth) - gutter * 2;
  const cardWidth = columns === 1 ? contentWidth : (contentWidth - 10 * (columns - 1)) / columns;

  return <SafeAreaView style={styles.container}>
    <View style={[styles.header, screenColumn]}>
      <View style={styles.headerTop}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.title}>Teams</Text></View>
      <Text style={styles.sub}>Find teams by name, sport, area, or rating.</Text>
    </View>
    <View style={[styles.gutter, screenColumn]}><View style={styles.searchBox}><Ionicons name="search" size={18} color={colors.textMuted} /><TextInput accessibilityLabel="Search teams" style={styles.searchInput} placeholder="Search teams" placeholderTextColor={colors.textPlaceholder} value={query} onChangeText={setQuery} returnKeyType="search" autoCapitalize="none" />{query.length > 0 && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear team search" onPress={() => setQuery('')}><Ionicons name="close-circle" size={18} color={colors.textMuted} /></TouchableOpacity>}</View></View>
    <View style={[styles.sortRow, screenColumn]}><Text style={styles.filterLabel}>Sort</Text><TouchableOpacity style={[styles.sortChip, !topRated && styles.activeSortChip]} onPress={() => setTopRated(false)}><Text style={[styles.sortText, !topRated && styles.activeSortText]}>Recommended</Text></TouchableOpacity><TouchableOpacity style={[styles.sortChip, topRated && styles.activeSortChip]} onPress={() => setTopRated(true)}><Text style={[styles.sortText, topRated && styles.activeSortText]}>Top rated</Text></TouchableOpacity></View>
    <View style={screenColumn}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportRow}>{['All sports', ...sports.map((sport) => sport.name)].map((sport) => <TouchableOpacity key={sport} accessibilityRole="button" accessibilityState={{ selected: activeSport === sport }} style={[styles.sportChip, activeSport === sport && styles.activeSportChip]} onPress={() => setActiveSport(sport)}><Text style={[styles.sportText, activeSport === sport && styles.activeSportText]}>{sport}</Text></TouchableOpacity>)}</ScrollView></View>
    <FlatList
      key={`teams-${columns}`}
      data={teams}
      numColumns={columns}
      columnWrapperStyle={columns > 1 ? { gap: 10 } : undefined}
      keyExtractor={(item) => item.id}
      contentContainerStyle={[styles.content, screenColumn, { paddingHorizontal: gutter }]}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={5}
      removeClippedSubviews
      ListHeaderComponent={
        <Text style={styles.resultsText}>{loading ? 'Loading teams…' : `${teams.length} teams`}</Text>
      }
      ListEmptyComponent={
        loading ? (
          <ListSkeleton rows={4} />
        ) : error ? (
          <Text style={styles.emptyText}>{error}</Text>
        ) : (
          <View style={styles.emptyState}>
            <Ionicons name="search-outline" size={26} color={colors.textPlaceholder} />
            <Text style={styles.emptyText}>No teams match these filters.</Text>
          </View>
        )
      }
      renderItem={({ item: team }) => (
        <TouchableOpacity
          key={team.id}
          style={[styles.card, { width: cardWidth, marginBottom: 10 }]}
          onPress={() => navigation.navigate('TeamProfileDetail', { id: team.id })}
        >
          <View style={styles.cardHeader}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {team.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}
              </Text>
            </View>
            <View style={styles.teamCopy}>
              <Text style={styles.teamName}>{team.name}</Text>
              <Text style={styles.teamInfo}>
                {sportName(sports, team.sport_id)} · {team.skill} · {team.members}/{team.team_size} players
              </Text>
            </View>
          </View>
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={14} color={colors.accent} />
            <Text style={styles.rating}>
              {team.rating_avg == null ? 'New team' : `${Number(team.rating_avg).toFixed(1)} (${team.r_count})`}
            </Text>
            <Text style={styles.distance}>
              {team.distance_km == null ? team.home_area ?? '' : `${Number(team.distance_km).toFixed(1)} km`}
            </Text>
          </View>
        </TouchableOpacity>
      )}
    />
  </SafeAreaView>;
}

