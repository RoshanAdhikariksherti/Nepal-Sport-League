import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { useSports, sportName } from '@/lib/sports';
import { useThemeColors } from '@/theme/theme-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { ListSkeleton } from '@/components/shimmer';
import { friendlyError } from '@/lib/errors';
import { screenColumn } from '@/lib/responsive';
import { listPerfProps } from '@/lib/list-perf';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { Avatar, CachedImage, showActionSheet, showToast } from '@/components/ui';
import { PostCommentsModal } from '@/components/community/PostCommentsModal';

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

type Category = 'All' | 'Following' | 'Posts' | 'Challenges' | 'Players Needed';

type PostItem = {
  type: 'post';
  id: string;
  teamId: string;
  teamName: string;
  sportId: number;
  authorId: string | null;
  authorName: string;
  kind: string;
  body: string;
  likeCount: number;
  liked: boolean;
  imageUrl: string | null;
  createdAt: string;
};

type ChallengeItem = {
  type: 'challenge';
  id: string;
  teamId: string;
  teamName: string;
  sportId: number;
  groundName: string;
  startsAt: string;
  playersPerSide: number;
  skill: string;
  notes: string | null;
};

type SpotItem = {
  type: 'spot';
  id: string;
  teamId: string;
  teamName: string;
  sportId: number;
  spots: number;
  positions: string[];
  minSkill: string;
  startsAt: string;
  groundName: string;
  note: string | null;
};

type RecruitmentItem = {
  type: 'recruitment';
  id: string;
  teamId: string;
  teamName: string;
  sportId: number;
  title: string;
  positions: string[];
  minSkill: string;
  area: string | null;
  description: string | null;
  createdAt: string;
};

type FeedItem = PostItem | ChallengeItem | SpotItem | RecruitmentItem;

type MyTeam = { team_id: string; name: string; sport_id?: number; role: string };

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const CATEGORIES: Category[] = ['All', 'Following', 'Posts', 'Challenges', 'Players Needed'];

const KIND_LABEL: Record<string, string> = {
  announcement: 'Announcement',
  result: 'Match result',
  looking: 'Looking for players',
};

function relativeTime(value: string): string {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(value).toLocaleDateString('en-NP', { day: 'numeric', month: 'short' });
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date TBC';
  return date.toLocaleString('en-NP', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function scoreLabel(item: PostItem): string {
  return KIND_LABEL[item.kind] ?? item.kind;
}

/* -------------------------------------------------------------------------- */
/* Cards                                                                       */
/* -------------------------------------------------------------------------- */

function PostCard({
  item,
  sports,
  styles,
  colors,
  onOpenTeam,
  onLike,
  onComment,
}: {
  item: PostItem;
  sports: ReturnType<typeof useSports>['sports'];
  styles: ReturnType<typeof buildStyles>;
  colors: ReturnType<typeof useThemeColors>;
  onOpenTeam: () => void;
  onLike: () => void;
  onComment: () => void;
}) {
  return (
    <View style={[styles.card, { borderLeftColor: colors.accent }]}>
      <View style={styles.cardTop}>
        <TouchableOpacity
          style={styles.authorRow}
          onPress={onOpenTeam}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.teamName}`}
        >
          <Avatar name={item.teamName} size="sm" sport />
          <View style={styles.authorCopy}>
            <Text style={styles.cardTitle} numberOfLines={1}>{item.teamName}</Text>
            <Text style={styles.cardMetaSmall} numberOfLines={1}>
              {item.authorName} · {relativeTime(item.createdAt)}
            </Text>
          </View>
        </TouchableOpacity>
        <View style={[styles.miniChip, { backgroundColor: colors.surfaceAlt }]}>
          <Text style={[styles.miniChipText, { color: colors.textSecondary }]}>{scoreLabel(item)}</Text>
        </View>
      </View>

      <Text style={styles.postBody}>{item.body}</Text>
      {item.imageUrl ? <CachedImage source={item.imageUrl} style={styles.postImage} /> : null}

      <View style={styles.postFooter}>
        <Text style={styles.cardMetaSmall}>{sportName(sports, item.sportId)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <TouchableOpacity
            style={styles.likeBtn}
            onPress={onComment}
            accessibilityRole="button"
            accessibilityLabel="View comments"
            hitSlop={8}
          >
            <Ionicons name="chatbubble-outline" size={16} color={colors.textMuted} />
            <Text style={styles.likeText}>Reply</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.likeBtn}
            onPress={onLike}
            accessibilityRole="button"
            accessibilityState={{ selected: item.liked }}
            accessibilityLabel={item.liked ? 'Unlike post' : 'Like post'}
            hitSlop={8}
          >
            <Ionicons
              name={item.liked ? 'heart' : 'heart-outline'}
              size={17}
              color={item.liked ? colors.danger : colors.textMuted}
            />
            <Text style={[styles.likeText, item.liked && { color: colors.danger }]}>{item.likeCount}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function ChallengeCard({
  item,
  sports,
  styles,
  colors,
  onPress,
}: {
  item: ChallengeItem;
  sports: ReturnType<typeof useSports>['sports'];
  styles: ReturnType<typeof buildStyles>;
  colors: ReturnType<typeof useThemeColors>;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.card, { borderLeftColor: colors.primary }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open challenge from ${item.teamName}`}
    >
      <View style={styles.cardTop}>
        <Text style={[styles.cardTypeLabel, { color: colors.primary }]}>Open challenge</Text>
        <Text style={styles.cardMetaSmall}>{relativeTime(item.startsAt)}</Text>
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>{item.teamName}</Text>
      <Text style={styles.cardMeta}>
        {sportName(sports, item.sportId)} · {item.playersPerSide} a side · {item.skill}
      </Text>
      <View style={styles.metaRow}>
        <Ionicons name="calendar-outline" size={12} color={colors.textMuted} />
        <Text style={styles.cardMetaSmall} numberOfLines={1}>{formatWhen(item.startsAt)}</Text>
      </View>
      <View style={styles.metaRow}>
        <Ionicons name="location-outline" size={12} color={colors.textMuted} />
        <Text style={styles.cardMetaSmall} numberOfLines={1}>{item.groundName}</Text>
      </View>
      {item.notes ? <Text style={styles.notesText} numberOfLines={2}>{item.notes}</Text> : null}
      <View style={[styles.actionBtn, { backgroundColor: colors.accent }]}>
        <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>View challenge</Text>
      </View>
    </TouchableOpacity>
  );
}

