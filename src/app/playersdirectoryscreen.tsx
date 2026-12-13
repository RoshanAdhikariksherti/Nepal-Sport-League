import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { Avatar, ErrorState, useToast } from '@/components/ui';
import { getImageUrl } from '@/lib/storage';
import { formatDistance } from '@/lib/nearby';
import { useLiveUserLocation } from '@/lib/ground-location';

type Player = {
  id: string;
  display_name: string;
  avatar_path?: string | null;
  avatar_url?: string | null;
  position: string | null;
  skill: string;
  matches_played: number;
  rating_avg: number | null;
  r_count: number;
  reliability_pct: number | null;
  distance_km?: number | null;
  area_label: string | null;
};

type SortMode = 'top' | 'name' | 'distance';
type SkillFilter = 'all' | 'beginner' | 'intermediate' | 'pro';

export default function PlayersDirectoryScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const navigation = useAppNavigation();
  const { columns } = useResponsive();
  const params = useLocalSearchParams<{ q?: string }>();
  const [search, setSearch] = useState(params.q ?? '');
  const [sortBy, setSortBy] = useState<SortMode>('top');
  const [skillFilter, setSkillFilter] = useState<SkillFilter>('all');
  const [chatFor, setChatFor] = useState<string | null>(null);
  const { location: userLocation, refreshOnce } = useLiveUserLocation(false);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: { padding: 16, paddingBottom: 10 },
        headerTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
        backBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
        title: { color: colors.text, fontSize: 20, fontWeight: 'bold' },
        sub: { color: colors.textMuted, fontSize: 12, marginBottom: 12 },
        searchBox: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderRadius: 8,
          paddingHorizontal: 10,
          minHeight: 40,
          marginBottom: 10,
        },
        searchInput: { flex: 1, color: colors.text, paddingVertical: 8, marginLeft: 6, fontSize: 13 },
        chipRow: { flexDirection: 'row', marginBottom: 6, flexGrow: 0 },
        chip: {
          paddingHorizontal: 11,
          paddingVertical: 6,
          borderRadius: 14,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          marginRight: 6,
        },
        chipActive: {
          backgroundColor: colors.accent,
          borderColor: colors.accent,
        },
        chipText: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
        chipTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
        content: { paddingHorizontal: 16, paddingBottom: 24, flexGrow: 1 },
        columnRow: { gap: 12 },
        playerCard: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 10,
          marginBottom: 8,
          minWidth: 0,
        },
        playerCardGrid: { flex: 1 },
        playerPressable: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
        playerCopy: { flex: 1, marginLeft: 10, minWidth: 0 },
        chatBtn: {
          marginLeft: 8,
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        },
        nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
        playerName: { color: colors.text, fontWeight: 'bold', fontSize: 14, flexShrink: 1 },
        rating: { color: colors.accent, fontWeight: 'bold', fontSize: 12 },
        playerRole: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
        reviews: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
        emptyWrap: { alignItems: 'center', paddingVertical: 32 },
        emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
        loader: { marginTop: 24 },
      }),
    [colors],
  );

  const openChat = useCallback(
    async (player: Player) => {
      if (chatFor) return;
      if (!isSupabaseConfigured) {
        Alert.alert('Chats unavailable', 'Messaging is temporarily unavailable. Please try again later.');
        return;
      }
      setChatFor(player.id);
      try {
        const { data, error: chatError } = await supabase.rpc('start_direct_chat', { p_user_id: player.id });
        if (chatError) throw chatError;
        if (!data) throw new Error('Please try again.');
        navigation.navigate('MatchChat', { conversationId: data, title: player.display_name });
      } catch (cause) {
        Alert.alert('Could not open chat', friendlyError(cause));
      } finally {
        setChatFor(null);
      }
    },
    [chatFor, navigation],
  );

  const handleSortChange = async (nextSort: SortMode) => {
    setSortBy(nextSort);
    if (nextSort === 'distance' && !userLocation) {
      const loc = await refreshOnce();
      if (!loc) {
        toast.info('Enable GPS location to sort players by distance.');
      }
    }
  };

  const fetchPage = useCallback(
    async (offset: number, limit: number) => {
      const { data, error: rpcError } = await supabase.rpc('search_players', {
        p_q: search.trim() || null,
        p_skill: skillFilter === 'all' ? null : skillFilter,
        p_lat: sortBy === 'distance' && userLocation ? userLocation.latitude : null,
        p_lng: sortBy === 'distance' && userLocation ? userLocation.longitude : null,
        p_sort: sortBy,
        p_limit: limit,
        p_offset: offset,
      });
      if (rpcError) throw rpcError;
      const rawRows = (data ?? []) as (Player & { total_count?: number })[];
      const rows = await Promise.all(
        rawRows.map(async (row) => ({
          ...row,
          avatar_url: row.avatar_path ? await getImageUrl('avatars', row.avatar_path).catch(() => null) : null,
        })),
      );
      return { rows, total: rawRows[0]?.total_count ?? null };
    },
    [search, skillFilter, sortBy, userLocation],
  );

  const { items: players, status, error, loadingMore, loadMore, refresh } = usePaginatedList<Player>({
    queryKey: `${search.trim()}|${sortBy}|${skillFilter}|${userLocation?.latitude ?? ''}`,
    fetchPage,
    getKey: (player) => player.id,
    pageSize: 25,
    debounceMs: search.trim() ? 250 : 0,
    enabled: isSupabaseConfigured,
  });

  const loading = status === 'loading';
  const listError = isSupabaseConfigured
    ? error
    : 'The player directory is temporarily unavailable. Please try again later.';

  const renderPlayer = useCallback(
    ({ item }: { item: Player }) => (
      <View style={[styles.playerCard, columns > 1 && styles.playerCardGrid]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`View ${item.display_name}'s profile`}
          style={styles.playerPressable}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('SinglePlayerProfile', { id: item.id })}
        >
          <Avatar name={item.display_name} imageUrl={item.avatar_url} size="md" />
          <View style={styles.playerCopy}>
            <View style={styles.nameRow}>
              <Text style={styles.playerName}>{item.display_name}</Text>
              <Text style={styles.rating}>
                {item.rating_avg == null ? 'New' : `★ ${Number(item.rating_avg).toFixed(1)}`}
              </Text>
            </View>
            <Text style={styles.playerRole}>
              {[
                item.position,
                item.skill,
                item.area_label,
                item.distance_km != null ? formatDistance(Number(item.distance_km)) : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Player'}
            </Text>
            <Text style={styles.reviews}>
              {item.matches_played} matches · {item.r_count} ratings ·{' '}
              {item.reliability_pct == null ? '—' : `${Math.round(Number(item.reliability_pct))}% reliable`}
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Message ${item.display_name}`}
          hitSlop={8}
          style={styles.chatBtn}
          disabled={chatFor !== null}
          onPress={() => void openChat(item)}
        >
          {chatFor === item.id ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Ionicons name="chatbubble-ellipses-outline" size={19} color={colors.accent} />
          )}
        </TouchableOpacity>
      </View>
    ),
    [chatFor, colors.accent, columns, navigation, openChat, styles],
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <View style={styles.headerTop}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
            onPress={navigation.goBack}
          >
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <Text style={styles.title}>Players</Text>
        </View>
        <Text style={styles.sub}>Find players and view their public stats.</Text>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name or position"
            placeholderTextColor={colors.textPlaceholder}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {search.length > 0 && (
            <TouchableOpacity accessibilityRole="button" onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
          {(
            [
              { key: 'top', label: 'Top Rated' },
              { key: 'name', label: 'A–Z' },
              { key: 'distance', label: 'Near Me' },
            ] as const
          ).map((item) => (
            <TouchableOpacity
              key={item.key}
              accessibilityRole="button"
              accessibilityState={{ selected: sortBy === item.key }}
              style={[styles.chip, sortBy === item.key && styles.chipActive]}
              onPress={() => void handleSortChange(item.key)}
            >
              <Text style={[styles.chipText, sortBy === item.key && styles.chipTextActive]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
          {(
            [
              { key: 'all', label: 'All Skills' },
              { key: 'beginner', label: 'Beginner' },
              { key: 'intermediate', label: 'Intermediate' },
              { key: 'pro', label: 'Pro' },
            ] as const
          ).map((item) => (
            <TouchableOpacity
              key={item.key}
              accessibilityRole="button"
              accessibilityState={{ selected: skillFilter === item.key }}
              style={[styles.chip, skillFilter === item.key && styles.chipActive]}
              onPress={() => setSkillFilter(item.key)}
            >
              <Text style={[styles.chipText, skillFilter === item.key && styles.chipTextActive]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      <FlatList
        key={`players-${columns}`}
        data={players}
        extraData={chatFor}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? styles.columnRow : undefined}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, screenColumn]}
        refreshControl={
          <RefreshControl
            refreshing={loading && players.length > 0}
            onRefresh={() => {
              void refresh();
            }}
            tintColor={colors.accent}
          />
        }
        {...listPerfProps}
        onEndReached={() => loadMore()}
        onEndReachedThreshold={listEndReachedThreshold}
        ListFooterComponent={
          loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={styles.loader} /> : null
        }
        ListEmptyComponent={
          loading ? (
            <ListSkeleton rows={5} />
          ) : listError ? (
            <ErrorState
              title="Could not load players"
              message={listError}
              onRetry={() => void refresh()}
            />
          ) : (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>
                {search ? `No players match “${search}”.` : 'No discoverable players yet.'}
              </Text>
            </View>
          )
        }
        renderItem={renderPlayer}
      />
    </SafeAreaView>
  );
}
