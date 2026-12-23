import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { showConfirm, showToast } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sanitizeText } from '@/lib/sanitization';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';

export type PostCommentItem = {
  id: string;
  post_id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
  is_mine: boolean;
};

type Props = {
  postId: string | null;
  postTitle?: string;
  onClose: () => void;
  onCommentCountChange?: (postId: string, delta: number) => void;
};

export function PostCommentsModal({ postId, postTitle, onClose, onCommentCountChange }: Props) {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = useCallback((en: string, ne: string) => (language === 'ne' ? ne : en), [language]);

  const [comments, setComments] = useState<PostCommentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const reloadComments = useCallback(async () => {
    if (!postId) return;
    try {
      const { data, error } = await supabase.rpc('list_post_comments', {
        p_post_id: postId,
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      setComments((data ?? []) as PostCommentItem[]);
    } catch (err) {
      showToast.error(friendlyError(err), tx('Could not load comments', 'टिप्पणीहरू लोड गर्न सकिएन'));
    }
  }, [postId, tx]);

  useEffect(() => {
    let active = true;
    void (async () => {
      await Promise.resolve();
      if (!active) return;
      setText('');
      setComments([]);
      if (!postId) {
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        const { data, error } = await supabase.rpc('list_post_comments', {
          p_post_id: postId,
          p_limit: 50,
          p_offset: 0,
        });
        if (!active) return;
        if (error) throw error;
        setComments((data ?? []) as PostCommentItem[]);
      } catch (err) {
        if (active) showToast.error(friendlyError(err), tx('Could not load comments', 'टिप्पणीहरू लोड गर्न सकिएन'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [postId, tx]);

  const handleAdd = async () => {
    if (!postId || sending) return;
    const clean = sanitizeText(text, { maxLength: 500, stripMarkup: true }).trim();
    if (!clean) return;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.user) {
      showToast.warn(tx('Sign in to comment on community posts.', 'समुदाय पोस्टमा टिप्पणी गर्न साइन इन गर्नुहोस्।'), tx('Sign in required', 'साइन इन आवश्यक छ'));
      return;
    }
    setSending(true);
    const { error } = await supabase.rpc('add_post_comment', {
      p_post_id: postId,
      p_body: clean,
    });
    setSending(false);
    if (error) {
      showToast.error(friendlyError(error), tx('Could not post comment', 'टिप्पणी पठाउन सकिएन'));
      return;
    }
    setText('');
    onCommentCountChange?.(postId, 1);
    void reloadComments();
  };

  const handleDelete = async (commentId: string) => {
    if (!postId) return;
    const ok = await showConfirm({
      title: tx('Delete comment?', 'टिप्पणी मेटाउने?'),
      message: tx('This comment will be removed.', 'यो टिप्पणी हटाइनेछ।'),
      confirmText: tx('Delete', 'मेटाउनुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    const { error } = await supabase.rpc('delete_post_comment', { p_comment_id: commentId });
    if (error) {
      showToast.error(friendlyError(error), tx('Could not delete comment', 'टिप्पणी मेटाउन सकिएन'));
      return;
    }
    setComments((prev) => prev.filter((c) => c.id !== commentId));
    onCommentCountChange?.(postId, -1);
  };

  return (
    <Modal visible={Boolean(postId)} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.sheet, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={[styles.header, { borderBottomColor: colors.divider }]}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {postTitle ? `${tx('Comments', 'टिप्पणीहरू')} · ${postTitle}` : tx('Comments', 'टिप्पणीहरू')}
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Close comments', 'टिप्पणी बन्द गर्नुहोस्')} onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {tx('No comments yet. Be the first to reply!', 'अहिलेसम्म कुनै टिप्पणी छैन। पहिले जवाफ दिनुहोस्!')}
                </Text>
              }
              renderItem={({ item }) => (
                <View style={[styles.commentCard, { backgroundColor: colors.surface }]}>
                  <View style={styles.commentHead}>
                    <Text style={[styles.author, { color: colors.accent }]}>{item.author_name}</Text>
                    <Text style={[styles.time, { color: colors.textMuted }]}>
                      {new Date(item.created_at).toLocaleDateString()}
                    </Text>
                    {item.is_mine ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={tx('Delete comment', 'टिप्पणी मेटाउनुहोस्')}
                        onPress={() => void handleDelete(item.id)}
                        hitSlop={8}
                      >
                        <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <Text style={[styles.body, { color: colors.textSecondary }]}>{item.body}</Text>
                </View>
              )}
            />
          )}

          <View style={[styles.inputRow, { borderTopColor: colors.divider, backgroundColor: colors.surface }]}>
            <TextInput
              style={[styles.input, { color: colors.text, backgroundColor: colors.background }]}
              placeholder={tx('Write a comment…', 'टिप्पणी लेख्नुहोस्…')}
              placeholderTextColor={colors.textPlaceholder}
              value={text}
              onChangeText={setText}
              maxLength={500}
              returnKeyType="send"
              onSubmitEditing={() => void handleAdd()}
            />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx('Send comment', 'टिप्पणी पठाउनुहोस्')}
              style={[styles.sendBtn, { backgroundColor: colors.accent }, (!text.trim() || sending) && { opacity: 0.5 }]}
              disabled={!text.trim() || sending}
              onPress={() => void handleAdd()}
            >
              {sending ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Ionicons name="send" size={16} color={colors.onPrimary} />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { height: '72%', borderTopLeftRadius: 18, borderTopRightRadius: 18, borderTopWidth: 1, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1 },
  title: { fontSize: 16, fontWeight: '700', flex: 1, marginRight: 12 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: 14, gap: 10, flexGrow: 1 },
  emptyText: { textAlign: 'center', marginTop: 40, fontSize: 13 },
  commentCard: { borderRadius: 10, padding: 12 },
  commentHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  author: { fontSize: 12, fontWeight: '700', flex: 1 },
  time: { fontSize: 10 },
  body: { fontSize: 13, lineHeight: 18 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1 },
  input: { flex: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, fontSize: 13 },
  sendBtn: { width: 38, height: 38, borderRadius: 19, justifyContent: 'center', alignItems: 'center' },
});
