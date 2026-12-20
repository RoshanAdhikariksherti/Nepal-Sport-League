import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, AppState, FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { toggleMute } from '@/lib/messaging';
import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { screenColumn } from '@/lib/responsive';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { ListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { Avatar, ErrorState, Segmented } from '@/components/ui';

type Chat = { conversation_id: string; kind: 'match' | 'team' | 'direct'; title: string; match_id: string | null; team_id: string | null; starts_at: string | null; last_body: string | null; last_at: string; last_sender: string | null; unread_count: number; muted: boolean };
type ChatFilter = 'All' | 'Matches' | 'Teams' | 'People';
type PublicUser = { id: string; display_name: string; avatar_path: string | null; avatar_url?: string | null; bio: string | null };
type AvailableTeam = { id: string; name: string; sport_id: number; skill: string; team_size: number; members: number; rating_avg: number | null; my_membership: string | null };

export default function ChatsListScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const filterLabel = (f: ChatFilter) => f === 'All' ? tx('All', 'सबै') : f === 'Matches' ? tx('Matches', 'खेलहरू') : f === 'Teams' ? tx('Teams', 'टिमहरू') : tx('People', 'मानिसहरू');
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: { padding: 16 }, titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, title: { color: colors.text, fontSize: 20, fontWeight: 'bold' }, newChat: { flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: colors.accent, borderRadius: 18, paddingVertical: 7, paddingHorizontal: 11 }, newChatText: { color: colors.onPrimary, fontSize: 12, fontWeight: 'bold' }, searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 8, paddingHorizontal: 10, marginTop: 10, minHeight: 42 }, searchInput: { flex: 1, color: colors.text, paddingVertical: 8, marginLeft: 6 }, segmentWrap: { paddingHorizontal: 16, marginBottom: 6 }, content: { paddingHorizontal: 16, paddingBottom: 16, flexGrow: 1 }, sectionHeading: { marginBottom: 10 }, sectionTitle: { color: colors.text, fontSize: 15, fontWeight: 'bold' }, sectionHint: { color: colors.textMuted, fontSize: 11, marginTop: 2 }, chatCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, padding: 12, borderRadius: 10, marginBottom: 8 }, avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' }, avatarText: commonStyles.avatarText, chatCopy: { flex: 1, marginLeft: 10, minWidth: 0 }, cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 }, chatName: { color: colors.text, fontWeight: 'bold', fontSize: 14, flex: 1 }, chatTime: { color: colors.textMuted, fontSize: 10 }, chatType: { color: colors.accent, fontSize: 11 }, chatMsg: { color: colors.textSecondary, fontSize: 12, marginTop: 2 }, unread: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginLeft: 8 }, unreadText: { color: colors.onPrimary, fontSize: 10, fontWeight: 'bold' }, chatErrorWrap: { paddingHorizontal: 16 }, chatErrorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8, padding: 10, borderRadius: 8, backgroundColor: colors.dangerDeep }, chatErrorText: { flex: 1, color: colors.dangerSurface, fontSize: 12, lineHeight: 17 }, empty: { color: colors.textMuted, textAlign: 'center', marginTop: 28, paddingHorizontal: 24 } }), [colors]);

  const navigation = useAppNavigation();
  const [filter, setFilter] = useState<ChatFilter>('All');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [availableTeams, setAvailableTeams] = useState<AvailableTeam[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [error, setError] = useState('');
  const [chatFor, setChatFor] = useState<string | null>(null);
  const [chatError, setChatError] = useState('');

  const fetchChats = useCallback(async (offset: number, limit: number) => {
    const { data, error: rpcError } = await supabase.rpc('list_my_chats', {
      p_q: query.trim() || null,
      p_limit: limit,
      p_offset: offset,
    });
    if (rpcError) throw rpcError;
    return { rows: (data ?? []) as Chat[] };
  }, [query]);

  // 30-row pages keep the first paint small on a cold start and let users with
  // hundreds of conversations scroll back through all of them.
  const {
    items: chats,
    status,
    error: listError,
    loadingMore,
    loadMore,
    refresh,
  } = usePaginatedList<Chat>({
    queryKey: query.trim(),
    fetchPage: fetchChats,
    getKey: (chat) => chat.conversation_id,
    pageSize: 30,
    debounceMs: query.trim() ? 250 : 0,
    enabled: isSupabaseConfigured,
  });
  const loading = status === 'loading';
  const chatsError = isSupabaseConfigured ? listError : tx('Chats are temporarily unavailable. Please try again later.', 'च्याटहरू अस्थायी रूपमा उपलब्ध छैनन्। कृपया पछि प्रयास गर्नुहोस्।');

  // Realtime only invalidates the first page. Debounced so a busy group chat
  // produces one refetch instead of one per message.
  useFocusEffect(useCallback(() => {
    if (!isSupabaseConfigured) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase.channel('my-chat-list').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { refresh(); }, 700);
      }).subscribe(realtimeStatusLogger('my-chat-list'));
    } catch {
      channel = null;
    }
    const appStateSub = AppState?.addEventListener?.('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      appStateSub?.remove?.();
      if (timer) clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [refresh]));

  const loadPeople = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setPeopleLoading(true);
    setError('');
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data, error: peopleError } = await supabase
        .from('profiles')
        .select('id, display_name, avatar_path, bio')
        .neq('id', auth.user.id)
        .order('display_name')
        .limit(100);
      if (peopleError) throw peopleError;
      const uniqueRows = Array.from(new Map(((data ?? []) as PublicUser[]).map((user) => [user.id, user])).values());
      const resolved = await Promise.all(
        uniqueRows.map(async (u) => ({
          ...u,
          avatar_url: u.avatar_path ? await getImageUrl('avatars', u.avatar_path).catch(() => null) : null,
        })),
      );
      setUsers(resolved);
    } catch (cause: unknown) {
      setError(friendlyError(cause));
    } finally {
      setPeopleLoading(false);
    }
  }, []);

  const loadTeams = useCallback(async () => {
    setTeamsLoading(true);
    setError('');
    try {
      if (!isSupabaseConfigured) throw new Error(tx('Team directory is temporarily unavailable.', 'टिम निर्देशिका अस्थायी रूपमा उपलब्ध छैन।'));
      const { data, error: teamsError } = await supabase.rpc('search_teams', {
        p_q: query.trim() || null,
        p_sport: null,
        p_skill: null,
        p_lat: null,
        p_lng: null,
        p_radius_km: null,
        p_sort: 'top',
        p_limit: 50,
        p_offset: 0,
      });
      if (teamsError) throw teamsError;
      setAvailableTeams(Array.from(new Map(((data ?? []) as AvailableTeam[]).map((team) => [team.id, team])).values()));
    } catch (cause: unknown) {
      setAvailableTeams([]);
      setError(friendlyError(cause));
    } finally {
      setTeamsLoading(false);
    }
  }, [query]);

  // Load the people directory only when the user opens New chat.
  useFocusEffect(useCallback(() => {
    if (filter !== 'People' || users.length) return;
    void loadPeople();
  }, [filter, users.length, loadPeople]));

  useFocusEffect(useCallback(() => {
    if (filter !== 'Teams') return;
    void loadTeams();
  }, [filter, loadTeams]));

  // Deduplicate match and team rows by their IDs. Direct chats have one row per
  // person by the direct_conversation_pairs primary key.
  const uniqueChats = Array.from(new Map(chats.map((chat) => {
    const key = chat.kind === 'match' ? `match:${chat.match_id ?? chat.conversation_id}` : chat.kind === 'team' ? `team:${chat.team_id ?? chat.conversation_id}` : `direct:${chat.conversation_id}`;
    return [key, chat] as const;
  })).values());
  const visibleChats = uniqueChats.filter((chat) => filter === 'All' || (filter === 'Matches' ? chat.kind === 'match' : filter === 'Teams' ? chat.kind === 'team' : chat.kind === 'direct'))
    .filter((chat) => !query.trim() || `${chat.title} ${chat.last_body ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  const visibleUsers = users.filter((user) => !query.trim() || (user.display_name ?? '').toLowerCase().includes(query.trim().toLowerCase()));
  const openUserChat = async (user: PublicUser) => {
    if (chatFor) return;
    if (!isSupabaseConfigured) { setChatError(tx('Messaging is temporarily unavailable. Please try again later.', 'सन्देश प्रेषण अस्थायी रूपमा उपलब्ध छैन। कृपया पछि प्रयास गर्नुहोस्।')); return; }
    setChatFor(user.id); setChatError('');
    try {
      const { data, error: chatError } = await supabase.rpc('start_direct_chat', { p_user_id: user.id });
      if (chatError) throw chatError;
      if (!data) throw new Error(tx('Please try again.', 'कृपया फेरि प्रयास गर्नुहोस्।'));
      navigation.navigate('MatchChat', { conversationId: data, title: user.display_name });
    } catch (cause: unknown) {
      const message = friendlyError(cause);
      setChatError(tx(`Could not open chat with ${user.display_name}: ${message}`, `${user.display_name} सँग च्याट खोल्न सकिएन: ${message}`));
      Alert.alert(tx('Could not open chat', 'च्याट खोल्न सकिएन'), message);
    } finally { setChatFor(null); }
  };
  // search_teams exposes the viewer's team role (admin / captain / vice_captain /
  // player) or null. Comparing against the literal 'member' never matched, so team
  // chats were unreachable from this list.
  const isTeamMember = (membership: string | null | undefined) => Boolean(membership);
  const openTeam = async (team: AvailableTeam) => {
    if (!isTeamMember(team.my_membership)) { navigation.navigate('TeamProfileDetail', { id: team.id }); return; }
    const { data, error: conversationError } = await supabase.from('conversations').select('id').eq('kind', 'team').eq('team_id', team.id).maybeSingle();
    if (conversationError) { Alert.alert(tx('Could not open team chat', 'टिम च्याट खोल्न सकिएन'), friendlyError(conversationError)); return; }
    if (data?.id) navigation.navigate('MatchChat', { conversationId: data.id, title: team.name });
    else navigation.navigate('TeamProfileDetail', { id: team.id });
  };
  const initials = (value: string) => String(value ?? '').trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('');
  const chatDate = (value: string | null) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString() : '';
  };
  const promptMuteToggle = useCallback((chat: Chat) => {
    const nextMuted = !chat.muted;
    Alert.alert(
      nextMuted ? tx('Mute conversation?', 'संवाद मौन गर्ने?') : tx('Unmute conversation?', 'संवाद सुनइने बनाउने?'),
      nextMuted
        ? tx(`Stop push notifications for "${chat.title ?? 'this chat'}"?`, `"${chat.title ?? tx('this chat', 'यो च्याट')}" का लागि पुश सूचनाहरू बन्द गर्ने?`)
        : tx(`Resume push notifications for "${chat.title ?? 'this chat'}"?`, `"${chat.title ?? tx('this chat', 'यो च्याट')}" का लागि पुश सूचनाहरू सुचारु गर्ने?`),
      [
        { text: tx('Cancel', 'रद्द गर्नुहोस्'), style: 'cancel' },
        {
          text: nextMuted ? tx('Mute', 'मौन') : tx('Unmute', 'सुनइने'),
          onPress: () => {
            void toggleMute(chat.conversation_id, nextMuted)
              .then(() => refresh())
              .catch((err) => Alert.alert(tx('Could not update mute', 'मौन अद्यावधिक गर्न सकिएन'), friendlyError(err)));
          },
        },
      ],
    );
  }, [refresh]);
  const renderChat = useCallback(({ item }: { item: Chat }) => <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx(`Open chat: ${item.title ?? 'Chat'}`, `च्याट खोल्नुहोस्: ${item.title ?? tx('Chat', 'च्याट')}`)} style={styles.chatCard} onPress={() => navigation.navigate('MatchChat', { conversationId: item.conversation_id, title: item.title ?? 'Chat', ...(item.match_id ? { matchId: item.match_id } : {}) })} onLongPress={() => promptMuteToggle(item)}>
    <View style={styles.avatar}><Text style={styles.avatarText}>{initials(item.title ?? '')}</Text></View><View style={styles.chatCopy}><View style={styles.cardTop}><Text style={styles.chatName} numberOfLines={1}>{item.title ?? 'Chat'}</Text>{item.muted ? <Ionicons name="volume-mute-outline" size={13} color={colors.textMuted} /> : null}<Text style={styles.chatTime}>{chatDate(item.last_at)}</Text></View><Text style={styles.chatMsg} numberOfLines={1}>{item.last_sender ? `${item.last_sender}: ` : ''}{item.last_body ?? (item.kind === 'match' ? tx('Match chat', 'मेल च्याट') : item.kind === 'team' ? tx('Team group chat', 'टिम समूह च्याट') : tx('Start a conversation', 'संवाद सुरु गर्नुहोस्'))}</Text></View>{item.unread_count > 0 ? <View style={styles.unread}><Text style={styles.unreadText}>{item.unread_count}</Text></View> : null}
  </TouchableOpacity>, [colors.textMuted, navigation, promptMuteToggle, styles]);

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
    <View style={[styles.header, screenColumn]}><View style={styles.titleRow}><Text style={styles.title}>{tx('Chats', 'च्याटहरू')}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel={filter === 'People' ? tx('Done selecting people', 'मानिस छानाइयो') : tx('New chat', 'नयाँ च्याट')} style={styles.newChat} onPress={() => setFilter(filter === 'People' ? 'All' : 'People')}><Ionicons name="create-outline" size={18} color={colors.onPrimary} /><Text style={styles.newChatText}>{filter === 'People' ? tx('Done', 'भयो') : tx('New chat', 'नयाँ च्याट')}</Text></TouchableOpacity></View><View style={styles.searchBox}><Ionicons name="search" size={16} color={colors.textMuted} /><TextInput style={styles.searchInput} placeholder={filter === 'People' ? tx('Search people', 'मानिस खोज्नुहोस्') : tx('Search chats', 'च्याट खोज्नुहोस्')} placeholderTextColor={colors.textPlaceholder} value={query} onChangeText={setQuery} returnKeyType="search" /></View></View>
    <View style={[styles.segmentWrap, screenColumn]}><Segmented options={[{ label: tx('All', 'सबै'), value: 'All' }, { label: tx('Matches', 'खेलहरू'), value: 'Matches' }, { label: tx('Teams', 'टिमहरू'), value: 'Teams' }, { label: tx('People', 'मानिसहरू'), value: 'People' }]} value={filter} onChange={(v) => setFilter(v as ChatFilter)} /></View>
    {chatError ? <View style={[styles.chatErrorWrap, screenColumn]}><View style={styles.chatErrorBox}><Ionicons name="alert-circle" size={15} color={colors.dangerSoft} /><Text style={styles.chatErrorText}>{chatError}</Text></View></View> : null}
    {filter === 'People' ? (
      <FlatList
        data={visibleUsers}
        keyExtractor={(item) => item.id}
        extraData={chatFor}
        contentContainerStyle={[styles.content, screenColumn]}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={5}
        refreshControl={<RefreshControl refreshing={peopleLoading && users.length > 0} onRefresh={() => void loadPeople()} tintColor={colors.accent} />}
        ListHeaderComponent={<View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{tx('Start a conversation', 'संवाद सुरु गर्नुहोस्')}</Text><Text style={styles.sectionHint}>{tx('Choose a person to message.', 'सन्देश पठाउन व्यक्ति छान्नुहोस्।')}</Text></View>}
        ListEmptyComponent={peopleLoading ? <ListSkeleton rows={4} /> : error ? <ErrorState title={tx('Could not load people', 'मानिसहरू लोड गर्न सकिएन')} message={error} onRetry={() => void loadPeople()} /> : <Text style={styles.empty}>{tx('No people found.', 'कुनै मानिस भेटिएन।')}</Text>}
        renderItem={({ item }) => (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx(`Message ${item.display_name}`, `सन्देश पठाउनुहोस्: ${item.display_name}`)} style={styles.chatCard} onPress={() => void openUserChat(item)}>
            <Avatar name={item.display_name} imageUrl={item.avatar_url} size="md" />
            <View style={styles.chatCopy}><Text style={styles.chatName}>{item.display_name}</Text>{item.bio ? <Text style={styles.chatMsg} numberOfLines={1}>{item.bio}</Text> : null}</View>
            {chatFor === item.id ? <ActivityIndicator size="small" color={colors.accent} /> : <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.accent} />}
          </TouchableOpacity>
        )}
      />
    ) : filter === 'Teams' ? (
      <FlatList
        data={availableTeams.filter((team) => !query.trim() || team.name.toLowerCase().includes(query.trim().toLowerCase()))}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, screenColumn]}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={5}
        refreshControl={<RefreshControl refreshing={teamsLoading && availableTeams.length > 0} onRefresh={() => void loadTeams()} tintColor={colors.accent} />}
        ListHeaderComponent={<View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{tx('Teams', 'टिमहरू')}</Text><Text style={styles.sectionHint}>{tx('Open a team page or its group chat.', 'टिम पृष्ठ वा त्यसको समूह च्याट खोल्नुहोस्।')}</Text></View>}
        ListEmptyComponent={teamsLoading ? <ListSkeleton rows={4} /> : error ? <ErrorState title={tx('Could not load teams', 'टिमहरू लोड गर्न सकिएन')} message={error} onRetry={() => void loadTeams()} /> : <Text style={styles.empty}>{tx('No teams found.', 'कुनै टिम भेटिएन।')}</Text>}
        renderItem={({ item }) => (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx(`Team ${item.name}`, `टिम: ${item.name}`)} style={styles.chatCard} onPress={() => void openTeam(item)}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{initials(item.name)}</Text></View>
            <View style={styles.chatCopy}><Text style={styles.chatName}>{item.name}</Text><Text style={styles.chatType}>{isTeamMember(item.my_membership) ? tx('Team group chat', 'टिम समूह च्याट') : tx('Open team profile', 'टिम प्रोफाइल खोल्नुहोस्')}</Text><Text style={styles.chatMsg} numberOfLines={1}>{item.skill} · {item.members}/{item.team_size} {tx('players', 'खेलाडी')}</Text></View>
            <Ionicons name={isTeamMember(item.my_membership) ? 'chatbubble-ellipses-outline' : 'chevron-forward'} size={18} color={colors.accent} />
          </TouchableOpacity>
        )}
      />
    ) : (
      <FlatList
        data={visibleChats}
        keyExtractor={(item) => item.conversation_id}
        contentContainerStyle={[styles.content, screenColumn]}
        {...listPerfProps}
        refreshControl={<RefreshControl refreshing={status === 'loading' && chats.length > 0} onRefresh={() => { void refresh(); }} tintColor={colors.accent} />}
        onEndReached={() => loadMore()}
        onEndReachedThreshold={listEndReachedThreshold}
        ListHeaderComponent={<View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{filter === 'All' ? tx('Recent conversations', 'भर्खरका संवादहरू') : `${filterLabel(filter)} ${tx('chats', 'च्याटहरू')}`}</Text><Text style={styles.sectionHint}>{tx('Your messages in one place.', 'तपाईंका सन्देशहरू एकै ठाउँमा।')}</Text></View>}
        ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 16 }} /> : null}
        ListEmptyComponent={loading ? <ListSkeleton rows={4} /> : chatsError ? <ErrorState title={tx('Could not load chats', 'च्याटहरू लोड गर्न सकिएन')} message={chatsError} onRetry={() => void refresh()} /> : <Text style={styles.empty}>{tx('No conversations yet. Start a new chat or join a match or team.', 'अहिलेसम्म कुनै संवाद छैन। नयाँ च्याट सुरु गर्नुहोस् वा खेल वा टिममा सामेल हुनुहोस्।')}</Text>}
        renderItem={renderChat}
      />
    )}
  </SafeAreaView>;
}

