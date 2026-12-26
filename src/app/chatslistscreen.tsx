import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, AppState, FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { toggleMute } from '@/lib/messaging';
import { friendlyError } from '@/lib/errors';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { screenColumn } from '@/lib/responsive';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { control } from '@/theme/colors';
import { useTheme } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { ChatsListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { Avatar, BackButton, Button, ErrorState, Segmented, showConfirm, showToast } from '@/components/ui';

type Chat = { conversation_id: string; kind: 'match' | 'team' | 'direct'; title: string; match_id: string | null; team_id: string | null; starts_at: string | null; last_body: string | null; last_at: string; last_sender: string | null; unread_count: number; muted: boolean };
type ChatFilter = 'All' | 'Matches' | 'Teams' | 'People';
type PublicUser = { id: string; display_name: string; avatar_path: string | null; avatar_url?: string | null; bio: string | null };
type AvailableTeam = { id: string; name: string; sport_id: number; skill: string; team_size: number; members: number; rating_avg: number | null; my_membership: string | null };

// Pure date formatter — shared by every chat row, so it lives at module scope to
// keep the row's identity stable across renders.
const chatDate = (value: string | null) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString() : '';
};

// search_teams exposes 'member', 'pending' (join request not yet accepted), or null.
// Treating 'pending' as a member wrongly showed "Team group chat" before acceptance.
const isTeamMember = (membership: string | null | undefined) =>
  Boolean(membership) && membership !== 'pending';
const isPendingMember = (membership: string | null | undefined) => membership === 'pending';

