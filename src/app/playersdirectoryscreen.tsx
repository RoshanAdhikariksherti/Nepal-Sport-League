import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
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
import { useLanguage } from '@/lib/i18n';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { Avatar, ErrorState, Select, showToast, useToast } from '@/components/ui';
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
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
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
        selectRow: { flexGrow: 0, marginTop: 2 },
        selectRowContent: { gap: 10, paddingRight: 4, paddingBottom: 8 },
        selectSort: { width: 160, marginBottom: 0 },
        selectSkill: { width: 160, marginBottom: 0 },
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
        showToast.info(tx('Messaging is temporarily unavailable. Please try again later.', 'सन्देश प्रवाह अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।'), tx('Chats unavailable', 'च्याट अनुपलब्ध'));
        return;
      }
      setChatFor(player.id);
      try {
        const { data, error: chatError } = await supabase.rpc('start_direct_chat', { p_user_id: player.id });
        if (chatError) throw chatError;
        if (!data) throw new Error(tx('Please try again.', 'कृपया फेरि प्रयास गर्नुहोस्।'));
        navigation.navigate('MatchChat', { conversationId: data, title: player.display_name });
      } catch (cause) {
        showToast.error(friendlyError(cause), tx('Could not open chat', 'च्याट खोल्न सकिएन'));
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
        toast.info(tx('Enable GPS location to sort players by distance.', 'खेलाडीहरू दूरी अनुसार क्रमबद्ध गर्न GPS स्थान सक्षम गर्नुहोस्।'));
      }
    }
  };

  const fetchPage = useCallback(
    async (offset: number, limit: number) => {
      const { data, error: rpcError } = await cachedRpc('search_players', {
        p_q: search.trim() || null,
        p_skill: skillFilter === 'all' ? null : skillFilter,
        p_lat: sortBy === 'distance' && userLocation ? userLocation.latitude : null,
        p_lng: sortBy === 'distance' && userLocation ? userLocation.longitude : null,
        p_sort: sortBy,
        p_limit: limit,
        p_offset: offset,
      }, 20000);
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
    : tx('The player directory is temporarily unavailable. Please try again later.', 'खेलाडी निर्देशिका अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।');

  const renderPlayer = useCallback(
    ({ item }: { item: Player }) => (
      <View style={[styles.playerCard, columns > 1 && styles.playerCardGrid]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${tx('View', 'हेर्नुहोस्')} ${item.display_name}${tx("'s profile", 'को प्रोफाइल')}`}
          style={styles.playerPressable}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('SinglePlayerProfile', { id: item.id })}
        >
          <Avatar name={item.display_name} imageUrl={item.avatar_url} size="md" />
          <View style={styles.playerCopy}>
            <View style={styles.nameRow}>
              <Text style={styles.playerName}>{item.display_name}</Text>
              <Text style={styles.rating}>
                {item.rating_avg == null ? tx('New', 'नयाँ') : `★ ${Number(item.rating_avg).toFixed(1)}`}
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
                .join(' · ') || tx('Player', 'खेलाडी')}
            </Text>
            <Text style={styles.reviews}>
              {item.matches_played} {tx('matches', 'खेलहरू')} · {item.r_count} {tx('ratings', 'मूल्याङ्कन')} ·{' '}
              {item.reliability_pct == null ? '—' : `${Math.round(Number(item.reliability_pct))}% ${tx('reliable', 'विश्वसनीय')}`}
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${tx('Message', 'सन्देश')} ${item.display_name}`}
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
            accessibilityLabel={tx('Go back', 'पछाडि')}
            style={styles.backBtn}
            onPress={navigation.goBack}
          >
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <Text style={styles.title}>{tx('Players', 'खेलाडीहरू')}</Text>
        </View>
        <Text style={styles.sub}>{tx('Find players and view their public stats.', 'खेलाडी खोज्नुहोस् र तिनको सार्वजनिक तथ्याङ्क हेर्नुहोस्।')}</Text>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={tx('Search by name or position', 'नाम वा स्थान अनुसार खोज्नुहोस्')}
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.selectRow}
          contentContainerStyle={styles.selectRowContent}
        >
          <Select
            label={tx('Sort by', 'क्रमबद्ध')}
            style={styles.selectSort}
            value={sortBy}
            options={[
              { value: 'top', label: tx('Top Rated', 'उच्च मूल्याङ्कित') },
              { value: 'name', label: tx('A–Z', 'क–ज्ञ') },
              { value: 'distance', label: tx('Near Me', 'नजिकै') },
            ]}
            onChange={(v) => void handleSortChange(v as SortMode)}
          />
          <Select
            label={tx('Skill', 'सीप')}
            style={styles.selectSkill}
            value={skillFilter}
            options={[
              { value: 'all', label: tx('All Skills', 'सबै सीप') },
              { value: 'beginner', label: tx('Beginner', 'नयाँ') },
              { value: 'intermediate', label: tx('Intermediate', 'मध्यम') },
              { value: 'pro', label: tx('Pro', 'पेशेवर') },
            ]}
            onChange={(v) => setSkillFilter(v as SkillFilter)}
          />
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
              title={tx('Could not load players', 'खेलाडी लोड गर्न सकिएन')}
              message={listError}
              onRetry={() => void refresh()}
            />
          ) : (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>
                {search ? `${tx('No players match', 'कुनै खेलाडी भेटिएन')}: “${search}”.` : tx('No discoverable players yet.', 'अहिलेसम्म कुनै खोज्न मिल्ने खेलाडी छैन।')}
              </Text>
            </View>
          )
        }
        renderItem={renderPlayer}
      />
    </SafeAreaView>
  );
}
