import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger, writeDiagnosticLog } from '@/lib/diagnostics';
import {
  clearTyping,
  editMessage,
  getConversationMembers,
  listenForTyping,
  searchMessages,
  setTyping,
  toggleMute,
  type ConversationMember,
} from '@/lib/messaging';
import { SafeAreaView } from 'react-native-safe-area-context';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { notifyUnreadCountsChanged } from '@/hooks/use-unread-counts';
import { messageSchema } from '@/lib/schemas';
import { layout } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { showToast, showConfirm, showActionSheet, EmptyState, IconButton } from '@/components/ui';
import { isValidCoordinates, shareGroundLocation } from '@/lib/ground-location';
import { useLanguage } from '@/lib/i18n';

type Message = {
  id: number;
  sender_id: string;
  body: string;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  _status?: 'sending' | 'failed';
};

/** Messages fetched per page (initial window and each older page). */
const MESSAGE_PAGE_SIZE = 50;

/** Style keys the MessageRow actually consumes (avoids `any` at the prop boundary). */
type MessageRowStyles = {
  bubble: ViewStyle;
  mine: ViewStyle;
  theirs: ViewStyle;
  failedBubble: ViewStyle;
  senderName: TextStyle;
  body: TextStyle;
  failedText: TextStyle;
  metaRow: ViewStyle;
  time: TextStyle;
};

type MessageRowProps = {
  item: Message;
  isMine: boolean;
  senderName?: string;
  read: boolean;
  styles: MessageRowStyles;
  accentColor: string;
  t: {
    failed: string; edited: string; sending: string; notSentTitle: string;
    notSentBody: string; cancel: string; remove: string; retry: string;
  };
  onRetry: (item: Message) => void;
  onRemove: (item: Message) => void;
  onSelect: (item: Message) => void;
};

/**
 * Memoized chat bubble (H6). Props are primitives/stable, so a parent re-render
 * (typing indicator, 8s read-refresh, draft edits) no longer reconciles every
 * visible bubble — only rows whose values actually change re-render.
 */
const MessageRow = memo(function MessageRow({
  item, isMine, senderName, read, styles, accentColor, t, onRetry, onRemove, onSelect,
}: MessageRowProps) {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => {
        if (item._status === 'failed') {
          void showActionSheet({
            title: t.notSentTitle,
            message: t.notSentBody,
            cancelText: t.cancel,
            options: [
              { label: t.remove, destructive: true, onPress: () => void onRemove(item) },
              { label: t.retry, onPress: () => void onRetry(item) },
            ],
          });
        }
      }}
      onLongPress={() => { if (!item._status) onSelect(item); }}
      style={[
        styles.bubble,
        isMine ? styles.mine : styles.theirs,
        item._status === 'failed' && styles.failedBubble,
      ]}
    >
      {senderName ? <Text style={styles.senderName}>{senderName}</Text> : null}
      <Text style={styles.body}>{item.body}</Text>
      {item._status === 'failed' ? (
        <Text style={styles.failedText}>{t.failed}</Text>
      ) : (
        <View style={styles.metaRow}>
          {item.edited_at ? <Text style={styles.time}>{t.edited}</Text> : null}
          <Text style={styles.time}>
            {item._status === 'sending'
              ? t.sending
              : new Date(item.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </Text>
          {isMine && !item._status ? (
            <Ionicons
              name={read ? 'checkmark-done' : 'checkmark'}
              size={12}
              color={read ? accentColor : styles.time.color}
            />
          ) : null}
        </View>
      )}
    </TouchableOpacity>
  );
});

