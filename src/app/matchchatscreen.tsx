import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger, writeDiagnosticLog } from '@/lib/diagnostics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { messageSchema } from '@/lib/schemas';
import { layout } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Message = { id: number; sender_id: string; body: string; created_at: string };

/** Messages fetched per page (initial window and each older page). */
const MESSAGE_PAGE_SIZE = 50;

export default function MatchChatScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, flex: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.backgroundDeep, borderBottomWidth: 1, borderBottomColor: colors.surfaceAlt, width: '100%', maxWidth: layout.chatMaxWidth, alignSelf: 'center' }, headerCopy: { flex: 1 }, title: { color: colors.text, fontWeight: 'bold', fontSize: 16 }, subtitle: { color: colors.accent, fontSize: 11, marginTop: 2 }, loader: { marginTop: 30 }, error: { color: colors.dangerSoft, textAlign: 'center', padding: 24 }, list: { flexGrow: 1, padding: 16, justifyContent: 'flex-end', width: '100%', maxWidth: layout.chatMaxWidth, alignSelf: 'center' }, empty: commonStyles.empty, bubble: { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, marginBottom: 10 }, mine: { backgroundColor: colors.accentEmerald, alignSelf: 'flex-end', borderBottomRightRadius: 2 }, theirs: { backgroundColor: colors.surface, alignSelf: 'flex-start', borderBottomLeftRadius: 2 }, body: { color: colors.text, fontSize: 14, lineHeight: 19 }, time: { color: 'rgba(255,255,255,0.6)', fontSize: 9, marginTop: 4, alignSelf: 'flex-end' }, inputRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.backgroundDeep, alignItems: 'center', gap: 8, width: '100%', maxWidth: layout.chatMaxWidth, alignSelf: 'center' }, input: { flex: 1, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, fontSize: 14 }, send: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }, disabled: { opacity: 0.45 } }), [colors]);

  const navigation = useAppNavigation();
  const { conversationId: routeConversationId, matchId, teamId, title } = useLocalSearchParams<{ conversationId?: string; matchId?: string; teamId?: string; title?: string }>();
  const [conversationId, setConversationId] = useState(routeConversationId ?? '');
  const [currentUserId, setCurrentUserId] = useState('');
  const [chatTitle, setChatTitle] = useState(title ?? 'Chat');
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);
  const scrollToEndPending = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    void reloadKey;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void (async () => {
      setLoading(true); setError(''); setMessages([]); setConversationId(''); setCurrentUserId(''); setChatTitle(title ?? 'Chat');
      if (!isSupabaseConfigured) throw new Error('Chats are temporarily unavailable. Please try again later.');
      // getSession is local; auth.getUser() added a full network round-trip to
      // every chat open before the first message could even be requested.
      const { data: sessionData } = await supabase.auth.getSession();
      const viewer = sessionData.session?.user;
      if (!viewer) throw new Error('Sign in to view this chat.');
      let id = routeConversationId ?? '';
      if (!id && matchId) {
        const { data, error } = await supabase.from('conversations').select('id').eq('match_id', matchId).maybeSingle();
        if (error) throw error;
        id = data?.id ?? '';
      }
      if (!id && teamId) {
        const { data, error } = await supabase.from('conversations').select('id').eq('kind', 'team').eq('team_id', teamId).maybeSingle();
        if (error) throw error;
        id = data?.id ?? '';
      }
      if (!id) throw new Error('This conversation could not be found.');
      // Access check and history are independent: one round-trip instead of two.
      // Opening on the newest page (not the oldest) keeps a busy conversation
      // readable; older pages are fetched on demand from the list.
      const [memberResult, messagesResult] = await Promise.all([
        supabase.from('conversation_members').select('conversation_id').eq('conversation_id', id).eq('user_id', viewer.id).maybeSingle(),
        supabase
          .from('messages')
          .select('id, sender_id, body, created_at')
          .eq('conversation_id', id)
          .is('deleted_at', null)
          .order('id', { ascending: false })
          .limit(MESSAGE_PAGE_SIZE),
      ]);
      if (memberResult.error) throw memberResult.error;
      if (!memberResult.data) throw new Error('You do not have access to this conversation.');
      if (messagesResult.error) throw messagesResult.error;
      const { data } = messagesResult;
      if (!active) return;
      const page = ((data ?? []) as Message[]).slice().reverse();
      setConversationId(id);
      setCurrentUserId(viewer.id);
      setMessages(page);
      setHasOlder(page.length >= MESSAGE_PAGE_SIZE);
      // Land on the newest message once the list has measured its content.
      scrollToEndPending.current = true;
      if (!title) {
        const { data: conversation } = await supabase.from('conversations').select('kind, team_id').eq('id', id).maybeSingle();
        if (conversation?.kind === 'team' && conversation.team_id) {
          const { data: team } = await supabase.from('teams').select('name').eq('id', conversation.team_id).maybeSingle();
          if (active) setChatTitle(team?.name ?? 'Team chat');
        } else if (active) setChatTitle('Match chat');
      }
      await supabase.rpc('mark_conversation_read', { p_conversation_id: id });
      if (!active) return;
      channel = supabase.channel(`messages:${id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` }, (payload) => {
        const row = payload.new as Message;
        if (!active) return;
        setMessages((current) => current.some((item) => item.id === Number(row.id)) ? current : [...current, { ...row, id: Number(row.id) }]);
        if (row.sender_id !== viewer.id) void supabase.rpc('mark_conversation_read', { p_conversation_id: id });
      }).subscribe(realtimeStatusLogger('match-chat'));
    })().catch((cause: unknown) => { if (active) setError(friendlyError(cause)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, [matchId, teamId, routeConversationId, title, reloadKey]));

  // Older pages load on demand when the user scrolls to the top. Without this
  // the chat could only ever show its first page of history.
  const loadOlder = useCallback(async () => {
    const oldest = messages[0]?.id;
    if (!conversationId || loadingOlder || !hasOlder || oldest == null) return;
    setLoadingOlder(true);
    try {
      const { data, error: olderError } = await supabase
        .from('messages')
        .select('id, sender_id, body, created_at')
        .eq('conversation_id', conversationId)
        .is('deleted_at', null)
        .lt('id', oldest)
        .order('id', { ascending: false })
        .limit(MESSAGE_PAGE_SIZE);
      if (olderError) throw olderError;
      const older = ((data ?? []) as Message[]).slice().reverse();
      setHasOlder(older.length >= MESSAGE_PAGE_SIZE);
      if (older.length > 0) {
        setMessages((current) => {
          const known = new Set(current.map((message) => message.id));
          return [...older.filter((message) => !known.has(message.id)), ...current];
        });
      }
    } catch (cause) {
      // Keep the messages already on screen; the next scroll retries.
      void writeDiagnosticLog('chat.load_older', cause);
    } finally {
      setLoadingOlder(false);
    }
  }, [conversationId, hasOlder, loadingOlder, messages]);

  const send = async () => {
    const body = draft.trim();
    if (!body || !conversationId || !currentUserId || sending) return;
    const validation = messageSchema.safeParse({ body });
    if (!validation.success) {
      Alert.alert('Check your message', validation.error.issues[0]?.message ?? 'Message is too long.');
      return;
    }
    const sanitizedBody = validation.data.body;
    setSending(true);
    const { error: insertError } = await supabase.from('messages').insert({ conversation_id: conversationId, sender_id: currentUserId, body: sanitizedBody });
    setSending(false);
    if (insertError) { Alert.alert('Could not send message', friendlyError(insertError)); return; }
    setDraft('');
  };

  const removeMessage = useCallback((message: Message) => {
    if (message.sender_id !== currentUserId) return;
    Alert.alert('Delete message?', 'Remove this message from the conversation?', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void (async () => { const { error: deleteError } = await supabase.rpc('delete_message', { p_message_id: message.id }); if (deleteError) Alert.alert('Could not delete message', friendlyError(deleteError)); else setMessages((items) => items.filter((item) => item.id !== message.id)); })(); } },
    ]);
  }, [currentUserId]);

  const renderMessage = useCallback(({ item }: { item: Message }) => (
    <TouchableOpacity
      activeOpacity={1}
      onLongPress={() => removeMessage(item)}
      style={[styles.bubble, item.sender_id === currentUserId ? styles.mine : styles.theirs]}
    >
      <Text style={styles.body}>{item.body}</Text>
      <Text style={styles.time}>{new Date(item.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
    </TouchableOpacity>
  ), [currentUserId, removeMessage, styles]);

  return <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={styles.header}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><View style={styles.headerCopy}><Text style={styles.title}>{chatTitle}</Text><Text style={styles.subtitle}>{conversationId ? 'Realtime conversation' : 'Chat unavailable'}</Text></View></View>
      {loading ? <ListSkeleton rows={6} /> : error ? <View><Text style={styles.error}>{error}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry loading conversation" onPress={() => setReloadKey((value) => value + 1)}><Text style={[styles.error, { color: colors.accent }]}>Try again</Text></TouchableOpacity></View> : <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        initialNumToRender={20}
        maxToRenderPerBatch={20}
        windowSize={7}
        onStartReached={() => { void loadOlder(); }}
        onStartReachedThreshold={0.4}
        // Prepending older messages must not move the bubble the user is reading.
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        onContentSizeChange={() => {
          if (!scrollToEndPending.current) return;
          scrollToEndPending.current = false;
          listRef.current?.scrollToEnd({ animated: false });
        }}
        ListHeaderComponent={loadingOlder ? <ActivityIndicator size="small" color={colors.accent} style={styles.loader} /> : null}
        ListEmptyComponent={<Text style={styles.empty}>No messages yet. Start the conversation.</Text>}
        renderItem={renderMessage}
      />}
      <View style={styles.inputRow}><TextInput style={styles.input} placeholder="Type a message…" placeholderTextColor={colors.textPlaceholder} value={draft} onChangeText={setDraft} onSubmitEditing={() => void send()} accessibilityLabel="Type a message" maxLength={2000} returnKeyType="send" editable={Boolean(conversationId && !error)} /><TouchableOpacity accessibilityRole="button" accessibilityLabel="Send message" style={[styles.send, (!draft.trim() || sending || !conversationId) && styles.disabled]} disabled={!draft.trim() || sending || !conversationId} onPress={() => void send()}><Ionicons name="send" size={18} color={colors.background} /></TouchableOpacity></View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

