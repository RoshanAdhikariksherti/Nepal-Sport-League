import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';

type Player = { id: string; display_name: string; position: string | null; skill: string; matches_played: number; rating_avg: number | null; r_count: number; reliability_pct: number | null; area_label: string | null };

export default function PlayersDirectoryScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: { padding: 16, paddingBottom: 10 }, headerTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }, backBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' }, title: { color: colors.text, fontSize: 20, fontWeight: 'bold' }, sub: { color: colors.textMuted, fontSize: 12, marginBottom: 12 }, searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 8, paddingHorizontal: 10, minHeight: 40 }, searchInput: { flex: 1, color: colors.text, paddingVertical: 8, marginLeft: 6, fontSize: 13 }, content: { paddingHorizontal: 16, paddingBottom: 24, flexGrow: 1 }, columnRow: { gap: 12 }, playerCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, padding: 12, borderRadius: 10, marginBottom: 8, minWidth: 0 }, playerCardGrid: { flex: 1 }, playerPressable: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 }, avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' }, avatarText: commonStyles.avatarText, playerCopy: { flex: 1, marginLeft: 10, minWidth: 0 }, chatBtn: { marginLeft: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }, nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, playerName: { color: colors.text, fontWeight: 'bold', fontSize: 14, flexShrink: 1 }, rating: { color: colors.accent, fontWeight: 'bold', fontSize: 12 }, playerRole: { color: colors.textSecondary, fontSize: 11, marginTop: 2 }, reviews: { color: colors.textMuted, fontSize: 10, marginTop: 2 }, emptyWrap: { alignItems: 'center', paddingVertical: 32 }, emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' }, loader: { marginTop: 24 } }), [colors]);

  const navigation = useAppNavigation();
  const { columns } = useResponsive();
  const params = useLocalSearchParams<{ q?: string }>();
  const [search, setSearch] = useState(params.q ?? '');
  const [chatFor, setChatFor] = useState<string | null>(null);

  const openChat = useCallback(async (player: Player) => {
    if (chatFor) return;
    if (!isSupabaseConfigured) { Alert.alert('Chats unavailable', 'Messaging is temporarily unavailable. Please try again later.'); return; }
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
  }, [chatFor, navigation]);

  // Paged instead of a single 50-row page: the directory must stay usable when
  // the league grows to thousands of players. search_players already returns
  // total_count and honours p_limit/p_offset, so no server change is needed.
  const fetchPage = useCallback(async (offset: number, limit: number) => {
    const { data, error: rpcError } = await supabase.rpc('search_players', {
      p_q: search.trim() || null,
      p_sort: 'top',
      p_limit: limit,
      p_offset: offset,
    });
    if (rpcError) throw rpcError;
    const rows = (data ?? []) as (Player & { total_count?: number })[];
    return { rows, total: rows[0]?.total_count ?? null };
  }, [search]);

  const { items: players, status, error, loadingMore, loadMore } = usePaginatedList<Player>({
    queryKey: search.trim(),
    fetchPage,
    getKey: (player) => player.id,
    pageSize: 25,
    debounceMs: search.trim() ? 250 : 0,
    enabled: isSupabaseConfigured,
  });

  const loading = status === 'loading';
  const listError = isSupabaseConfigured ? error : 'The player directory is temporarily unavailable. Please try again later.';

  const renderPlayer = useCallback(({ item }: { item: Player }) => <View style={[styles.playerCard, columns > 1 && styles.playerCardGrid]}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View ${item.display_name}'s profile`} style={styles.playerPressable} activeOpacity={0.8} onPress={() => navigation.navigate('SinglePlayerProfile', { id: item.id })}>
      <View style={styles.avatar}><Text style={styles.avatarText}>{item.display_name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</Text></View>
      <View style={styles.playerCopy}><View style={styles.nameRow}><Text style={styles.playerName}>{item.display_name}</Text><Text style={styles.rating}>{item.rating_avg == null ? 'New' : `★ ${Number(item.rating_avg).toFixed(1)}`}</Text></View>
        <Text style={styles.playerRole}>{[item.position, item.skill, item.area_label].filter(Boolean).join(' · ') || 'Player'}</Text><Text style={styles.reviews}>{item.matches_played} matches · {item.r_count} ratings · {item.reliability_pct == null ? '—' : `${Math.round(Number(item.reliability_pct))}% reliable`}</Text>
      </View>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Message ${item.display_name}`} hitSlop={8} style={styles.chatBtn} disabled={chatFor !== null} onPress={() => void openChat(item)}>{chatFor === item.id ? <ActivityIndicator size="small" color={colors.accent} /> : <Ionicons name="chatbubble-ellipses-outline" size={19} color={colors.accent} />}</TouchableOpacity>
  </View>, [chatFor, colors.accent, columns, navigation, openChat, styles]);

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
    <View style={[styles.header, screenColumn]}>
      <View style={styles.headerTop}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.title}>Players</Text></View><Text style={styles.sub}>Find players and view their public stats.</Text>
      <View style={styles.searchBox}><Ionicons name="search" size={16} color={colors.textMuted} /><TextInput style={styles.searchInput} placeholder="Search by name or position" placeholderTextColor={colors.textPlaceholder} value={search} onChangeText={setSearch} autoCapitalize="none" returnKeyType="search" />{search.length > 0 && <TouchableOpacity accessibilityRole="button" onPress={() => setSearch('')}><Ionicons name="close-circle" size={16} color={colors.textMuted} /></TouchableOpacity>}</View>
    </View>
    <FlatList
      key={`players-${columns}`}
      data={players}
      extraData={chatFor}
      numColumns={columns}
      columnWrapperStyle={columns > 1 ? styles.columnRow : undefined}
      keyExtractor={(item) => item.id}
      contentContainerStyle={[styles.content, screenColumn]}
      {...listPerfProps}
      onEndReached={() => loadMore()}
      onEndReachedThreshold={listEndReachedThreshold}
      ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={styles.loader} /> : null}
      ListEmptyComponent={loading ? <ListSkeleton rows={5} /> : <View style={styles.emptyWrap}><Text style={styles.emptyText}>{listError || (search ? `No players match “${search}”.` : 'No discoverable players yet.')}</Text></View>}
      renderItem={renderPlayer}
    />
  </SafeAreaView>;
}

