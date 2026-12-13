import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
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
import { Button, CachedImage, EmptyState, Pill } from '@/components/ui';
import { PostCommentsModal } from '@/components/community/PostCommentsModal';

type TeamPost = {
  id: string;
  kind: string;
  body: string;
  image_path: string | null;
  image_url?: string | null;
  like_count: number;
  created_at: string;
  author_name: string;
  liked: boolean;
};

type TeamFeed = { name: string; my_role: string | null; posts: TeamPost[] };
type TeamChoice = { id: string; name: string };

const POST_KINDS = ['all', 'update', 'match', 'recruitment'] as const;
type PostKindFilter = (typeof POST_KINDS)[number];

export default function TeamPostsFeedScreen() {
  const colors = useThemeColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: commonStyles.header,
        headerTitle: commonStyles.headerTitle,
        newPost: { color: colors.accent, fontSize: 13, fontWeight: 'bold' },
        loader: commonStyles.loader,
        pickerRow: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
        chip: {
          backgroundColor: colors.surface,
          borderRadius: 16,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderWidth: 1,
          borderColor: colors.border,
        },
        chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
        chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
        content: { padding: 16, flexGrow: 1 },
        postCard: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 14,
          marginBottom: 12,
          borderWidth: 1,
          borderColor: colors.border,
        },
        postHeader: { flexDirection: 'row', alignItems: 'center' },
        avatar: {
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: colors.surfaceAlt,
          justifyContent: 'center',
          alignItems: 'center',
        },
        avatarText: commonStyles.avatarText,
        authorCopy: { flex: 1, marginLeft: 10 },
        authorName: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
        timeText: { color: colors.textMuted, fontSize: 10, marginTop: 2, textTransform: 'capitalize' },
        postBody: { color: colors.textSecondary, fontSize: 13, marginVertical: 10, lineHeight: 18 },
        postImage: { width: '100%', aspectRatio: 16 / 9, borderRadius: 8, marginBottom: 10 },
        actionItem: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 18,
          alignSelf: 'flex-start',
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: colors.surfaceAlt,
          minWidth: '100%',
        },
        actionText: { color: colors.textSecondary, fontSize: 12 },
        deleteBtn: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
        empty: commonStyles.empty,
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const { teamId: routeTeamId } = useLocalSearchParams<{ teamId?: string }>();
  const [selectedTeamId, setSelectedTeamId] = useState(routeTeamId ?? '');
  const [teamChoices, setTeamChoices] = useState<TeamChoice[]>([]);
  const [team, setTeam] = useState<TeamFeed | null>(null);
  const [posts, setPosts] = useState<TeamPost[]>([]);
  const [kindFilter, setKindFilter] = useState<PostKindFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);

  const load = useCallback(
    async (active: () => boolean) => {
      if (!isSupabaseConfigured) {
        if (active()) {
          setTeam(null);
          setPosts([]);
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }

      const choices: TeamChoice[] = [];
      const { data: authData } = await supabase.auth.getUser();
      if (authData.user) {
        const myRes = await supabase.rpc('list_my_teams');
        if (!myRes.error && myRes.data) {
          for (const t of myRes.data as { team_id: string; name: string }[]) {
            choices.push({ id: t.team_id, name: t.name });
          }
        }
      }
      if (!routeTeamId && choices.length === 0) {
        const pubRes = await supabase.rpc('search_teams', { p_sort: 'top', p_limit: 8, p_offset: 0 });
        if (!pubRes.error && pubRes.data) {
          for (const t of pubRes.data as { id: string; name: string }[]) {
            choices.push({ id: t.id, name: t.name });
          }
        }
      }

      const targetId = selectedTeamId || routeTeamId || choices[0]?.id || '';
      if (!active()) return;
      setTeamChoices(choices);
      if (targetId && targetId !== selectedTeamId) setSelectedTeamId(targetId);

      if (!targetId) {
        setTeam(null);
        setPosts([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data, error } = await supabase.rpc('get_team_profile', { p_team_id: targetId });
      if (error) throw error;
      const result = data as TeamFeed;
      const withImages = await Promise.all(
        (result.posts ?? []).map(async (post) => ({
          ...post,
          image_url: post.image_path ? await getImageUrl('post-images', post.image_path).catch(() => null) : null,
        })),
      );
      if (active()) {
        setTeam(result);
        setPosts(withImages);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [routeTeamId, selectedTeamId],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (team === null ? true : prev));
      void load(() => active).catch((error: unknown) => {
        if (active) {
          setTeam(null);
          setPosts([]);
          setLoading(false);
          setRefreshing(false);
          Alert.alert('Could not load team posts', friendlyError(error));
        }
      });
      return () => {
        active = false;
      };
    }, [load, team]),
  );

  const toggleLike = async (post: TeamPost) => {
    const { error } = await supabase.rpc('toggle_post_like', { p_post_id: post.id });
    if (error) {
      Alert.alert('Could not update like', friendlyError(error));
      return;
    }
    setPosts((current) =>
      current.map((item) =>
        item.id === post.id
          ? { ...item, liked: !item.liked, like_count: Math.max(0, item.like_count + (item.liked ? -1 : 1)) }
          : item,
      ),
    );
  };

  const canPublish = hasTeamAdminRole(team?.my_role);
  const activeTeamId = selectedTeamId || routeTeamId || '';

  const filteredPosts = useMemo(() => {
    if (kindFilter === 'all') return posts;
    return posts.filter((p) => p.kind.toLowerCase() === kindFilter);
  }, [posts, kindFilter]);

  const deletePost = (post: TeamPost) => {
    Alert.alert('Delete post?', 'This removes the post from your team page for everyone.', [
      { text: 'Keep post', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const { error } = await supabase.rpc('delete_team_post', { p_post_id: post.id });
            if (error) {
              Alert.alert('Could not delete post', friendlyError(error));
              return;
            }
            setPosts((current) => current.filter((item) => item.id !== post.id));
          })();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {team?.name ? `${team.name} posts` : 'Team posts'}
        </Text>
        {canPublish && activeTeamId ? (
          <TouchableOpacity onPress={() => navigation.navigate('CreatePostModal', { teamId: activeTeamId })}>
            <Text style={styles.newPost}>+ New post</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 24 }} />
        )}
      </View>

      {!routeTeamId && teamChoices.length > 1 ? (
        <View style={screenColumn}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
            {teamChoices.map((choice) => {
              const active = choice.id === activeTeamId;
              return (
                <TouchableOpacity
                  key={choice.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    if (choice.id !== selectedTeamId) {
                      setLoading(true);
                      setSelectedTeamId(choice.id);
                    }
                  }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{choice.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {team ? (
        <View style={screenColumn}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
            {POST_KINDS.map((k) => {
              const active = kindFilter === k;
              const label = k === 'all' ? 'All' : k[0].toUpperCase() + k.slice(1);
              return (
                <TouchableOpacity
                  key={k}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setKindFilter(k)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {loading ? (
        <ListSkeleton rows={3} />
      ) : !team ? (
        <View style={[styles.content, screenColumn]}>
          <EmptyState
            emoji="📰"
            title="No team selected"
            subtitle="Join a team or browse public teams to view their updates."
            actions={
              <Button
                label="Browse Teams"
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('TeamDirectory')}
              />
            }
          />
        </View>
      ) : (
        <FlatList
          data={filteredPosts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.content, screenColumn]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(() => true);
              }}
              tintColor={colors.accent}
            />
          }
          {...listPerfProps}
          ListEmptyComponent={
            <EmptyState
              emoji="📣"
              title={`No ${kindFilter === 'all' ? '' : `${kindFilter} `}posts yet`}
              subtitle={canPublish ? `Share an update, match announcement, or recruitment note for ${team.name}.` : `${team.name} has not published any updates yet.`}
              actions={
                canPublish && activeTeamId ? (
                  <Button
                    label="Create Post"
                    variant="primary"
                    size="sm"
                    onPress={() => navigation.navigate('CreatePostModal', { teamId: activeTeamId })}
                  />
                ) : undefined
              }
            />
          }
          renderItem={({ item: post }) => (
            <View style={styles.postCard}>
              <View style={styles.postHeader}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {post.author_name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0]?.toUpperCase())
                      .join('')}
                  </Text>
                </View>
                <View style={styles.authorCopy}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.authorName}>{post.author_name}</Text>
                    <Pill label={post.kind} variant="info" />
                  </View>
                  <Text style={styles.timeText}>{new Date(post.created_at).toLocaleString()}</Text>
                </View>
                {canPublish ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Delete post"
                    hitSlop={8}
                    style={styles.deleteBtn}
                    onPress={() => deletePost(post)}
                  >
                    <Ionicons name="trash-outline" size={17} color={colors.danger} />
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={styles.postBody}>{post.body}</Text>
              {post.image_url ? <CachedImage source={post.image_url} style={styles.postImage} /> : null}
              <View style={styles.actionItem}>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: post.liked }}
                  onPress={() => void toggleLike(post)}
                >
                  <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={17} color={colors.accent} />
                  <Text style={styles.actionText}>{post.like_count}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                  accessibilityRole="button"
                  onPress={() => setCommentsPostId(post.id)}
                >
                  <Ionicons name="chatbubble-outline" size={16} color={colors.textSecondary} />
                  <Text style={styles.actionText}>Comments</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}
      <PostCommentsModal postId={commentsPostId} postTitle={team?.name} onClose={() => setCommentsPostId(null)} />
    </SafeAreaView>
  );
}