export default function MatchChatScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: colors.backgroundDeep,
      borderBottomWidth: 1,
      borderBottomColor: colors.surfaceAlt,
      width: '100%',
      maxWidth: layout.chatMaxWidth,
      alignSelf: 'center',
    },
    headerCopy: { flex: 1, minWidth: 0 },
    title: { color: colors.text, fontWeight: 'bold', fontSize: 16 },
    subtitle: { color: colors.accent, fontSize: 11, marginTop: 2 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    headerIconBtn: { padding: 4, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.surfaceAlt,
      width: '100%',
      maxWidth: layout.chatMaxWidth,
      alignSelf: 'center',
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 4 },
    searchCount: { color: colors.textMuted, fontSize: 11 },
    loader: { marginTop: 30 },
    error: { color: colors.dangerSoft, textAlign: 'center', padding: 24 },
    list: { flexGrow: 1, padding: 16, justifyContent: 'flex-end', width: '100%', maxWidth: layout.chatMaxWidth, alignSelf: 'center' },
    empty: commonStyles.empty,
    bubble: { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, marginBottom: 10 },
    mine: { backgroundColor: colors.accentEmerald, alignSelf: 'flex-end', borderBottomRightRadius: 2 },
    theirs: { backgroundColor: colors.surface, alignSelf: 'flex-start', borderBottomLeftRadius: 2 },
    failedBubble: { opacity: 0.85, borderWidth: 1, borderColor: colors.danger },
    senderName: { color: colors.accent, fontSize: 11, fontWeight: '600', marginBottom: 3 },
    body: { color: colors.text, fontSize: 14, lineHeight: 19 },
    metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 4 },
    time: { color: colors.textInverse, fontSize: 9 },
    failedText: { color: colors.dangerSoft, fontSize: 10, fontWeight: '600', marginTop: 4 },
    editBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.surfaceAlt,
      width: '100%',
      maxWidth: layout.chatMaxWidth,
      alignSelf: 'center',
    },
    editBannerText: { color: colors.accent, fontSize: 12, fontWeight: '600', flex: 1 },
    inputRow: {
      flexDirection: 'row',
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.backgroundDeep,
      alignItems: 'center',
      gap: 8,
      width: '100%',
      maxWidth: layout.chatMaxWidth,
      alignSelf: 'center',
    },
    input: { flex: 1, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, fontSize: 14 },
    send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    disabled: { opacity: 0.45 },
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    modalBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.scrim },
    modalCard: {
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: 28,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      width: '100%',
      maxWidth: layout.formMaxWidth,
      alignSelf: 'center',
      maxHeight: '75%',
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    modalTitle: commonStyles.headerTitle,
    actionItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
    actionText: { color: colors.text, fontSize: 15, fontWeight: '500' },
    actionDanger: { color: colors.dangerSoft },
    memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.divider },
    memberName: { color: colors.text, fontSize: 14, fontWeight: '600' },
    memberMeta: { color: colors.textMuted, fontSize: 11 },
  }), [colors]);

  const navigation = useAppNavigation();
  const { conversationId: routeConversationId, matchId, teamId, title } = useLocalSearchParams<{
    conversationId?: string;
    matchId?: string;
    teamId?: string;
    title?: string;
  }>();
  const [conversationId, setConversationId] = useState(routeConversationId ?? '');
  const [conversationKind, setConversationKind] = useState<'direct' | 'team' | 'match'>('match');
  const [resolvedMatchId, setResolvedMatchId] = useState(matchId ?? '');
  const [matchGround, setMatchGround] = useState<{ name: string; lat: number | null; lng: number | null } | null>(null);
  const [currentUserId, setCurrentUserId] = useState('');
  const [chatTitle, setChatTitle] = useState(title ?? 'Chat');
  const [messages, setMessages] = useState<Message[]>([]);
  const [members, setMembers] = useState<ConversationMember[]>([]);
  const [muted, setMuted] = useState(false);
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Message[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);
  const scrollToEndPending = useRef(false);
  const lastTypingSentAt = useRef(0);
  const tempIdRef = useRef(-1);

  const memberMap = useMemo(() => {
    const map = new Map<string, ConversationMember>();
    for (const m of members) map.set(m.user_id, m);
    return map;
  }, [members]);

  const otherMembers = useMemo(
    () => members.filter((m) => m.user_id !== currentUserId),
    [members, currentUserId],
  );

  const directPeer = conversationKind === 'direct' ? otherMembers[0] : undefined;

  useFocusEffect(useCallback(() => {
    let active = true;
    // Pause the read-receipt poll while the app is backgrounded; the screen stays
    // "focused" in the navigator during background, so focus alone is not enough.
    let foreground = true;
    void reloadKey;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let stopTyping: (() => void) | undefined;
    let readRefreshTimer: ReturnType<typeof setInterval> | undefined;
    const appStateSub = AppState?.addEventListener?.('change', (state) => {
      foreground = state === 'active';
      if (state === 'active' && active) {
        setReloadKey((k) => k + 1);
      }
    });

    void (async () => {
      setLoading(true);
      setError('');
      setMessages([]);
      setConversationId('');
      setCurrentUserId('');
      setChatTitle(title ?? tx('Chat', 'च्याट'));
      if (!isSupabaseConfigured) throw new Error(tx('Chats are temporarily unavailable. Please try again later.', 'च्याट अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि प्रयास गर्नुहोस्।'));

      const { data: sessionData } = await supabase.auth.getSession();
      const viewer = sessionData.session?.user;
      if (!viewer) throw new Error(tx('Sign in to view this chat.', 'यो च्याट हेर्न लगइन गर्नुहोस्।'));

      let id = routeConversationId ?? '';
      if (!id && matchId) {
        const { data, error: convErr } = await supabase.from('conversations').select('id').eq('match_id', matchId).maybeSingle();
        if (convErr) throw convErr;
        id = data?.id ?? '';
      }
      if (!id && teamId) {
        const { data, error: convErr } = await supabase.from('conversations').select('id').eq('kind', 'team').eq('team_id', teamId).maybeSingle();
        if (convErr) throw convErr;
        id = data?.id ?? '';
      }
      if (!id) throw new Error(tx('This conversation could not be found.', 'यो कुराकानी फेला पार्न सकिएन।'));

      const [memberResult, messagesResult, convResult] = await Promise.all([
        supabase.from('conversation_members').select('conversation_id, muted').eq('conversation_id', id).eq('user_id', viewer.id).maybeSingle(),
        supabase
          .from('messages')
          .select('id, sender_id, body, created_at, edited_at')
          .eq('conversation_id', id)
          .is('deleted_at', null)
          .order('id', { ascending: false })
          .limit(MESSAGE_PAGE_SIZE),
        supabase.from('conversations').select('kind, team_id, match_id').eq('id', id).maybeSingle(),
      ]);

      if (memberResult.error) throw memberResult.error;
      if (!memberResult.data) throw new Error(tx('You do not have access to this conversation.', 'तपाईंलाई यो कुराकानीमा पहुँच छैन।'));
      if (messagesResult.error) throw messagesResult.error;
      if (!active) return;

      const page = ((messagesResult.data ?? []) as Message[]).slice().reverse();
      const kind = (convResult.data?.kind as 'direct' | 'team' | 'match' | undefined) ?? 'match';
      const effectiveMatchId = convResult.data?.match_id ?? matchId ?? '';
      setResolvedMatchId(effectiveMatchId);
      setMatchGround(null);

      setConversationId(id);
      setConversationKind(kind);
      setMuted(Boolean(memberResult.data.muted));
      setCurrentUserId(viewer.id);
      setMessages(page);
      setHasOlder(page.length >= MESSAGE_PAGE_SIZE);
      scrollToEndPending.current = true;

      if (effectiveMatchId) {
        void supabase
          .from('matches')
          .select('ground_name, lat, lng, challenge:challenges(lat, lng)')
          .eq('id', effectiveMatchId)
          .maybeSingle()
          .then(({ data: mRow }) => {
            if (!active || !mRow) return;
            const row = mRow as {
              ground_name: string | null;
              lat: number | string | null;
              lng: number | string | null;
              challenge: { lat: number | string | null; lng: number | string | null }[] | { lat: number | string | null; lng: number | string | null } | null;
            };
            const ch = Array.isArray(row.challenge) ? row.challenge[0] : row.challenge;
            setMatchGround({
              name: row.ground_name ?? '',
              lat: mRow.lat != null ? Number(mRow.lat) : ch?.lat != null ? Number(ch.lat) : null,
              lng: mRow.lng != null ? Number(mRow.lng) : ch?.lng != null ? Number(ch.lng) : null,
            });
          });
      }

      if (!title) {
        if (kind === 'team' && convResult.data?.team_id) {
          const { data: team } = await supabase.from('teams').select('name').eq('id', convResult.data.team_id).maybeSingle();
          if (active) setChatTitle(team?.name ?? tx('Team chat', 'टोली च्याट'));
        } else if (kind === 'direct') {
          if (active) setChatTitle(tx('Direct chat', 'प्रत्यक्ष च्याट'));
        } else if (active) {
          setChatTitle(tx('Match chat', 'खेल च्याट'));
        }
      }

      void getConversationMembers(id)
        .then((list) => {
          if (!active) return;
          setMembers(list);
          if (!title && kind === 'direct') {
            const peer = list.find((m) => m.user_id !== viewer.id);
            if (peer?.display_name) setChatTitle(peer.display_name);
          }
        })
        .catch(() => {
          // Non-fatal: sender names fall back to generic labels
        });

      // Best-effort: a transient read-mark failure must not blank an already-loaded
      // conversation into the full error state (it is caught by the outer handler).
      try {
        await supabase.rpc('mark_conversation_read', { p_conversation_id: id });
      } catch {
        // Non-fatal: ignore read-mark failures.
      }
      notifyUnreadCountsChanged();
      if (!active) return;

      stopTyping = listenForTyping(id, (ids) => {
        if (active) setTypingUserIds(ids);
      }, viewer.id);

      channel = supabase
        .channel(`messages:${id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
          (payload) => {
            if (!active) return;
            if (payload.eventType === 'INSERT') {
              const row = payload.new as Message;
              if (row.deleted_at) return;
              setMessages((current) => {
                const withoutTemp = current.filter(
                  (item) => !(item.id < 0 && item.sender_id === row.sender_id && item.body === row.body && item._status === 'sending'),
                );
                if (withoutTemp.some((item) => item.id === Number(row.id))) return withoutTemp;
                return [...withoutTemp, { ...row, id: Number(row.id) }];
              });
              if (row.sender_id !== viewer.id) {
                void (async () => {
                  try {
                    await supabase.rpc('mark_conversation_read', { p_conversation_id: id });
                  } catch {
                    // Non-fatal: ignore read-mark failures.
                  }
                  notifyUnreadCountsChanged();
                })();
              }
            } else if (payload.eventType === 'UPDATE') {
              const row = payload.new as Message;
              setMessages((current) => {
                if (row.deleted_at) {
                  return current.filter((item) => item.id !== Number(row.id));
                }
                return current.map((item) =>
                  item.id === Number(row.id)
                    ? { ...item, body: row.body, edited_at: row.edited_at ?? item.edited_at }
                    : item,
                );
              });
            } else if (payload.eventType === 'DELETE') {
              const oldId = Number((payload.old as { id?: number } | null)?.id);
              if (oldId) {
                setMessages((current) => current.filter((item) => item.id !== oldId));
              }
            }
          },
        )
        .subscribe(realtimeStatusLogger('match-chat'));

      // Live read receipts: `conversation_members` is RLS-scoped to a user's own row
      // (convm_read: user_id = auth.uid()), so realtime cannot deliver the peer's
      // last_read_at change even if the table were added to the publication. Refresh
      // members on a light interval while focused so "seen" ticks stay reasonably current
      // (near-real-time, like WhatsApp) and stop automatically on blur/unmount.
      readRefreshTimer = setInterval(() => {
        if (!active || !foreground) return;
        void getConversationMembers(id)
          .then((list) => { if (active) setMembers(list); })
          .catch(() => undefined);
      }, 8000);
    })()
      .catch((cause: unknown) => {
        if (active) setError(friendlyError(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      appStateSub?.remove?.();
      stopTyping?.();
      if (readRefreshTimer) clearInterval(readRefreshTimer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [matchId, teamId, routeConversationId, title, reloadKey]));

  const loadOlder = useCallback(async () => {
    const oldest = messages.find((m) => m.id > 0)?.id;
    if (!conversationId || loadingOlder || !hasOlder || oldest == null) return;
    setLoadingOlder(true);
    try {
      const { data, error: olderError } = await supabase
        .from('messages')
        .select('id, sender_id, body, created_at, edited_at')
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
      void writeDiagnosticLog('chat.load_older', cause);
    } finally {
      setLoadingOlder(false);
    }
  }, [conversationId, hasOlder, loadingOlder, messages]);

  const handleDraftChange = (text: string) => {
    setDraft(text);
    if (!conversationId || !text.trim()) return;
    const now = Date.now();
    if (now - lastTypingSentAt.current > 2000) {
      lastTypingSentAt.current = now;
      void setTyping(conversationId);
    }
  };

  const send = async () => {
    const body = draft.trim();
    if (!body || !conversationId || !currentUserId || sending) return;
    const validation = messageSchema.safeParse({ body });
    if (!validation.success) {
      showToast.error(validation.error.issues[0]?.message ?? tx('Message is too long.', 'सन्देश धेरै लामो छ।'), tx('Check your message', 'तपाईंको सन्देश जाँच्नुहोस्'));
      return;
    }
    const sanitizedBody = validation.data.body;

    if (editingMessage) {
      setSending(true);
      try {
        const updated = await editMessage(editingMessage.id, sanitizedBody);
        setMessages((current) =>
          current.map((m) => (m.id === editingMessage.id ? { ...m, body: updated.body, edited_at: updated.edited_at } : m)),
        );
        setEditingMessage(null);
        setDraft('');
      } catch (err) {
        showToast.error(friendlyError(err), tx('Could not edit message', 'सन्देश सम्पादन गर्न सकिएन'));
      } finally {
        setSending(false);
      }
      return;
    }

    const tempId = tempIdRef.current--;
    const optimistic: Message = {
      id: tempId,
      sender_id: currentUserId,
      body: sanitizedBody,
      created_at: new Date().toISOString(),
      _status: 'sending',
    };
    setDraft('');
    setSending(true);
    setMessages((current) => [...current, optimistic]);
    listRef.current?.scrollToEnd({ animated: true });
    void clearTyping(conversationId);

    const { data: inserted, error: insertError } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, sender_id: currentUserId, body: sanitizedBody })
      .select('id, sender_id, body, created_at, edited_at')
      .single();

    setSending(false);
    if (insertError || !inserted) {
      setMessages((current) => current.map((m) => (m.id === tempId ? { ...m, _status: 'failed' } : m)));
      return;
    }

    setMessages((current) => {
      const realId = Number(inserted.id);
      if (current.some((m) => m.id === realId)) {
        return current.filter((m) => m.id !== tempId);
      }
      return current.map((m) => (m.id === tempId ? { ...(inserted as Message), id: realId } : m));
    });
  };

  const retryFailedMessage = useCallback(async (failed: Message) => {
    if (!conversationId || !currentUserId) return;
    setMessages((current) => current.map((m) => (m.id === failed.id ? { ...m, _status: 'sending' } : m)));
    const { data: inserted, error: insertError } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, sender_id: currentUserId, body: failed.body })
      .select('id, sender_id, body, created_at, edited_at')
      .single();
    if (insertError || !inserted) {
      setMessages((current) => current.map((m) => (m.id === failed.id ? { ...m, _status: 'failed' } : m)));
      showToast.error(friendlyError(insertError ?? new Error(tx('Please check your connection.', 'कृपया आफ्नो इन्टरनेट जडान जाँच्नुहोस्।'))), tx('Still unable to send', 'पठाउन अझै सकिएन'));
      return;
    }
    setMessages((current) => {
      const realId = Number(inserted.id);
      if (current.some((m) => m.id === realId)) {
        return current.filter((m) => m.id !== failed.id);
      }
      return current.map((m) => (m.id === failed.id ? { ...(inserted as Message), id: realId } : m));
    });
  }, [conversationId, currentUserId]);

  const removeMessage = useCallback(async (message: Message) => {
    if (message.id < 0) {
      setMessages((items) => items.filter((item) => item.id !== message.id));
      return;
    }
    if (message.sender_id !== currentUserId) return;
    const ok = await showConfirm({
      title: tx('Delete message?', 'सन्देश मेटाउने?'),
      message: tx('Remove this message from the conversation?', 'यो सन्देश कुराकानीबाट हटाउने?'),
      confirmText: tx('Delete', 'मेटाउनुहोस्'),
      cancelText: tx('Keep', 'राख्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    const { error: deleteError } = await supabase.rpc('delete_message', { p_message_id: message.id });
    if (deleteError) showToast.error(friendlyError(deleteError), tx('Could not delete message', 'सन्देश मेटाउन सकिएन'));
    else setMessages((items) => items.filter((item) => item.id !== message.id));
  }, [currentUserId]);

  const handleToggleMute = async () => {
    if (!conversationId) return;
    const next = !muted;
    setMuted(next);
    try {
      await toggleMute(conversationId, next);
    } catch (err) {
      setMuted(!next);
      showToast.error(friendlyError(err), tx('Could not update mute', 'म्युट अद्यावधिक गर्न सकिएन'));
    }
  };

  const runSearch = async (text: string) => {
    setSearchQuery(text);
    const trimmed = text.trim();
    if (!trimmed || !conversationId) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const results = await searchMessages(conversationId, trimmed);
      setSearchResults(results.slice().reverse());
    } catch {
      setSearchResults(messages.filter((m) => m.body.toLowerCase().includes(trimmed.toLowerCase())));
    } finally {
      setSearching(false);
    }
  };

  const handleBlockUser = async (targetUserId: string, displayName: string) => {
    const ok = await showConfirm({
      title: tx(`Block ${displayName}?`, `${displayName} लाई ब्लक गर्नुहोस्?`),
      message: tx('Blocked users cannot message you or see your profile.', 'ब्लक गरिएका प्रयोगकर्ताले तपाईंलाई सन्देश पठाउन वा तपाईंको प्रोफाइल हेर्न सक्दैनन्।'),
      confirmText: tx('Block', 'ब्लक गर्नुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    const { error: blockErr } = await supabase.rpc('block_user', { p_user_id: targetUserId });
    if (blockErr) {
      showToast.error(friendlyError(blockErr), tx('Could not block user', 'प्रयोगकर्ता ब्लक गर्न सकिएन'));
      return;
    }
    setShowInfoModal(false);
    setSelectedMessage(null);
    showToast.success(tx(`${displayName} has been blocked.`, `${displayName} लाई ब्लक गरिएको छ।`), tx('User blocked', 'प्रयोगकर्ता ब्लक भयो'));
    navigation.goBack();
  };

  const isReadByOther = useCallback((msg: Message) => {
    if (msg.sender_id !== currentUserId || msg._status) return false;
    return otherMembers.some((m) => m.last_read_at && m.last_read_at >= msg.created_at);
  }, [currentUserId, otherMembers]);

  const subtitleText = useMemo(() => {
    if (!conversationId) return tx('Chat unavailable', 'च्याट अनुपलब्ध');
    if (typingUserIds.length > 0) {
      const names = typingUserIds.map((id) => memberMap.get(id)?.display_name ?? tx('Someone', 'कसैले')).slice(0, 2);
      return `${names.join(', ')} ${tx('typing…', 'लेख्दै…')}`;
    }
    if (muted) return tx('Notifications muted', 'सूचनाहरू म्युट गरिएको');
    if (conversationKind !== 'direct' && members.length > 0) return `${members.length} ${tx('participants', 'सहभागीहरू')}`;
    return tx('Realtime conversation', 'प्रत्यक्ष कुराकानी');
  }, [conversationId, typingUserIds, memberMap, muted, conversationKind, members.length]);

  const displayedMessages = searchResults ?? messages;

  const messageRowLabels = useMemo(() => ({
    failed: language === 'ne' ? 'पठाउन असफल · फेरि प्रयास गर्न ट्याप गर्नुहोस्' : 'Failed to send · Tap to retry',
    edited: language === 'ne' ? '(सम्पादित)' : '(edited)',
    sending: language === 'ne' ? 'पठाउँदै…' : 'Sending…',
    notSentTitle: language === 'ne' ? 'सन्देश पठाइएन' : 'Message not sent',
    notSentBody: language === 'ne' ? 'यो सन्देश फेरि पठाउने वा हटाउने?' : 'Retry sending this message or remove it?',
    cancel: language === 'ne' ? 'रद्द गर्नुहोस्' : 'Cancel',
    remove: language === 'ne' ? 'हटाउनुहोस्' : 'Remove',
    retry: language === 'ne' ? 'पुनः प्रयास' : 'Retry',
  }), [language]);

  const renderMessage = useCallback(({ item }: { item: Message }) => {
    const isMine = item.sender_id === currentUserId;
    const senderInfo = !isMine && conversationKind !== 'direct' ? memberMap.get(item.sender_id) : undefined;
    const read = isReadByOther(item);
    return (
      <MessageRow
        item={item}
        isMine={isMine}
        senderName={senderInfo?.display_name}
        read={read}
        styles={styles}
        accentColor={colors.onPrimary}
        t={messageRowLabels}
        onRetry={retryFailedMessage}
        onRemove={removeMessage}
        onSelect={setSelectedMessage}
      />
    );
  }, [conversationKind, colors.onPrimary, currentUserId, isReadByOther, memberMap, removeMessage, retryFailedMessage, styles, messageRowLabels]);

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} style={styles.headerIconBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <View style={styles.headerCopy}>
            <Text style={styles.title} numberOfLines={1}>{chatTitle}</Text>
            <Text style={styles.subtitle} numberOfLines={2}>{subtitleText}</Text>
          </View>
          {conversationId ? (
            <View style={styles.headerActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Search messages', 'सन्देश खोज्नुहोस्')}
                style={styles.headerIconBtn}
                onPress={() => {
                  const next = !searchOpen;
                  setSearchOpen(next);
                  if (!next) {
                    setSearchQuery('');
                    setSearchResults(null);
                  }
                }}
              >
                <Ionicons name={searchOpen ? 'close' : 'search-outline'} size={20} color={colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={muted ? tx('Unmute conversation', 'कुराकानी अनम्युट') : tx('Mute conversation', 'कुराकानी म्युट')}
                style={styles.headerIconBtn}
                onPress={() => void handleToggleMute()}
              >
                <Ionicons name={muted ? 'volume-mute-outline' : 'volume-high-outline'} size={20} color={muted ? colors.textMuted : colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={tx('Conversation info and safety', 'कुराकानी विवरण र सुरक्षा')}
                style={styles.headerIconBtn}
                onPress={() => setShowInfoModal(true)}
              >
                <Ionicons name="information-circle-outline" size={21} color={colors.accent} />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {searchOpen ? (
          <View style={styles.searchBar}>
            <Ionicons name="search" size={16} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder={tx('Search in conversation…', 'कुराकानीमा खोज्नुहोस्…')}
              placeholderTextColor={colors.textPlaceholder}
              value={searchQuery}
              onChangeText={(t) => void runSearch(t)}
              autoFocus
            />
            {searching ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : searchResults ? (
              <Text style={styles.searchCount}>{searchResults.length} {tx('found', 'फेला')}</Text>
            ) : null}
          </View>
        ) : null}

        {loading ? (
          <ListSkeleton rows={6} />
        ) : error ? (
          <View>
            <Text style={styles.error}>{error}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx('Retry loading conversation', 'कुराकानी लोड पुनः प्रयास')}
              onPress={() => setReloadKey((value) => value + 1)}
            >
              <Text style={[styles.error, { color: colors.accent }]}>{tx('Try again', 'फेरि प्रयास गर्नुहोस्')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={displayedMessages}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.list}
            initialNumToRender={20}
            maxToRenderPerBatch={20}
            windowSize={7}
            onStartReached={() => {
              if (!searchResults) void loadOlder();
            }}
            onStartReachedThreshold={0.4}
            maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
            onContentSizeChange={() => {
              if (!scrollToEndPending.current) return;
              scrollToEndPending.current = false;
              listRef.current?.scrollToEnd({ animated: false });
            }}
            ListHeaderComponent={loadingOlder ? <ActivityIndicator size="small" color={colors.accent} style={styles.loader} /> : null}
            ListEmptyComponent={
              <Text style={styles.empty}>
                {searchResults ? tx('No matching messages.', 'मिल्दो सन्देश भेटिएन।') : tx('No messages yet. Start the conversation.', 'अहिलेसम्म कुनै सन्देश छैन। कुराकानी सुरु गर्नुहोस्।')}
              </Text>
            }
            renderItem={renderMessage}
          />
        )}

        {editingMessage ? (
          <View style={styles.editBanner}>
            <Text style={styles.editBannerText} numberOfLines={2}>
              {tx('Editing:', 'सम्पादन गर्दै:')} {editingMessage.body}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx('Cancel editing', 'सम्पादन रद्द')}
              onPress={() => {
                setEditingMessage(null);
                setDraft('');
              }}
            >
              <Ionicons name="close-circle" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder={editingMessage ? tx('Edit your message…', 'आफ्नो सन्देश सम्पादन गर्नुहोस्…') : tx('Type a message…', 'सन्देश लेख्नुहोस्…')}
            placeholderTextColor={colors.textPlaceholder}
            value={draft}
            onChangeText={handleDraftChange}
            onSubmitEditing={() => void send()}
            accessibilityLabel={tx('Type a message', 'सन्देश लेख्नुहोस्')}
            maxLength={2000}
            returnKeyType="send"
            editable={Boolean(conversationId && !error)}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={editingMessage ? tx('Save edited message', 'सम्पादित सन्देश सुरक्षित') : tx('Send message', 'सन्देश पठाउनुहोस्')}
            style={[styles.send, (!draft.trim() || sending || !conversationId) && styles.disabled]}
            disabled={!draft.trim() || sending || !conversationId}
            onPress={() => void send()}
          >
            <Ionicons name={editingMessage ? 'checkmark' : 'send'} size={18} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Message action sheet */}
      <Modal visible={selectedMessage !== null} transparent animationType="slide" onRequestClose={() => setSelectedMessage(null)}>
        <View style={styles.modalRoot}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setSelectedMessage(null)} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{tx('Message options', 'सन्देश विकल्पहरू')}</Text>
              <IconButton icon="close" size="md" accessibilityLabel={tx('Close', 'बन्द गर्नुहोस्')} onPress={() => setSelectedMessage(null)} />
            </View>
            {selectedMessage ? (
              <>
                <TouchableOpacity
                  style={styles.actionItem} accessibilityRole="button"
                  onPress={() => {
                    void Clipboard.setStringAsync(selectedMessage.body);
                    setSelectedMessage(null);
                  }}
                >
                  <Ionicons name="copy-outline" size={20} color={colors.accent} />
                  <Text style={styles.actionText}>{tx('Copy message', 'सन्देश प्रतिलिपि')}</Text>
                </TouchableOpacity>
                {selectedMessage.sender_id === currentUserId ? (
                  <>
                    <TouchableOpacity
                      style={styles.actionItem} accessibilityRole="button"
                      onPress={() => {
                        setEditingMessage(selectedMessage);
                        setDraft(selectedMessage.body);
                        setSelectedMessage(null);
                      }}
                    >
                      <Ionicons name="create-outline" size={20} color={colors.accent} />
                      <Text style={styles.actionText}>{tx('Edit message', 'सन्देश सम्पादन')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionItem} accessibilityRole="button"
                      onPress={() => {
                        const target = selectedMessage;
                        setSelectedMessage(null);
                        void removeMessage(target);
                      }}
                    >
                      <Ionicons name="trash-outline" size={20} color={colors.dangerSoft} />
                      <Text style={[styles.actionText, styles.actionDanger]}>{tx('Delete message', 'सन्देश मेटाउनुहोस्')}</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <TouchableOpacity
                      style={styles.actionItem} accessibilityRole="button"
                      onPress={() => {
                        const target = selectedMessage;
                        setSelectedMessage(null);
                        navigation.navigate('ReportContent', {
                          type: 'message',
                          targetId: String(target.id),
                          targetName: memberMap.get(target.sender_id)?.display_name ?? tx('Message', 'सन्देश'),
                        });
                      }}
                    >
                      <Ionicons name="flag-outline" size={20} color={colors.dangerSoft} />
                      <Text style={[styles.actionText, styles.actionDanger]}>{tx('Report message', 'सन्देश रिपोर्ट')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionItem} accessibilityRole="button"
                      onPress={() => {
                        const senderId = selectedMessage.sender_id;
                        const name = memberMap.get(senderId)?.display_name ?? tx('this user', 'यो प्रयोगकर्ता');
                        void handleBlockUser(senderId, name);
                      }}
                    >
                      <Ionicons name="ban-outline" size={20} color={colors.dangerSoft} />
                      <Text style={[styles.actionText, styles.actionDanger]}>{tx('Block sender', 'प्रेषक ब्लक')}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Conversation info & safety modal */}
      <Modal visible={showInfoModal} transparent animationType="slide" onRequestClose={() => setShowInfoModal(false)}>
        <View style={styles.modalRoot}>
          <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setShowInfoModal(false)} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{tx('Conversation info', 'कुराकानी विवरण')}</Text>
              <IconButton icon="close" size="md" accessibilityLabel={tx('Close', 'बन्द गर्नुहोस्')} onPress={() => setShowInfoModal(false)} />
            </View>
            <ScrollView>
              {resolvedMatchId ? (
                <TouchableOpacity
                  style={styles.actionItem} accessibilityRole="button"
                  onPress={() => {
                    setShowInfoModal(false);
                    navigation.navigate('MatchDetails', { id: resolvedMatchId });
                  }}
                >
                  <Ionicons name="football-outline" size={20} color={colors.accent} />
                  <Text style={styles.actionText}>{tx('View match details & ground map', 'खेल विवरण र मैदान नक्सा हेर्नुहोस्')}</Text>
                </TouchableOpacity>
              ) : null}
              {matchGround && isValidCoordinates(matchGround.lat, matchGround.lng) ? (
                <TouchableOpacity
                  style={styles.actionItem} accessibilityRole="button"
                  onPress={() => {
                    void shareGroundLocation({
                      id: resolvedMatchId || conversationId,
                      name: matchGround.name,
                      lat: matchGround.lat as number,
                      lng: matchGround.lng as number,
                    });
                  }}
                >
                  <Ionicons name="location-outline" size={20} color={colors.accent} />
                  <Text style={styles.actionText}>{tx('Share ground GPS location', 'मैदानको GPS स्थान बाँड्नुहोस्')}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.actionItem} accessibilityRole="button" onPress={() => void handleToggleMute()}>
                <Ionicons name={muted ? 'volume-high-outline' : 'volume-mute-outline'} size={20} color={colors.accent} />
                <Text style={styles.actionText}>{muted ? tx('Unmute notifications', 'सूचना अनम्युट') : tx('Mute notifications', 'सूचना म्युट')}</Text>
              </TouchableOpacity>
              {directPeer ? (
                <>
                  <TouchableOpacity
                    style={styles.actionItem} accessibilityRole="button"
                    onPress={() => {
                      setShowInfoModal(false);
                      navigation.navigate('ReportContent', {
                        type: 'user',
                        targetId: directPeer.user_id,
                        targetName: directPeer.display_name,
                      });
                    }}
                  >
                    <Ionicons name="flag-outline" size={20} color={colors.dangerSoft} />
                    <Text style={[styles.actionText, styles.actionDanger]}>{tx('Report', 'रिपोर्ट')} {directPeer.display_name}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionItem} accessibilityRole="button"
                    onPress={() => void handleBlockUser(directPeer.user_id, directPeer.display_name)}
                  >
                    <Ionicons name="ban-outline" size={20} color={colors.dangerSoft} />
                    <Text style={[styles.actionText, styles.actionDanger]}>{tx('Block', 'ब्लक')} {directPeer.display_name}</Text>
                  </TouchableOpacity>
                </>
              ) : null}
              <Text style={[styles.modalTitle, { fontSize: 14, marginTop: 12, marginBottom: 6 }]}>
                {tx('Participants', 'सहभागीहरू')} ({members.length})
              </Text>
              {members.length === 0 ? (
                <EmptyState title={tx('No participants yet', 'अहिलेसम्म सहभागी छैनन्')} subtitle={tx('Participants in this conversation will appear here.', 'यो कुराकानीका सहभागीहरू यहाँ देखिनेछन्।')} />
              ) : (
                members.map((m) => (
                  <TouchableOpacity
                    key={m.user_id}
                    style={styles.memberRow}
                    accessibilityRole="button"
                    disabled={m.user_id === currentUserId}
                    onPress={() => {
                      setShowInfoModal(false);
                      navigation.navigate('SinglePlayerProfile', { id: m.user_id });
                    }}
                  >
                    <Text style={styles.memberName}>
                      {m.display_name}{m.user_id === currentUserId ? ` (${tx('You', 'तपाईं')})` : ''}
                    </Text>
                    <Text style={styles.memberMeta}>
                      {m.last_read_at ? `${tx('Seen', 'देखिएको')} ${new Date(m.last_read_at).toLocaleDateString()}` : m.user_id !== currentUserId ? tx('View profile →', 'प्रोफाइल हेर्नुहोस् →') : ''}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