export default function ChatsListScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const { isOnline } = useNetworkStatus();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => (language === 'ne' ? nepali : english), [language]);
  const filterLabel = (f: ChatFilter) => f === 'All' ? tx('All', 'सबै') : f === 'Matches' ? tx('Matches', 'खेलहरू') : f === 'Teams' ? tx('Teams', 'टिमहरू') : tx('People', 'मानिसहरू');
  const styles = useMemo(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: spacing.base, paddingTop: spacing.md, paddingBottom: spacing.sm },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    title: { color: colors.text, fontSize: fontSize.h2, fontWeight: fontWeight.bold },
    searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: spacing.md, marginTop: spacing.sm, minHeight: control.touchTargetMin },
    searchInput: { flex: 1, color: colors.text, fontSize: fontSize.note, paddingVertical: spacing.sm, marginLeft: spacing.sm },
    segmentWrap: { paddingHorizontal: spacing.base, marginBottom: spacing.sm },
    offlineBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.base, marginBottom: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.sm, backgroundColor: colors.warningSoft },
    offlineText: { flex: 1, color: colors.warningAccent, fontSize: fontSize.caption },
    chatErrorWrap: { paddingHorizontal: spacing.base },
    chatErrorBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm, padding: spacing.md, borderRadius: radii.sm, backgroundColor: colors.dangerDeep },
    chatErrorText: { flex: 1, color: colors.dangerSurface, fontSize: fontSize.caption },
    content: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, flexGrow: 1 },
    sectionHeading: { marginBottom: spacing.md },
    sectionTitle: { color: colors.text, fontSize: fontSize.h3, fontWeight: fontWeight.bold },
    sectionHint: { color: colors.textMuted, fontSize: fontSize.caption, marginTop: 2 },
    chatCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing.md, borderRadius: radii.md2, marginBottom: spacing.sm, minHeight: control.touchTargetMin },
    chatCopy: { flex: 1, marginLeft: spacing.md, minWidth: 0 },
    cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    chatName: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.body, flex: 1 },
    chatTime: { color: colors.textMuted, fontSize: fontSize.label },
    chatType: { color: colors.accent, fontSize: fontSize.caption },
    chatMsg: { color: colors.textSecondary, fontSize: fontSize.small, marginTop: 2 },
    unread: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.sm },
    unreadText: { color: colors.onPrimary, fontSize: fontSize.label, fontWeight: fontWeight.bold },
    footer: { paddingVertical: spacing.base, alignItems: 'center' },
    empty: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl, paddingHorizontal: spacing.lg },
  }), [colors, spacing, radii, fontSize, fontWeight]);

  const navigation = useAppNavigation();
  const [filter, setFilter] = useState<ChatFilter>('All');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [availableTeams, setAvailableTeams] = useState<AvailableTeam[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [error, setError] = useState('');
  const [chatFor, setChatFor] = useState<string | null>(null);
  const [teamBusyId, setTeamBusyId] = useState<string | null>(null);
  const [chatError, setChatError] = useState('');

  const fetchChats = useCallback(async (offset: number, limit: number) => {
    const params = { p_q: query.trim() || null, p_limit: limit, p_offset: offset };
    const { data, error: rpcError } = await cachedRpc<Chat[]>('list_my_chats', params);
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
  // produces one refetch instead of one per message. The shared channel is owned
  // by useRealtimeChannel, which guarantees teardown on blur/unmount and pauses
  // while the app is backgrounded. Cached pages are dropped before each refresh
  // so a new message is never hidden behind the 45s cache.
  const handleChatEvent = useCallback(() => {
    invalidateRpc('list_my_chats');
    void refresh();
  }, [refresh]);
  useRealtimeChannel({ name: 'my-chat-list', table: 'messages', event: '*', onEvent: handleChatEvent, debounceMs: 700, enabled: isSupabaseConfigured });
  useRealtimeChannel({ name: 'my-chat-reads', table: 'conversation_members', event: 'UPDATE', onEvent: handleChatEvent, debounceMs: 700, enabled: isSupabaseConfigured });

  // Returning to the Chats tab from a thread refreshes unread counts & previews immediately.
  useFocusEffect(useCallback(() => {
    if (!isSupabaseConfigured) return;
    invalidateRpc('list_my_chats');
    void refresh();
  }, [refresh]));

  // Returning to the foreground refreshes the inbox, matching the previous
  // hand-rolled AppState listener.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const appStateSub = AppState?.addEventListener?.('change', (state) => {
      if (state === 'active') {
        invalidateRpc('list_my_chats');
        void refresh();
      }
    });
    return () => { appStateSub?.remove?.(); };
  }, [refresh]);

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

  const loadTeams = useCallback(async (forceFresh = false) => {
    setTeamsLoading(true);
    setError('');
    try {
      if (!isSupabaseConfigured) throw new Error(tx('Team directory is temporarily unavailable.', 'टिम निर्देशिका अस्थायी रूपमा उपलब्ध छैन।'));
      const params = {
        p_q: query.trim() || null,
        p_sport: null,
        p_skill: null,
        p_lat: null,
        p_lng: null,
        p_radius_km: null,
        p_sort: 'top',
        p_limit: 50,
        p_offset: 0,
      };
      const { data, error: teamsError } = await cachedRpc<AvailableTeam[]>('search_teams', params, undefined, undefined, forceFresh);
      if (teamsError) throw teamsError;
      setAvailableTeams(Array.from(new Map(((data ?? []) as AvailableTeam[]).map((team) => [team.id, team])).values()));
    } catch (cause: unknown) {
      setAvailableTeams([]);
      setError(friendlyError(cause));
    } finally {
      setTeamsLoading(false);
    }
  }, [query, tx]);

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
  const visibleTeams = availableTeams.filter((team) => !query.trim() || team.name.toLowerCase().includes(query.trim().toLowerCase()));

  const openUserChat = useCallback(async (user: PublicUser) => {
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
      showToast.error(message, tx('Could not open chat', 'च्याट खोल्न सकिएन'));
    } finally { setChatFor(null); }
  }, [chatFor, tx, navigation]);
  const openTeam = useCallback(async (team: AvailableTeam) => {
    if (teamBusyId) return;
    if (!isTeamMember(team.my_membership)) { navigation.navigate('TeamProfileDetail', { id: team.id }); return; }
    setTeamBusyId(team.id);
    try {
      const { data, error: conversationError } = await supabase.from('conversations').select('id').eq('kind', 'team').eq('team_id', team.id).maybeSingle();
      if (conversationError) { showToast.error(friendlyError(conversationError), tx('Could not open team chat', 'टिम च्याट खोल्न सकिएन')); return; }
      if (data?.id) navigation.navigate('MatchChat', { conversationId: data.id, title: team.name });
      else navigation.navigate('TeamProfileDetail', { id: team.id });
    } finally { setTeamBusyId(null); }
  }, [teamBusyId, tx, navigation]);

  const promptMuteToggle = useCallback(async (chat: Chat) => {
    const nextMuted = !chat.muted;
    const ok = await showConfirm({
      title: nextMuted ? tx('Mute conversation?', 'संवाद मौन गर्ने?') : tx('Unmute conversation?', 'संवाद सुनइने बनाउने?'),
      message: nextMuted
        ? tx(`Stop push notifications for "${chat.title ?? 'this chat'}"?`, `"${chat.title ?? tx('this chat', 'यो च्याट')}" का लागि पुश सूचनाहरू बन्द गर्ने?`)
        : tx(`Resume push notifications for "${chat.title ?? 'this chat'}"?`, `"${chat.title ?? tx('this chat', 'यो च्याट')}" का लागि पुश सूचनाहरू सुचारु गर्ने?`),
      confirmText: nextMuted ? tx('Mute', 'मौन') : tx('Unmute', 'सुनइने'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
    });
    if (!ok) return;
    void toggleMute(chat.conversation_id, nextMuted)
      .then(() => { invalidateRpc('list_my_chats'); refresh(); })
      .catch((err) => showToast.error(friendlyError(err), tx('Could not update mute', 'मौन अद्यावधिक गर्न सकिएन')));
  }, [refresh, tx]);

  const openChat = useCallback((chat: Chat) => {
    navigation.navigate('MatchChat', { conversationId: chat.conversation_id, title: chat.title ?? 'Chat', ...(chat.match_id ? { matchId: chat.match_id } : {}) });
  }, [navigation]);
  const muteChat = useCallback((chat: Chat) => { void promptMuteToggle(chat); }, [promptMuteToggle]);

  // Stable, dependency-complete row renderers. Each is recreated only when the
  // data it actually reads changes, so unrelated parent renders (typing in the
  // search box, an extra row arriving) do not re-render every visible row.
  const renderChat = useCallback((item: Chat) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx(`Open chat: ${item.title ?? 'Chat'}`, `च्याट खोल्नुहोस्: ${item.title ?? tx('Chat', 'च्याट')}`)} style={styles.chatCard} onPress={() => openChat(item)} onLongPress={() => muteChat(item)}>
      <Avatar name={item.title ?? tx('Chat', 'च्याट')} size="md" />
      <View style={styles.chatCopy}><View style={styles.cardTop}><Text style={styles.chatName} numberOfLines={2}>{item.title ?? 'Chat'}</Text>{item.muted ? <Ionicons name="volume-mute-outline" size={control.iconSm} color={colors.textMuted} /> : null}<Text style={styles.chatTime}>{chatDate(item.last_at)}</Text></View><Text style={styles.chatMsg} numberOfLines={2}>{item.last_sender ? `${item.last_sender}: ` : ''}{item.last_body ?? (item.kind === 'match' ? tx('Match chat', 'मेल च्याट') : item.kind === 'team' ? tx('Team group chat', 'टिम समूह च्याट') : tx('Start a conversation', 'संवाद सुरु गर्नुहोस्'))}</Text></View>{item.unread_count > 0 ? <View style={styles.unread}><Text style={styles.unreadText}>{item.unread_count}</Text></View> : null}
    </TouchableOpacity>
  ), [tx, styles, openChat, muteChat, colors.textMuted]);

  const renderUser = useCallback((item: PublicUser) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx(`Message ${item.display_name}`, `सन्देश पठाउनुहोस्: ${item.display_name}`)} style={styles.chatCard} onPress={() => void openUserChat(item)}>
      <Avatar name={item.display_name} imageUrl={item.avatar_url} size="md" />
      <View style={styles.chatCopy}><Text style={styles.chatName} numberOfLines={2}>{item.display_name}</Text>{item.bio ? <Text style={styles.chatMsg} numberOfLines={2}>{item.bio}</Text> : null}</View>
      {chatFor === item.id ? <ActivityIndicator size="small" color={colors.accent} /> : <Ionicons name="chatbubble-ellipses-outline" size={control.iconMd} color={colors.accent} />}
    </TouchableOpacity>
  ), [tx, styles, chatFor, openUserChat, colors.accent]);

  const renderTeam = useCallback((item: AvailableTeam) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx(`Team ${item.name}`, `टिम: ${item.name}`)} style={styles.chatCard} onPress={() => void openTeam(item)}>
      <Avatar name={item.name} size="md" />
      <View style={styles.chatCopy}>
        <Text style={styles.chatName} numberOfLines={2}>{item.name}</Text>
        <Text style={styles.chatType}>
          {isTeamMember(item.my_membership)
            ? tx('Team group chat', 'टिम समूह च्याट')
            : isPendingMember(item.my_membership)
              ? tx('Join request pending', 'अनुरोध विचाराधीन')
              : tx('Open team profile', 'टिम प्रोफाइल खोल्नुहोस्')}
        </Text>
        <Text style={styles.chatMsg} numberOfLines={2}>{item.skill} · {item.members}/{item.team_size} {tx('players', 'खेलाडी')}</Text>
      </View>
      {teamBusyId === item.id ? <ActivityIndicator size="small" color={colors.accent} /> : <Ionicons name={isTeamMember(item.my_membership) ? 'chatbubble-ellipses-outline' : 'chevron-forward'} size={control.iconMd} color={colors.accent} />}
    </TouchableOpacity>
  ), [tx, styles, teamBusyId, openTeam, colors.accent]);

  const renderChatItem = useCallback(({ item }: { item: Chat }) => renderChat(item), [renderChat]);
  const renderUserItem = useCallback(({ item }: { item: PublicUser }) => renderUser(item), [renderUser]);
  const renderTeamItem = useCallback(({ item }: { item: AvailableTeam }) => renderTeam(item), [renderTeam]);

  const chatHeader = <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{filter === 'All' ? tx('Recent conversations', 'भर्खरका संवादहरू') : `${filterLabel(filter)} ${tx('chats', 'च्याटहरू')}`}</Text><Text style={styles.sectionHint}>{tx('Your messages in one place.', 'तपाईंका सन्देशहरू एकै ठाउँमा।')}</Text></View>;
  const peopleHeader = <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{tx('Start a conversation', 'संवाद सुरु गर्नुहोस्')}</Text><Text style={styles.sectionHint}>{tx('Choose a person to message.', 'सन्देश पठाउन व्यक्ति छान्नुहोस्।')}</Text></View>;
  const teamsHeader = <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{tx('Teams', 'टिमहरू')}</Text><Text style={styles.sectionHint}>{tx('Open a team page or its group chat.', 'टिम पृष्ठ वा त्यसको समूह च्याट खोल्नुहोस्।')}</Text></View>;

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
    <View style={[styles.header, screenColumn]}><View style={styles.titleRow}><BackButton fallback="/(tabs)/home" /><Text style={[styles.title, { flex: 1 }]}>{tx('Chats', 'च्याटहरू')}</Text><Button variant="primary" size="sm" icon={filter === 'People' ? 'checkmark' : 'create-outline'} label={filter === 'People' ? tx('Done', 'भयो') : tx('New chat', 'नयाँ च्याट')} accessibilityLabel={filter === 'People' ? tx('Done selecting people', 'मानिस छानाइयो') : tx('New chat', 'नयाँ च्याट')} onPress={() => setFilter(filter === 'People' ? 'All' : 'People')} /></View><View style={styles.searchBox}><Ionicons name="search" size={control.iconSm} color={colors.textMuted} /><TextInput accessibilityLabel={filter === 'People' ? tx('Search people', 'मानिस खोज्नुहोस्') : tx('Search chats', 'च्याट खोज्नुहोस्')} style={styles.searchInput} placeholder={filter === 'People' ? tx('Search people', 'मानिस खोज्नुहोस्') : tx('Search chats', 'च्याट खोज्नुहोस्')} placeholderTextColor={colors.textPlaceholder} value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />{query.length > 0 ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')} onPress={() => setQuery('')} hitSlop={8}><Ionicons name="close-circle" size={control.iconSm} color={colors.textMuted} /></TouchableOpacity> : null}</View></View>
    <View style={[styles.segmentWrap, screenColumn]}><Segmented options={[{ label: tx('All', 'सबै'), value: 'All' }, { label: tx('Matches', 'खेलहरू'), value: 'Matches' }, { label: tx('Teams', 'टिमहरू'), value: 'Teams' }, { label: tx('People', 'मानिसहरू'), value: 'People' }]} value={filter} onChange={(v) => setFilter(v as ChatFilter)} /></View>
    {!isOnline && (filter !== 'People' || users.length > 0) && (
      <View style={[styles.offlineBar, screenColumn]} accessibilityRole="alert">
        <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warningAccent} />
        <Text style={styles.offlineText}>{tx('Offline — showing cached conversations.', 'अफलाइन — भण्डारित संवादहरू देखाइँदैछ।')}</Text>
      </View>
    )}
    {chatError ? <View style={[styles.chatErrorWrap, screenColumn]}><View style={styles.chatErrorBox}><Ionicons name="alert-circle" size={control.iconSm} color={colors.dangerSurface} /><Text style={styles.chatErrorText}>{chatError}</Text></View></View> : null}
    {filter === 'People' ? (
      <FlatList
        data={visibleUsers}
        keyExtractor={(item) => item.id}
        extraData={{ chatFor }}
        contentContainerStyle={[styles.content, screenColumn]}
        {...listPerfProps}
        refreshControl={<RefreshControl refreshing={peopleLoading && users.length > 0} onRefresh={() => void loadPeople()} tintColor={colors.accent} />}
        ListHeaderComponent={peopleHeader}
        ListEmptyComponent={peopleLoading ? <ChatsListSkeleton rows={5} /> : error ? <ErrorState title={tx('Could not load people', 'मानिसहरू लोड गर्न सकिएन')} message={error} onRetry={() => void loadPeople()} /> : <Text style={styles.empty}>{tx('No people found.', 'कुनै मानिस भेटिएन।')}</Text>}
        renderItem={renderUserItem}
      />
    ) : filter === 'Teams' ? (
      <FlatList
        data={visibleTeams}
        keyExtractor={(item) => item.id}
        extraData={{ teamBusyId }}
        contentContainerStyle={[styles.content, screenColumn]}
        {...listPerfProps}
        refreshControl={<RefreshControl refreshing={teamsLoading && availableTeams.length > 0} onRefresh={() => void loadTeams(true)} tintColor={colors.accent} />}
        ListHeaderComponent={teamsHeader}
        ListEmptyComponent={teamsLoading ? <ChatsListSkeleton rows={5} /> : error ? <ErrorState title={tx('Could not load teams', 'टिमहरू लोड गर्न सकिएन')} message={error} onRetry={() => void loadTeams(true)} /> : <Text style={styles.empty}>{tx('No teams found.', 'कुनै टिम भेटिएन।')}</Text>}
        renderItem={renderTeamItem}
      />
    ) : (
      <FlatList
        data={visibleChats}
        keyExtractor={(item) => item.conversation_id}
        contentContainerStyle={[styles.content, screenColumn]}
        {...listPerfProps}
        refreshControl={<RefreshControl refreshing={status === 'loading' && chats.length > 0} onRefresh={() => { invalidateRpc('list_my_chats'); void refresh(); }} tintColor={colors.accent} />}
        onEndReached={() => loadMore()}
        onEndReachedThreshold={listEndReachedThreshold}
        ListHeaderComponent={chatHeader}
        ListFooterComponent={loadingMore ? <View style={styles.footer}><ActivityIndicator size="small" color={colors.accent} /></View> : null}
        ListEmptyComponent={loading ? <ChatsListSkeleton rows={6} /> : chatsError ? <ErrorState title={tx('Could not load chats', 'च्याटहरू लोड गर्न सकिएन')} message={chatsError} onRetry={() => { invalidateRpc('list_my_chats'); void refresh(); }} /> : <Text style={styles.empty}>{tx('No conversations yet. Start a new chat or join a match or team.', 'अहिलेसम्म कुनै संवाद छैन। नयाँ च्याट सुरु गर्नुहोस् वा खेल वा टिममा सामेल हुनुहोस्।')}</Text>}
        renderItem={renderChatItem}
      />
    )}
  </SafeAreaView>;
}
