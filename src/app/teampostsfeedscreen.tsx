import { friendlyError } from '@/lib/errors';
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
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { Button, CachedImage, EmptyState, Pill, Screen, ScreenHeader } from '@/components/ui';
import { PostCommentsModal } from '@/components/community/PostCommentsModal';
import { useLanguage } from '@/lib/i18n';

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
        content: { flexGrow: 1 },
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
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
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
          Alert.alert(tx('Could not load team posts', 'टोलीका पोस्टहरू लोड गर्न सकिएन'), friendlyError(error));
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
      Alert.alert(tx('Could not update like', 'मन पराना अद्यावधिक गर्न सकिएन'), friendlyError(error));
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
    Alert.alert(
      tx('Delete post?', 'पोस्ट मेटाउने?'),
      tx('This removes the post from your team page for everyone.', 'यसले सबैका लागि तपाईंको टोली पृष्ठबाट पोस्ट हटाउँछ।'),
      [
      { text: tx('Keep post', 'पोस्ट राख्नुहोस्'), style: 'cancel' },
      {
        text: tx('Delete', 'मेटाउनुहोस्'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const { error } = await supabase.rpc('delete_team_post', { p_post_id: post.id });
            if (error) {
              Alert.alert(tx('Could not delete post', 'पोस्ट मेटाउन सकिएन'), friendlyError(error));
              return;
            }
            setPosts((current) => current.filter((item) => item.id !== post.id));
          })();
        },
      },
    ]);
  };

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={team?.name ? tx(`${team.name} posts`, `${team.name} पोस्टहरू`) : tx('Team posts', 'टोलीका पोस्टहरू')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
          }
          right={
            canPublish && activeTeamId ? (
              <Button
                size="sm"
                variant="ghost"
                icon="add"
                label={tx('New post', 'नयाँ पोस्ट')}
                onPress={() => navigation.navigate('CreatePostModal', { teamId: activeTeamId })}
              />
            ) : null
          }
        />
      }
    >
      {!routeTeamId && teamChoices.length > 1 ? (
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
      ) : null}

      {team ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
          {POST_KINDS.map((k) => {
            const active = kindFilter === k;
            const label =
              k === 'all'
                ? tx('All', 'सबै')
                : k === 'update'
                  ? tx('Update', 'अपडेट')
                  : k === 'match'
                    ? tx('Match', 'खेल')
                    : tx('Recruitment', 'भर्ना');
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
      ) : null}

      {loading ? (
        <ListSkeleton rows={3} />
      ) : !team ? (
        <EmptyState
          emoji="📰"
          title={tx('No team selected', 'कुनै टोली चयन गरिएको छैन')}
          subtitle={tx('Join a team or browse public teams to view their updates.', 'अपडेट हेर्न टोलीमा जोडिनुहोस् वा सार्वजनिक टोलीहरू हेर्नुहोस्।')}
          actions={
            <Button
              label={tx('Browse Teams', 'टोलीहरू हेर्नुहोस्')}
              variant="primary"
              size="sm"
              onPress={() => navigation.navigate('TeamDirectory')}
            />
          }
        />
      ) : (
        <FlatList
          data={filteredPosts}
          keyExtractor={(item) => item.id}
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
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
              title={
                kindFilter === 'all'
                  ? tx('No posts yet', 'अहिलेसम्म पोस्ट छैन')
                  : tx(`No ${kindFilter} posts yet`, `अहिलेसम्म ${kindFilter} पोस्ट छैन`)
              }
              subtitle={
                canPublish
                  ? tx(
                      `Share an update, match announcement, or recruitment note for ${team.name}.`,
                      `${team.name} का लागि अपडेट, खेल घोषणा वा भर्ना सूचना शेयर गर्नुहोस्।`,
                    )
                  : tx(`${team.name} has not published any updates yet.`, `${team.name} ले अहिलेसम्म कुनै अपडेट प्रकाशन गरेको छैन।`)
              }
              actions={
                canPublish && activeTeamId ? (
                  <Button
                    label={tx('Create Post', 'पोस्ट बनाउनुहोस्')}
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
                    <Pill
                      label={
                        post.kind === 'update'
                          ? tx('Update', 'अपडेट')
                          : post.kind === 'match'
                            ? tx('Match', 'खेल')
                            : post.kind === 'recruitment'
                              ? tx('Recruitment', 'भर्ना')
                              : post.kind
                      }
                      variant="info"
                    />
                  </View>
                  <Text style={styles.timeText}>{new Date(post.created_at).toLocaleString()}</Text>
                </View>
                {canPublish ? (
                  <Button
                    iconOnly
                    variant="ghost"
                    icon="trash-outline"
                    accessibilityLabel={tx('Delete post', 'पोस्ट मेटाउनुहोस्')}
                    onPress={() => deletePost(post)}
                  />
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
                  <Text style={styles.actionText}>{tx('Comments', 'टिप्पणीहरू')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}
      <PostCommentsModal postId={commentsPostId} postTitle={team?.name} onClose={() => setCommentsPostId(null)} />
    </Screen>
  );
}
