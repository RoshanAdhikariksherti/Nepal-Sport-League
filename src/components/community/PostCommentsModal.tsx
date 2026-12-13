import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sanitizeText } from '@/lib/sanitization';
import { useThemeColors } from '@/theme/theme-context';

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
};

export function PostCommentsModal({ postId, postTitle, onClose }: Props) {
  const colors = useThemeColors();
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
      Alert.alert('Could not load comments', friendlyError(err));
    }
  }, [postId]);

  useEffect(() => {
    let active = true;
    if (!postId) return () => { active = false; };
    void (async () => {
      try {
        if (active) setLoading(true);
        const { data, error } = await supabase.rpc('list_post_comments', {
          p_post_id: postId,
          p_limit: 50,
          p_offset: 0,
        });
        if (!active) return;
        if (error) throw error;
        setComments((data ?? []) as PostCommentItem[]);
      } catch (err) {
        if (active) Alert.alert('Could not load comments', friendlyError(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [postId]);

  const handleAdd = async () => {
    if (!postId || sending) return;
    const clean = sanitizeText(text, { maxLength: 500, stripMarkup: true }).trim();
    if (!clean) return;
    setSending(true);
    const { error } = await supabase.rpc('add_post_comment', {
      p_post_id: postId,
      p_body: clean,
    });
    setSending(false);
    if (error) {
      Alert.alert('Could not post comment', friendlyError(error));
      return;
    }
    setText('');
    void reloadComments();
  };

  const handleDelete = (commentId: string) => {
    Alert.alert('Delete comment?', 'This comment will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const { error } = await supabase.rpc('delete_post_comment', { p_comment_id: commentId });
            if (error) {
              Alert.alert('Could not delete comment', friendlyError(error));
              return;
            }
            setComments((prev) => prev.filter((c) => c.id !== commentId));
          })();
        },
      },
    ]);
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
              {postTitle ? `Comments · ${postTitle}` : 'Comments'}
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close comments" onPress={onClose} hitSlop={8}>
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
                  No comments yet. Be the first to reply!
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
                      <TouchableOpacity onPress={() => handleDelete(item.id)} hitSlop={8}>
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
              placeholder="Write a comment…"
              placeholderTextColor={colors.textPlaceholder}
              value={text}
              onChangeText={setText}
              maxLength={500}
            />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Send comment"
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
