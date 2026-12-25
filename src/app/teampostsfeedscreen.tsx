import { friendlyError } from '@/lib/errors';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { buildPostShareMessage } from '@/lib/share-links';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { radii, spacing, control } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import {
  Avatar,
  Button,
  CachedImage,
  Chip,
  EmptyState,
  IconButton,
  MemoListRow,
  Pill,
  Screen,
  ScreenHeader,
  showConfirm,
  showToast,
} from '@/components/ui';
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

const POST_KINDS = ['all', 'announcement', 'result', 'looking'] as const;
type PostKindFilter = (typeof POST_KINDS)[number];

export default function TeamPostsFeedScreen() {
  const colors = useThemeColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        pickerRow: { gap: spacing.sm, paddingHorizontal: spacing.base, paddingBottom: spacing.sm },
        content: { flexGrow: 1, paddingHorizontal: spacing.base },
        offlineBar: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.base,
          paddingVertical: spacing.sm,
          backgroundColor: colors.warningSoft,
        },
        offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
        postCard: {
          backgroundColor: colors.surface,
          borderRadius: radii.md2,
          padding: 14,
          marginBottom: spacing.md,
          borderWidth: 1,
          borderColor: colors.border,
        },
        postHeader: { flexDirection: 'row', alignItems: 'center' },
        authorCopy: { flex: 1, marginLeft: spacing.md, minWidth: 0 },
        authorName: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
        timeText: { color: colors.textMuted, fontSize: 10, marginTop: 2, textTransform: 'capitalize' },
        postBody: { color: colors.textSecondary, fontSize: 13, marginVertical: 10, lineHeight: 18 },
        postImage: { width: '100%', height: 195, borderRadius: radii.sm2, marginBottom: 10 },
        actionItem: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 18,
          alignSelf: 'flex-start',
          paddingTop: spacing.sm,
          borderTopWidth: 1,
          borderTopColor: colors.surfaceAlt,
          minWidth: '100%',
        },
        actionLabel: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          minHeight: control.touchTargetMin,
        },
        actionText: { color: colors.textSecondary, fontSize: 12 },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const { isOnline } = useNetworkStatus();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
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
    async (active: () => boolean, forceFresh = false) => {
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
        const myRes = await cachedRpc<{ team_id: string; name: string }[]>('list_my_teams');
        if (!myRes.error && myRes.data) {
          for (const t of myRes.data) {
            choices.push({ id: t.team_id, name: t.name });
          }
        }
      }
      if (!routeTeamId && choices.length === 0) {
        const pubRes = await cachedRpc<{ id: string; name: string }[]>('search_teams', {
          p_sort: 'top',
          p_limit: 8,
          p_offset: 0,
        });
        if (!pubRes.error && pubRes.data) {
          for (const t of pubRes.data) {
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

      const { data, error } = await cachedRpc<TeamFeed>(
        'get_team_profile',
        { p_team_id: targetId },
        undefined,
        undefined,
        forceFresh,
      );
      if (error) throw error;
      const result = data as TeamFeed;
      const withImages = await Promise.all(
        (result.posts ?? []).map(async (post) => ({
          ...post,
          image_url: post.image_path ? await getImageUrl('post-images', post.image_path).catch(() => null) : null,
        })),
      );
      if (active()) {
        hasLoadedTeamRef.current = true;
        setTeam(result);
        setPosts(withImages);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [routeTeamId, selectedTeamId],
  );

  const hasLoadedTeamRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!hasLoadedTeamRef.current) setLoading(true);
      void load(() => active, true).catch((error: unknown) => {
        if (active) {
          hasLoadedTeamRef.current = false;
          setTeam(null);
          setPosts([]);
          setLoading(false);
          setRefreshing(false);
          showToast.error(friendlyError(error), tx('Could not load team posts', 'टोलीका पोस्टहरू लोड गर्न सकिएन'));
        }
      });
      return () => {
        active = false;
      };
    }, [load, tx]),
  );

  const canPublish = hasTeamAdminRole(team?.my_role);
  const activeTeamId = selectedTeamId || routeTeamId || '';

  // Realtime: any team_posts row change for the current team drops the cached
  // profile read and refetches fresh. The shared channel (dedup + guaranteed
  // teardown on blur/unmount + background pause) is owned by useRealtimeChannel.
  const handleFeedEvent = useCallback(() => {
    invalidateRpc('get_team_profile');
    setRefreshing(true);
    void load(() => true, true).catch(() => setRefreshing(false));
  }, [load]);
  useRealtimeChannel({
    name: 'team-posts-feed',
    table: 'team_posts',
    event: '*',
    filter: activeTeamId ? `team_id=eq.${activeTeamId}` : undefined,
    onEvent: handleFeedEvent,
    enabled: isSupabaseConfigured && !!activeTeamId,
  });

  const toggleLike = useCallback(
    async (post: TeamPost) => {
      const { error } = await supabase.rpc('toggle_post_like', { p_post_id: post.id });
      if (error) {
        showToast.error(friendlyError(error), tx('Could not update like', 'मन पराना अद्यावधिक गर्न सकिएन'));
        return;
      }
      invalidateRpc('get_team_profile');
      setPosts((current) =>
        current.map((item) =>
          item.id === post.id
            ? { ...item, liked: !item.liked, like_count: Math.max(0, item.like_count + (item.liked ? -1 : 1)) }
            : item,
        ),
      );
    },
    [tx],
  );

  const openComments = useCallback((postId: string) => setCommentsPostId(postId), []);

  const filteredPosts = useMemo(() => {
    if (kindFilter === 'all') return posts;
    return posts.filter((p) => p.kind.toLowerCase() === kindFilter);
  }, [posts, kindFilter]);

  const deletePost = useCallback(
    async (post: TeamPost) => {
      const ok = await showConfirm({
        title: tx('Delete post?', 'पोस्ट मेटाउने?'),
        message: tx(
          'This removes the post from your team page for everyone.',
          'यसले सबैका लागि तपाईंको टोली पृष्ठबाट पोस्ट हटाउँछ।',
        ),
        confirmText: tx('Delete', 'मेटाउनुहोस्'),
        cancelText: tx('Keep post', 'पोस्ट राख्नुहोस्'),
        destructive: true,
      });
      if (!ok) return;
      const { error } = await supabase.rpc('delete_team_post', { p_post_id: post.id });
      if (error) {
        showToast.error(friendlyError(error), tx('Could not delete post', 'पोस्ट मेटाउन सकिएन'));
        return;
      }
      invalidateRpc('get_team_profile');
      setPosts((current) => current.filter((item) => item.id !== post.id));
    },
    [tx],
  );

  const kindLabel = useCallback(
    (kind: string) =>
      kind === 'announcement'
        ? tx('Announcement', 'घोषणा')
        : kind === 'result'
          ? tx('Match result', 'खेलको नतिजा')
          : kind === 'looking'
            ? tx('Looking for players', 'खेलाडी खोज्दै')
            : kind,
    [tx],
  );

  const sharePost = useCallback(
    async (post: TeamPost) => {
      const message = buildPostShareMessage({
        postId: post.id,
        teamId: activeTeamId,
        teamName: team?.name ?? '',
        authorName: post.author_name,
        kind: post.kind,
        body: post.body,
      });
      if (Platform.OS === 'web') {
        await Clipboard.setStringAsync(message);
        showToast.success(tx('Post copied to clipboard to share!', 'शेयर गर्न पोस्ट क्लिपबोर्डमा प्रतिलिपि भयो!'));
        return;
      }
      try {
        await Share.share({ message });
      } catch {
        // Share sheet cancelled
      }
    },
    [activeTeamId, team?.name, tx],
  );

  const renderPost = useCallback(
    (post: TeamPost) => (
      <View style={styles.postCard}>
        <View style={styles.postHeader}>
          <Avatar name={post.author_name} size="sm" />
          <View style={styles.authorCopy}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.authorName}>{post.author_name}</Text>
              <Pill label={kindLabel(post.kind)} variant="info" />
            </View>
            <Text style={styles.timeText}>{new Date(post.created_at).toLocaleString()}</Text>
          </View>
          {canPublish ? (
            <IconButton
              icon="trash-outline"
              accessibilityLabel={tx('Delete post', 'पोस्ट मेटाउनुहोस्')}
              onPress={() => void deletePost(post)}
            />
          ) : null}
        </View>
        <Text style={styles.postBody}>{post.body}</Text>
        {post.image_url ? (
          <CachedImage
            source={post.image_url}
            style={styles.postImage}
            accessibilityLabel={tx('Post image', 'पोस्टको तस्बिर')}
          />
        ) : null}
        <View style={styles.actionItem}>
          <Pressable
            style={({ pressed }) => [styles.actionLabel, pressed && { opacity: 0.7 }]}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={tx('Like', 'मन परानाउनुहोस्')}
            accessibilityHint={tx('Toggles your like on this post', 'यस पोस्टमा तपाईंको मन पराना बदल्छ')}
            accessibilityValue={{ min: 0, max: 0, now: post.like_count, text: String(post.like_count) }}
            accessibilityState={{ selected: post.liked }}
            onPress={() => void toggleLike(post)}
          >
            <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={17} color={colors.accent} />
            <Text style={styles.actionText}>{post.like_count}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.actionLabel, pressed && { opacity: 0.7 }]}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={tx('View comments', 'टिप्पणीहरू हेर्नुहोस्')}
            onPress={() => openComments(post.id)}
          >
            <Ionicons name="chatbubble-outline" size={16} color={colors.textSecondary} />
            <Text style={styles.actionText}>{tx('Comments', 'टिप्पणीहरू')}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.actionLabel, pressed && { opacity: 0.7 }]}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={tx('Share post', 'पोस्ट साझा गर्नुहोस्')}
            onPress={() => void sharePost(post)}
          >
            <Ionicons name="share-social-outline" size={16} color={colors.textSecondary} />
            <Text style={styles.actionText}>{tx('Share', 'साझा')}</Text>
          </Pressable>
        </View>
      </View>
    ),
    [styles, canPublish, kindLabel, tx, deletePost, toggleLike, openComments, sharePost, colors.accent, colors.textSecondary],
  );

  const renderRow = useCallback(
    ({ item }: { item: TeamPost }) => <MemoListRow item={item} renderItem={renderPost} />,
    [renderPost],
  );

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={team?.name ? tx(`${team.name} posts`, `${team.name} पोस्टहरू`) : tx('Team posts', 'टोलीका पोस्टहरू')}
          left={
            <IconButton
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
      {!isOnline && posts.length > 0 ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached posts.', 'अफलाइन — भण्डारित पोस्टहरू देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      {!routeTeamId && teamChoices.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
          {teamChoices.map((choice) => (
            <Chip
              key={choice.id}
              label={choice.name}
              selected={choice.id === activeTeamId}
              onPress={() => {
                if (choice.id !== selectedTeamId) {
                  setLoading(true);
                  invalidateRpc('get_team_profile');
                  setSelectedTeamId(choice.id);
                }
              }}
            />
          ))}
        </ScrollView>
      ) : null}

      {team ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
          {POST_KINDS.map((k) => (
            <Chip key={k} label={k === 'all' ? tx('All', 'सबै') : kindLabel(k)} selected={kindFilter === k} onPress={() => setKindFilter(k)} />
          ))}
        </ScrollView>
      ) : null}

      {loading ? (
        <ListSkeleton rows={3} />
      ) : !team ? (
        <EmptyState
          emoji="📰"
          title={tx('No team selected', 'कुनै टोली चयन गरिएको छैन')}
          subtitle={tx(
            'Join a team or browse public teams to view their updates.',
            'अपडेट हेर्न टोलीमा जोडिनुहोस् वा सार्वजनिक टोलीहरू हेर्नुहोस्।',
          )}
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
          renderItem={renderRow}
          extraData={canPublish}
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                invalidateRpc('get_team_profile');
                void load(() => true, true);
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
                  : tx(
                      `${team.name} has not published any updates yet.`,
                      `${team.name} ले अहिलेसम्म कुनै अपडेट प्रकाशन गरेको छैन।`,
                    )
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
        />
      )}
      <PostCommentsModal postId={commentsPostId} postTitle={team?.name} onClose={() => setCommentsPostId(null)} />
    </Screen>
  );
}