function SpotCard({
  item,
  sports,
  styles,
  colors,
  onPress,
}: {
  item: SpotItem;
  sports: ReturnType<typeof useSports>['sports'];
  styles: ReturnType<typeof buildStyles>;
  colors: ReturnType<typeof useThemeColors>;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.card, { borderLeftColor: colors.warning }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open spots at ${item.teamName}`}
    >
      <View style={styles.cardTop}>
        <Text style={[styles.cardTypeLabel, { color: colors.warning }]}>Players needed</Text>
        <View style={[styles.miniChip, { backgroundColor: colors.warningSoft }]}>
          <Text style={[styles.miniChipText, { color: colors.warning }]}>
            {item.spots} spot{item.spots === 1 ? '' : 's'}
          </Text>
        </View>
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>{item.teamName}</Text>
      <Text style={styles.cardMeta}>
        {sportName(sports, item.sportId)} · {item.minSkill === 'any' ? 'Any level' : item.minSkill}
      </Text>
      <Text style={styles.cardMeta}>{item.positions.length ? item.positions.join(', ') : 'Any position'}</Text>
      <View style={styles.metaRow}>
        <Ionicons name="calendar-outline" size={12} color={colors.textMuted} />
        <Text style={styles.cardMetaSmall} numberOfLines={1}>{formatWhen(item.startsAt)}</Text>
      </View>
      <View style={styles.metaRow}>
        <Ionicons name="location-outline" size={12} color={colors.textMuted} />
        <Text style={styles.cardMetaSmall} numberOfLines={1}>{item.groundName}</Text>
      </View>
      {item.note ? <Text style={styles.notesText} numberOfLines={2}>{item.note}</Text> : null}
      <View style={[styles.actionBtn, { backgroundColor: colors.warning }]}>
        <Text style={[styles.actionBtnText, { color: colors.textInverse }]}>Ask to play</Text>
      </View>
    </TouchableOpacity>
  );
}

function RecruitmentCard({
  item,
  sports,
  styles,
  colors,
  onOpenTeam,
  onApply,
}: {
  item: RecruitmentItem;
  sports: ReturnType<typeof useSports>['sports'];
  styles: ReturnType<typeof buildStyles>;
  colors: ReturnType<typeof useThemeColors>;
  onOpenTeam: () => void;
  onApply: () => void;
}) {
  return (
    <View style={[styles.card, { borderLeftColor: colors.accent }]}>
      <View style={styles.cardTop}>
        <Text style={[styles.cardTypeLabel, { color: colors.accent }]}>Team Recruitment</Text>
        <Text style={styles.cardMetaSmall}>{relativeTime(item.createdAt)}</Text>
      </View>
      <TouchableOpacity onPress={onOpenTeam} accessibilityRole="button">
        <Text style={styles.cardTitle} numberOfLines={1}>{item.teamName}</Text>
      </TouchableOpacity>
      <Text style={styles.cardMeta}>
        {sportName(sports, item.sportId)} · {item.minSkill === 'any' ? 'Any level' : item.minSkill}{item.area ? ` · ${item.area}` : ''}
      </Text>
      <Text style={[styles.postBody, { fontWeight: '600', marginTop: 4 }]}>{item.title}</Text>
      {item.positions.length ? <Text style={styles.cardMetaSmall}>Positions: {item.positions.join(', ')}</Text> : null}
      {item.description ? <Text style={styles.notesText} numberOfLines={2}>{item.description}</Text> : null}
      <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.accent }]} onPress={onApply} accessibilityRole="button">
        <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>Apply to join team</Text>
      </TouchableOpacity>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Styles                                                                      */
/* -------------------------------------------------------------------------- */

function buildStyles(colors: ReturnType<typeof useThemeColors>) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 8,
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    headerTitle: { color: colors.text, fontWeight: 'bold', fontSize: 20 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    iconBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },

    categoryScroll: { paddingHorizontal: 12, paddingBottom: 10, gap: 8 },
    categoryChip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    categoryChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    categoryChipText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
    categoryChipTextActive: { color: colors.onPrimary },

    sportScroll: { paddingHorizontal: 12, paddingBottom: 10, gap: 6 },
    sportChip: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
    },
    sportChipActive: { backgroundColor: colors.accentGreen },
    sportChipText: { color: colors.textMuted, fontSize: 11 },
    sportChipTextActive: { color: colors.text, fontWeight: 'bold' },

    listContent: { padding: 14, paddingBottom: 110 },

    card: {
      backgroundColor: colors.surface,
      borderRadius: 12,
      padding: 14,
      marginBottom: 12,
      borderLeftWidth: 4,
      borderLeftColor: colors.accent,
    },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
    cardTypeLabel: { fontSize: 11, fontWeight: '700', flex: 1, letterSpacing: 0.3 },
    cardTitle: { color: colors.text, fontWeight: 'bold', fontSize: 15 },
    cardMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
    cardMetaSmall: { color: colors.textMuted, fontSize: 11, marginLeft: 0 },
    metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 4 },
    notesText: { color: colors.textMuted, fontSize: 11, fontStyle: 'italic', marginTop: 6 },

    authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
    authorCopy: { flex: 1 },
    postBody: { color: colors.text, fontSize: 13.5, lineHeight: 19, marginTop: 2 },
    postImage: { width: '100%', aspectRatio: 16 / 9, borderRadius: 8, marginTop: 10 },
    postFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 10,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
    },
    likeBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 44, justifyContent: 'flex-end' },
    likeText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },

    miniChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
    miniChipText: { fontSize: 10, fontWeight: '700' },

    actionBtn: { paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 12 },
    actionBtnText: { fontWeight: 'bold', fontSize: 13 },

    emptyState: { alignItems: 'center', paddingVertical: 60, gap: 10 },
    emptyText: { color: colors.textMuted, fontSize: 14, textAlign: 'center', paddingHorizontal: 24, lineHeight: 20 },
    errorText: { color: colors.danger, fontSize: 13, textAlign: 'center', paddingHorizontal: 24 },
    retryBtn: {
      backgroundColor: colors.accent,
      paddingHorizontal: 24,
      paddingVertical: 10,
      borderRadius: 8,
      marginTop: 12,
      alignSelf: 'center',
    },
    retryBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 13 },
    footerLoader: { paddingVertical: 18, alignItems: 'center' },

    fab: {
      position: 'absolute',
      bottom: 24,
      right: 20,
      backgroundColor: colors.accent,
      borderRadius: 28,
      paddingHorizontal: 18,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      shadowColor: colors.black,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 8,
      elevation: 6,
    },
    fabText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 14 },
    divider: { height: 1, backgroundColor: colors.divider },
  });
}

/* -------------------------------------------------------------------------- */
/* Screen                                                                      */
/* -------------------------------------------------------------------------- */

/** PostgREST returns a to-one embed as an object, but older typings say array. */
function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

type PostRow = {
  id: string;
  team_id: string;
  kind: string;
  body: string;
  like_count: number;
  image_path: string | null;
  created_at: string;
  team: { id: string; name: string; sport_id: number } | { id: string; name: string; sport_id: number }[] | null;
  author: { display_name: string | null } | { display_name: string | null }[] | null;
};

type ChallengeRow = {
  id: string;
  team_id: string;
  sport_id: number;
  ground_name: string;
  starts_at: string;
  players_per_side: number;
  skill: string;
  notes: string | null;
  team: { name: string } | { name: string }[] | null;
};

type SpotRow = {
  id: string;
  team_id: string;
  sport_id: number;
  spots: number;
  positions: string[] | null;
  min_skill: string | null;
  starts_at: string;
  ground_name: string;
  note: string | null;
  team: { name: string } | { name: string }[] | null;
};

const FEED_LIMIT = 30;

export default function CommunityFeedScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => buildStyles(colors), [colors]);
  const navigation = useAppNavigation();
  const { sports } = useSports();

  const [activeCategory, setActiveCategory] = useState<Category>('All');
  const [sportFilter, setSportFilter] = useState<string>('All');

  const [posts, setPosts] = useState<PostItem[]>([]);
  const [challenges, setChallenges] = useState<ChallengeItem[]>([]);
  const [spots, setSpots] = useState<SpotItem[]>([]);
  const [recruitments, setRecruitments] = useState<RecruitmentItem[]>([]);
  const [commentsTarget, setCommentsTarget] = useState<{ id: string; teamName: string } | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [myTeams, setMyTeams] = useState<MyTeam[]>([]);
  const [followingUserIds, setFollowingUserIds] = useState<Set<string>>(new Set());
  const [followingTeamIds, setFollowingTeamIds] = useState<Set<string>>(new Set());

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);

    if (!isSupabaseConfigured) {
      setPosts([]);
      setChallenges([]);
      setSpots([]);
      setError('The community feed is temporarily unavailable. Please try again later.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    // One request identifies the viewer; the three feed sources are independent
    // and run together, so one slow table does not delay the others.
    const { data: session } = await supabase.auth.getSession();
    const uid = session.session?.user.id ?? null;

    const [postsResult, challengesResult, spotsResult, recruitmentsResult, teamsResult, blockedResult, followingResult] = await Promise.all([
      supabase
        .from('team_posts')
        .select('id, team_id, author_id, kind, body, like_count, image_path, created_at, team:teams(id,name,sport_id), author:profiles!team_posts_author_id_fkey(display_name)')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(FEED_LIMIT),
      supabase
        .from('challenges')
        .select('id, team_id, sport_id, ground_name, starts_at, players_per_side, skill, notes, team:teams!challenges_team_id_fkey(name)')
        .eq('status', 'open')
        .gt('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: true })
        .limit(FEED_LIMIT),
      supabase
        .from('spot_posts')
        .select('id, team_id, sport_id, spots, positions, min_skill, starts_at, ground_name, note, team:teams(name)')
        .eq('status', 'open')
        .gt('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: true })
        .limit(FEED_LIMIT),
      supabase
        .from('team_recruitments')
        .select('id, team_id, sport_id, title, positions, min_skill, area, description, created_at, team:teams(name)')
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(FEED_LIMIT),
      supabase.rpc('list_my_teams'),
      uid ? supabase.from('blocks').select('blocked_id').eq('blocker_id', uid) : Promise.resolve({ data: [] }),
      uid ? supabase.rpc('get_my_following_ids') : Promise.resolve({ data: null, error: null }),
    ]);

    // Only surface an error when nothing at all could load; a single failing
    // section should not replace the rest of the feed with an error screen.
    if (postsResult.error && challengesResult.error && spotsResult.error) {
      setError(friendlyError(postsResult.error));
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setViewerId(uid);
    setMyTeams(((teamsResult.data ?? []) as MyTeam[]));
    const fData = (followingResult as { data?: { user_ids?: string[]; team_ids?: string[] } | null })?.data;
    setFollowingUserIds(new Set(Array.isArray(fData?.user_ids) ? fData!.user_ids! : []));
    setFollowingTeamIds(new Set(Array.isArray(fData?.team_ids) ? fData!.team_ids! : []));
    setChallenges((challengesResult.data ?? []).map((row) => {
      const team = one(row.team as ChallengeRow['team']);
      return {
        type: 'challenge' as const,
        id: row.id as string,
        teamId: row.team_id as string,
        teamName: team?.name ?? 'Team',
        sportId: row.sport_id as number,
        groundName: row.ground_name as string,
        startsAt: row.starts_at as string,
        playersPerSide: row.players_per_side as number,
        skill: row.skill as string,
        notes: (row.notes as string | null) ?? null,
      };
    }));
    setSpots((spotsResult.data ?? []).map((row) => {
      const team = one(row.team as SpotRow['team']);
      return {
        type: 'spot' as const,
        id: row.id as string,
        teamId: row.team_id as string,
        teamName: team?.name ?? 'Team',
        sportId: row.sport_id as number,
        spots: row.spots as number,
        positions: (row.positions as string[] | null) ?? [],
        minSkill: (row.min_skill as string | null) ?? 'any',
        startsAt: row.starts_at as string,
        groundName: row.ground_name as string,
        note: (row.note as string | null) ?? null,
      };
    }));
    setRecruitments((recruitmentsResult.data ?? []).map((row: any) => {
      const team = one(row.team as { name: string } | { name: string }[] | null);
      return {
        type: 'recruitment' as const,
        id: row.id as string,
        teamId: row.team_id as string,
        teamName: team?.name ?? 'Team',
        sportId: row.sport_id as number,
        title: row.title as string,
        positions: (row.positions as string[] | null) ?? [],
        minSkill: (row.min_skill as string | null) ?? 'any',
        area: (row.area as string | null) ?? null,
        description: (row.description as string | null) ?? null,
        createdAt: row.created_at as string,
      };
    }));

    const blockedIds = new Set(((blockedResult as { data?: { blocked_id: string }[] | null }).data ?? []).map((b) => b.blocked_id));
    const postRows = ((postsResult.data ?? []) as unknown as (PostRow & { author_id?: string })[])
      .filter((row) => !row.author_id || !blockedIds.has(row.author_id));
    let likedIds = new Set<string>();
    if (postRows.length > 0) {
      const { data: likeRows } = await supabase
        .from('team_post_likes')
        .select('post_id')
        .in('post_id', postRows.map((row) => row.id));
      likedIds = new Set((likeRows ?? []).map((row) => row.post_id as string));
    }

    const mappedPosts = postRows.map((row) => {
      const team = one(row.team);
      const author = one(row.author);
      return {
        type: 'post' as const,
        id: row.id,
        teamId: row.team_id,
        teamName: team?.name ?? 'Team',
        sportId: team?.sport_id ?? 0,
        authorId: row.author_id ?? null,
        authorName: author?.display_name ?? 'Team admin',
        kind: row.kind,
        body: row.body,
        likeCount: row.like_count,
        liked: likedIds.has(row.id),
        imageUrl: null as string | null,
        createdAt: row.created_at,
      };
    });

    setPosts(mappedPosts);
    setLoading(false);
    setRefreshing(false);

    const imageUrls = await Promise.all(postRows
      .filter((row) => row.image_path)
      .map(async (row) => ({
        id: row.id,
        imageUrl: await getImageUrl('post-images', row.image_path!).catch(() => null),
      })));
    if (imageUrls.length > 0) {
      const urlsById = new Map(imageUrls.map(({ id, imageUrl }) => [id, imageUrl]));
      setPosts((current) => current.map((post) => ({
        ...post,
        imageUrl: urlsById.get(post.id) ?? post.imageUrl,
      })));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]));

  // The three feed tables are in the realtime publication; collapse bursts of
  // row changes into one refetch instead of one request per event.
  useFocusEffect(useCallback(() => {
    if (!isSupabaseConfigured) return;
    const scheduled = debounce(() => { void load(); }, 900);
    const channel = supabase.channel('community-feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_posts' }, () => scheduled.run())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenges' }, () => scheduled.run())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spot_posts' }, () => scheduled.run())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_follows' }, () => scheduled.run())
      .subscribe(realtimeStatusLogger('community-feed'));
    return () => { scheduled.cancel(); void supabase.removeChannel(channel); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));

  const toggleLike = useCallback(async (post: PostItem) => {
    if (!viewerId) {
      showToast.warn('Create an account to support your community.', 'Sign in to like posts');
      return;
    }
    const nextLiked = !post.liked;
    setPosts((current) => current.map((item) => (
      item.id === post.id
        ? { ...item, liked: nextLiked, likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)) }
        : item
    )));
    const { error: likeError } = await supabase.rpc('toggle_post_like', { p_post_id: post.id });
    if (likeError) {
      // Roll the optimistic change back so the counter matches the server.
      setPosts((current) => current.map((item) => (
        item.id === post.id ? { ...item, liked: post.liked, likeCount: post.likeCount } : item
      )));
      showToast.error(friendlyError(likeError), 'Could not update like');
    }
  }, [viewerId]);

  const followingPosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          followingTeamIds.has(p.teamId) ||
          (p.authorId ? followingUserIds.has(p.authorId) : false),
      ),
    [posts, followingTeamIds, followingUserIds],
  );

  const items = useMemo<FeedItem[]>(() => {
    if (activeCategory === 'Following') {
      const fChallenges = challenges.filter((c) => followingTeamIds.has(c.teamId));
      const fSpots = spots.filter((s) => followingTeamIds.has(s.teamId));
      const fRecruitments = recruitments.filter((r) => followingTeamIds.has(r.teamId));
      return [...followingPosts, ...fRecruitments, ...fChallenges, ...fSpots];
    }
    if (activeCategory === 'Posts') return posts;
    if (activeCategory === 'Challenges') return challenges;
    if (activeCategory === 'Players Needed') return [...recruitments, ...spots];
    return [...posts, ...recruitments, ...challenges, ...spots];
  }, [activeCategory, posts, followingPosts, recruitments, challenges, spots, followingTeamIds]);

  const applyToRecruitment = useCallback(async (item: RecruitmentItem) => {
    if (!viewerId) {
      showToast.warn('Create an account or sign in to apply to this team.', 'Sign in to apply');
      return;
    }
    const { error: applyErr } = await supabase.rpc('apply_to_recruitment', {
      p_recruitment_id: item.id,
      p_message: null,
    });
    if (applyErr) {
      showToast.error(friendlyError(applyErr), 'Could not apply');
      return;
    }
    showToast.success(`Your application to join ${item.teamName} has been sent to the team admins and coach.`, 'Application sent');
  }, [viewerId]);

  const filteredItems = useMemo(() => {
    if (sportFilter === 'All') return items;
    return items.filter((item) => sportName(sports, item.sportId).toLowerCase() === sportFilter.toLowerCase());
  }, [items, sportFilter, sports]);

  const openComposer = useCallback(() => {
    if (!viewerId) {
      showToast.warn('Join a team as a captain or vice-captain to share updates.', 'Sign in to post');
      return;
    }
    const managed = myTeams.filter((team) => hasTeamAdminRole(team.role));
    if (managed.length === 0) {
      showToast.info('Posts are published from your team page. Ask a team admin to share updates.', 'Team admins only');
      return;
    }
    if (managed.length === 1) {
      navigation.navigate('CreatePostModal', { teamId: managed[0].team_id });
      return;
    }
    void showActionSheet({
      title: 'Choose a team',
      message: 'Which team are you posting for?',
      cancelText: 'Cancel',
      options: managed.slice(0, 3).map((team) => ({
        label: team.name,
        onPress: () => navigation.navigate('CreatePostModal', { teamId: team.team_id }),
      })),
    });
  }, [viewerId, myTeams, navigation]);

  const renderItem = useCallback(({ item }: { item: FeedItem }) => {
    if (item.type === 'post') {
      return (
        <PostCard
          item={item}
          sports={sports}
          styles={styles}
          colors={colors}
          onOpenTeam={() => navigation.navigate('TeamProfileDetail', { id: item.teamId })}
          onLike={() => void toggleLike(item)}
          onComment={() => setCommentsTarget({ id: item.id, teamName: item.teamName })}
        />
      );
    }
    if (item.type === 'challenge') {
      return (
        <ChallengeCard
          item={item}
          sports={sports}
          styles={styles}
          colors={colors}
          onPress={() => navigation.navigate('ChallengeDetail', { id: item.id })}
        />
      );
    }
    if (item.type === 'recruitment') {
      return (
        <RecruitmentCard
          item={item}
          sports={sports}
          styles={styles}
          colors={colors}
          onOpenTeam={() => navigation.navigate('TeamProfileDetail', { id: item.teamId })}
          onApply={() => void applyToRecruitment(item)}
        />
      );
    }
    return (
      <SpotCard
        item={item}
        sports={sports}
        styles={styles}
        colors={colors}
        onPress={() => navigation.navigate('AskToPlay', { spotId: item.id })}
      />
    );
  }, [sports, styles, colors, navigation, toggleLike, applyToRecruitment]);

  const keyExtractor = useCallback((item: FeedItem) => `${item.type}-${item.id}`, []);

  const listHeader = useMemo(() => (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
        {CATEGORIES.map((cat) => {
          const count = cat === 'Following' ? followingPosts.length
            : cat === 'Posts' ? posts.length
            : cat === 'Challenges' ? challenges.length
            : cat === 'Players Needed' ? spots.length + recruitments.length
            : 0;
          return (
            <TouchableOpacity
              key={cat}
              style={[styles.categoryChip, activeCategory === cat && styles.categoryChipActive]}
              onPress={() => setActiveCategory(cat)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeCategory === cat }}
            >
              <Text style={[styles.categoryChipText, activeCategory === cat && styles.categoryChipTextActive]}>
                {cat}{count > 0 ? ` (${count})` : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportScroll}>
        {['All', ...sports
          .slice()
          .sort((a, b) => {
            const aMine = myTeams.some((t) => t.sport_id === a.id) ? 0 : 1;
            const bMine = myTeams.some((t) => t.sport_id === b.id) ? 0 : 1;
            return aMine - bMine;
          })
          .map((s) => s.name)].map((s) => (
          <TouchableOpacity
            key={s}
            style={[styles.sportChip, sportFilter === s && styles.sportChipActive]}
            onPress={() => setSportFilter(s)}
            accessibilityRole="button"
            accessibilityState={{ selected: sportFilter === s }}
          >
            <Text style={[styles.sportChipText, sportFilter === s && styles.sportChipTextActive]}>{s}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.divider} />
    </View>
  ), [activeCategory, sportFilter, sports, myTeams, followingPosts.length, posts.length, challenges.length, spots.length, recruitments.length, styles]);

  const listEmpty = useMemo(() => {
    if (error) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => setReloadKey((key) => key + 1)}>
            <Text style={styles.retryBtnText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.emptyState}>
        <Ionicons name="newspaper-outline" size={48} color={colors.textPlaceholder} />
        <Text style={styles.emptyText}>
          {activeCategory === 'Posts'
            ? 'No team posts yet. Captains and vice-captains can share updates from their team page.'
            : activeCategory === 'Challenges'
            ? 'No open challenges right now. Issue one from your team profile.'
            : activeCategory === 'Players Needed'
            ? 'No open spots right now. Post one from a scheduled match.'
            : sportFilter === 'All'
            ? 'Nothing in the community feed yet.'
            : `Nothing for ${sportFilter} yet.`}
        </Text>
      </View>
    );
  }, [error, activeCategory, sportFilter, styles, colors]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>Community</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Search players, teams and matches"
            onPress={() => navigation.navigate('SearchFilters')}
          >
            <Ionicons name="search-outline" size={22} color={colors.accent} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Refresh feed"
            onPress={() => void load(true)}
          >
            <Ionicons name="refresh-outline" size={22} color={colors.accent} />
          </TouchableOpacity>
        </View>
      </View>

      {loading && items.length === 0 ? (
        <>
          {listHeader}
          <ListSkeleton rows={4} />
        </>
      ) : (
        <FlatList
          data={filteredItems}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          contentContainerStyle={[styles.listContent, screenColumn]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.accent} />
          }
          ListHeaderComponent={listHeader}
          ListEmptyComponent={loading ? <ListSkeleton rows={3} /> : listEmpty}
          {...listPerfProps}
        />
      )}

      <TouchableOpacity
        style={styles.fab}
        accessibilityRole="button"
        accessibilityLabel="Create a post"
        onPress={openComposer}
      >
        {loading ? <ActivityIndicator size="small" color={colors.onPrimary} /> : <Ionicons name="add" size={18} color={colors.onPrimary} />}
        <Text style={styles.fabText}>Post</Text>
      </TouchableOpacity>
      <PostCommentsModal
        postId={commentsTarget?.id ?? null}
        postTitle={commentsTarget?.teamName}
        onClose={() => setCommentsTarget(null)}
      />
    </SafeAreaView>
  );
}
