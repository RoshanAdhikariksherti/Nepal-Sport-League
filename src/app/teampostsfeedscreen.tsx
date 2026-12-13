import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { CachedImage } from '@/components/ui';
import { PostCommentsModal } from '@/components/community/PostCommentsModal';

type TeamPost = { id: string; kind: string; body: string; image_path: string | null; image_url?: string | null; like_count: number; created_at: string; author_name: string; liked: boolean };
type TeamFeed = { name: string; my_role: string | null; posts: TeamPost[] };

export default function TeamPostsFeedScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, newPost: { color: colors.accent, fontSize: 13, fontWeight: 'bold' }, loader: commonStyles.loader, content: { padding: 16, flexGrow: 1 }, postCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 12 }, postHeader: { flexDirection: 'row', alignItems: 'center' }, avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' }, avatarText: commonStyles.avatarText, authorCopy: { flex: 1, marginLeft: 10 }, authorName: { color: colors.text, fontWeight: 'bold', fontSize: 14 }, timeText: { color: colors.textMuted, fontSize: 10, marginTop: 2, textTransform: 'capitalize' }, postBody: { color: colors.textSecondary, fontSize: 13, marginVertical: 10, lineHeight: 18 }, postImage: { width: '100%', aspectRatio: 16 / 9, borderRadius: 8, marginBottom: 10 }, actionItem: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.surfaceAlt, minWidth: '100%' }, actionText: { color: colors.textSecondary, fontSize: 12 }, deleteBtn: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center' }, empty: commonStyles.empty }), [colors]);

  const navigation = useAppNavigation();
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const [team, setTeam] = useState<TeamFeed | null>(null);
  const [posts, setPosts] = useState<TeamPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);

  const load = useCallback(async (active: () => boolean) => {
    if (!teamId || !isSupabaseConfigured) { setTeam(null); setPosts([]); setLoading(false); return; }
    const { data, error } = await supabase.rpc('get_team_profile', { p_team_id: teamId });
    if (error) throw error;
    const result = data as TeamFeed;
    const withImages = await Promise.all((result.posts ?? []).map(async (post) => ({ ...post, image_url: post.image_path ? await getImageUrl('post-images', post.image_path).catch(() => null) : null })));
    if (active()) { setTeam(result); setPosts(withImages); setLoading(false); }
  }, [teamId]);
  useFocusEffect(useCallback(() => { let active = true; setLoading(true); void load(() => active).catch((error: unknown) => { if (active) { setTeam(null); setPosts([]); setLoading(false); Alert.alert('Could not load team posts', friendlyError(error)); } }); return () => { active = false; }; }, [load]));

  const toggleLike = async (post: TeamPost) => {
    const { error } = await supabase.rpc('toggle_post_like', { p_post_id: post.id });
    if (error) { Alert.alert('Could not update like', friendlyError(error)); return; }
    setPosts((current) => current.map((item) => item.id === post.id ? { ...item, liked: !item.liked, like_count: Math.max(0, item.like_count + (item.liked ? -1 : 1)) } : item));
  };

  // create_team_post and delete_team_post are both gated on private.is_team_admin,
  // so every post in this feed was written by an admin-role member.
  const canPublish = hasTeamAdminRole(team?.my_role);

  const deletePost = (post: TeamPost) => {
    Alert.alert('Delete post?', 'This removes the post from your team page for everyone.', [
      { text: 'Keep post', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const { error } = await supabase.rpc('delete_team_post', { p_post_id: post.id });
            if (error) { Alert.alert('Could not delete post', friendlyError(error)); return; }
            setPosts((current) => current.filter((item) => item.id !== post.id));
          })();
        },
      },
    ]);
  };

  return <SafeAreaView style={styles.container}><View style={[styles.header, screenColumn]}><TouchableOpacity onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Team posts</Text>{canPublish ? <TouchableOpacity onPress={() => navigation.navigate('CreatePostModal', { teamId: teamId ?? '' })}><Text style={styles.newPost}>+ New post</Text></TouchableOpacity> : <View style={{ width: 24 }} />}</View>
    {loading ? (
      <ListSkeleton rows={3} />
    ) : !team ? (
      <View style={[styles.content, screenColumn]}><Text style={styles.empty}>Open posts from a team profile.</Text></View>
    ) : (
      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, screenColumn]}
        {...listPerfProps}
        ListEmptyComponent={<Text style={styles.empty}>No posts from {team.name} yet.</Text>}
        renderItem={({ item: post }) => (
          <View style={styles.postCard}>
            <View style={styles.postHeader}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{post.author_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</Text>
              </View>
              <View style={styles.authorCopy}>
                <Text style={styles.authorName}>{post.author_name}</Text>
                <Text style={styles.timeText}>{post.kind} · {new Date(post.created_at).toLocaleString()}</Text>
              </View>
              {canPublish ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete post" hitSlop={8} style={styles.deleteBtn} onPress={() => deletePost(post)}>
                  <Ionicons name="trash-outline" size={17} color={colors.danger} />
                </TouchableOpacity>
              ) : null}
            </View>
            <Text style={styles.postBody}>{post.body}</Text>
            {post.image_url ? <CachedImage source={post.image_url} style={styles.postImage} /> : null}
            <View style={[styles.actionItem, { justifyContent: 'flex-start', gap: 18 }]}>
              <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} accessibilityRole="button" accessibilityState={{ selected: post.liked }} onPress={() => void toggleLike(post)}>
                <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={17} color={colors.accent} />
                <Text style={styles.actionText}>{post.like_count}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} accessibilityRole="button" onPress={() => setCommentsPostId(post.id)}>
                <Ionicons name="chatbubble-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.actionText}>Comments</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      />
    )}
    <PostCommentsModal postId={commentsPostId} postTitle={team?.name} onClose={() => setCommentsPostId(null)} />
  </SafeAreaView>;
}


