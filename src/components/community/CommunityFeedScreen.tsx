import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { buildPostShareMessage } from '@/lib/share-links';
import { useSports, sportName } from '@/lib/sports';
import { useThemeColors } from '@/theme/theme-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { CommunityFeedSkeleton } from '@/components/shimmer';
import { friendlyError } from '@/lib/errors';
import { screenColumn } from '@/lib/responsive';
import { listPerfProps } from '@/lib/list-perf';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { hasTeamAdminRole } from '@/lib/team-roles';
import { Avatar, CachedImage, showActionSheet, showConfirm, showToast } from '@/components/ui';
import { PostCommentsModal } from '@/components/community/PostCommentsModal';
import { useLanguage } from '@/lib/i18n';
import {
  getSchemaCapability,
  isEmbedRelationshipError,
  isMissingColumnError,
  isMissingRelationError,
  isMissingRpcSignatureError,
  isPermissionDeniedError,
  setSchemaCapability,
} from '@/lib/schema-compat';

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
  commentCount: number;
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

type Tx = (en: string, ne: string) => string;

const KIND_LABEL: Record<string, [string, string]> = {
  announcement: ['Announcement', 'घोषणा'],
  result: ['Match result', 'खेलको नतिजा'],
  looking: ['Looking for players', 'खेलाडी खोज्दै'],
};

const SKILL_LABEL: Record<string, [string, string]> = {
  any: ['Any level', 'कुनै पनि स्तर'],
  beginner: ['Beginner', 'सुरुवाती'],
  intermediate: ['Intermediate', 'मध्यम'],
  advanced: ['Advanced', 'उन्नत'],
  pro: ['Pro', 'प्रो'],
};

function skillLabel(skill: string, tx: Tx): string {
  const pair = SKILL_LABEL[skill.toLowerCase()];
  return pair ? tx(pair[0], pair[1]) : skill;
}

function dateLocale(tx: Tx): string {
  return tx('en', 'ne') === 'en' ? 'en-NP' : 'ne-NP';
}

function relativeTime(value: string, tx: Tx): string {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';
  const diffMinutes = Math.floor((Date.now() - then) / 60000);
  const shortDate = () =>
    new Date(value).toLocaleDateString(dateLocale(tx), { day: 'numeric', month: 'short' });
  if (diffMinutes < -1) {
    const ahead = Math.abs(diffMinutes);
    if (ahead < 60) return tx(`In ${ahead}m`, `${ahead} मिनेटमा`);
    const aheadHours = Math.floor(ahead / 60);
    if (aheadHours < 24) return tx(`In ${aheadHours}h`, `${aheadHours} घण्टामा`);
    const aheadDays = Math.floor(aheadHours / 24);
    if (aheadDays < 7) return tx(`In ${aheadDays}d`, `${aheadDays} दिनमा`);
    return shortDate();
  }
  if (diffMinutes < 1) return tx('Just now', 'भर्खरै');
  if (diffMinutes < 60) return tx(`${diffMinutes}m ago`, `${diffMinutes} मिनेट अघि`);
  const hours = Math.floor(diffMinutes / 60);
  if (hours < 24) return tx(`${hours}h ago`, `${hours} घण्टा अघि`);
  const days = Math.floor(hours / 24);
  if (days < 7) return tx(`${days}d ago`, `${days} दिन अघि`);
  return shortDate();
}

function formatWhen(value: string, tx: Tx): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return tx('Date TBC', 'मिति तोकिएको छैन');
  return date.toLocaleString(dateLocale(tx), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function scoreLabel(item: PostItem, tx: Tx): string {
  const pair = KIND_LABEL[item.kind];
  return pair ? tx(pair[0], pair[1]) : item.kind;
}

/* -------------------------------------------------------------------------- */
/* Cards                                                                       */
/* -------------------------------------------------------------------------- */

function PostCard({
  item,
  sports,
  styles,
  colors,
  tx,
  onOpenTeam,
  onLike,
  onComment,
  onShare,
  onMore,
}: {
  item: PostItem;
  sports: ReturnType<typeof useSports>['sports'];
  styles: ReturnType<typeof buildStyles>;
  colors: ReturnType<typeof useThemeColors>;
  tx: (en: string, ne: string) => string;
  onOpenTeam: () => void;
  onLike: () => void;
  onComment: () => void;
  onShare: () => void;
  onMore: () => void;
}) {
  return (
    <View style={[styles.card, { borderLeftColor: colors.accent }]}>
      <View style={styles.cardTop}>
        <TouchableOpacity
          style={styles.authorRow}
          onPress={onOpenTeam}
          accessibilityRole="button"
          accessibilityLabel={tx(`Open ${item.teamName}`, `${item.teamName} खोल्नुहोस्`)}
        >
          <Avatar name={item.teamName} size="sm" sport />
          <View style={styles.authorCopy}>
            <Text style={styles.cardTitle} numberOfLines={1}>{item.teamName}</Text>
            <Text style={styles.cardMetaSmall} numberOfLines={1}>
              {item.authorName} · {relativeTime(item.createdAt, tx)}
            </Text>
          </View>
        </TouchableOpacity>
        <View style={[styles.miniChip, { backgroundColor: colors.surfaceAlt }]}>
          <Text style={[styles.miniChipText, { color: colors.textSecondary }]}>{scoreLabel(item, tx)}</Text>
        </View>
        <TouchableOpacity
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel={tx('Post options', 'पोस्ट विकल्पहरू')}
          hitSlop={8}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
        </TouchableOpacity>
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
            accessibilityLabel={tx('View comments', 'टिप्पणीहरू हेर्नुहोस्')}
            hitSlop={8}
          >
            <Ionicons name="chatbubble-outline" size={16} color={colors.textMuted} />
            <Text style={styles.likeText}>{item.commentCount > 0 ? item.commentCount : tx('Reply', 'जवाफ')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.likeBtn}
            onPress={onLike}
            accessibilityRole="button"
            accessibilityState={{ selected: item.liked }}
            accessibilityLabel={item.liked ? tx('Unlike post', 'लाइक हटाउनुहोस्') : tx('Like post', 'पोस्ट लाइक गर्नुहोस्')}
            hitSlop={8}
          >
            <Ionicons
              name={item.liked ? 'heart' : 'heart-outline'}
              size={17}
              color={item.liked ? colors.danger : colors.textMuted}
            />
            <Text style={[styles.likeText, item.liked && { color: colors.danger }]}>{item.likeCount}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.likeBtn}
            onPress={onShare}
            accessibilityRole="button"
            accessibilityLabel={tx('Share post', 'पोस्ट साझा गर्नुहोस्')}
            hitSlop={8}
          >
            <Ionicons name="share-social-outline" size={16} color={colors.textMuted} />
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
  tx,
  onPress,
}: {
  item: ChallengeItem;
  sports: ReturnType<typeof useSports>['sports'];
  styles: ReturnType<typeof buildStyles>;
  colors: ReturnType<typeof useThemeColors>;
  tx: Tx;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.card, { borderLeftColor: colors.primary }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tx(`Open challenge from ${item.teamName}`, `${item.teamName} को च्यालेन्ज खोल्नुहोस्`)}
    >
      <View style={styles.cardTop}>
        <Text style={[styles.cardTypeLabel, { color: colors.primary }]}>{tx('Open challenge', 'खुला च्यालेन्ज')}</Text>
        <Text style={styles.cardMetaSmall}>{relativeTime(item.startsAt, tx)}</Text>
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>{item.teamName}</Text>
      <Text style={styles.cardMeta}>
        {sportName(sports, item.sportId)} · {tx(`${item.playersPerSide} a side`, `${item.playersPerSide} जनाको टोली`)} · {skillLabel(item.skill, tx)}
      </Text>
      <View style={styles.metaRow}>
        <Ionicons name="calendar-outline" size={12} color={colors.textMuted} />
        <Text style={styles.cardMetaSmall} numberOfLines={1}>{formatWhen(item.startsAt, tx)}</Text>
      </View>
      <View style={styles.metaRow}>
        <Ionicons name="location-outline" size={12} color={colors.textMuted} />
        <Text style={styles.cardMetaSmall} numberOfLines={1}>{item.groundName}</Text>
      </View>
      {item.notes ? <Text style={styles.notesText} numberOfLines={2}>{item.notes}</Text> : null}
      <View style={[styles.actionBtn, { backgroundColor: colors.accent }]}>
        <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>{tx('View challenge', 'च्यालेन्ज हेर्नुहोस्')}</Text>
      </View>
    </TouchableOpacity>
  );
}

function SpotCard({
  item,
  sports,
  styles,
  colors,
  tx,
  onPress,
}: {
  item: SpotItem;
  sports: ReturnType<typeof useSports>['sports'];
  styles: ReturnType<typeof buildStyles>;
  colors: ReturnType<typeof useThemeColors>;
  tx: Tx;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.card, { borderLeftColor: colors.warning }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tx(`Open spots at ${item.teamName}`, `${item.teamName} को खाली स्थान खोल्नुहोस्`)}
    >
      <View style={styles.cardTop}>
        <Text style={[styles.cardTypeLabel, { color: colors.warning }]}>{tx('Players needed', 'खेलाडी चाहिएको छ')}</Text>
        <View style={[styles.miniChip, { backgroundColor: colors.warningSoft }]}>
          <Text style={[styles.miniChipText, { color: colors.warning }]}>
            {tx(`${item.spots} spot${item.spots === 1 ? '' : 's'}`, `${item.spots} स्थान`)}
          </Text>
        </View>
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>{item.teamName}</Text>
      <Text style={styles.cardMeta}>
        {sportName(sports, item.sportId)} · {skillLabel(item.minSkill, tx)}
      </Text>
      <Text style={styles.cardMeta}>{item.positions.length ? item.positions.join(', ') : tx('Any position', 'कुनै पनि स्थान')}</Text>
      <View style={styles.metaRow}>
        <Ionicons name="calendar-outline" size={12} color={colors.textMuted} />
        <Text style={styles.cardMetaSmall} numberOfLines={1}>{formatWhen(item.startsAt, tx)}</Text>
      </View>
      <View style={styles.metaRow}>
        <Ionicons name="location-outline" size={12} color={colors.textMuted} />
        <Text style={styles.cardMetaSmall} numberOfLines={1}>{item.groundName}</Text>
      </View>
      {item.note ? <Text style={styles.notesText} numberOfLines={2}>{item.note}</Text> : null}
      <View style={[styles.actionBtn, { backgroundColor: colors.warning }]}>
        <Text style={[styles.actionBtnText, { color: colors.textInverse }]}>{tx('Ask to play', 'खेल्न अनुरोध गर्नुहोस्')}</Text>
      </View>
    </TouchableOpacity>
  );
}

function RecruitmentCard({
  item,
  sports,
  styles,
  colors,
  tx,
  onOpenTeam,
  onApply,
}: {
  item: RecruitmentItem;
  sports: ReturnType<typeof useSports>['sports'];
  styles: ReturnType<typeof buildStyles>;
  colors: ReturnType<typeof useThemeColors>;
  tx: Tx;
  onOpenTeam: () => void;
  onApply: () => void;
}) {
  return (
    <View style={[styles.card, { borderLeftColor: colors.accent }]}>
      <View style={styles.cardTop}>
        <Text style={[styles.cardTypeLabel, { color: colors.accent }]}>{tx('Team Recruitment', 'टिम भर्ना')}</Text>
        <Text style={styles.cardMetaSmall}>{relativeTime(item.createdAt, tx)}</Text>
      </View>
      <TouchableOpacity
        onPress={onOpenTeam}
        accessibilityRole="button"
        accessibilityLabel={tx(`Open ${item.teamName}`, `${item.teamName} खोल्नुहोस्`)}
      >
        <Text style={styles.cardTitle} numberOfLines={1}>{item.teamName}</Text>
      </TouchableOpacity>
      <Text style={styles.cardMeta}>
        {sportName(sports, item.sportId)} · {skillLabel(item.minSkill, tx)}{item.area ? ` · ${item.area}` : ''}
      </Text>
      <Text style={[styles.postBody, { fontWeight: '600', marginTop: 4 }]}>{item.title}</Text>
      {item.positions.length ? <Text style={styles.cardMetaSmall}>{tx('Positions', 'स्थानहरू')}: {item.positions.join(', ')}</Text> : null}
      {item.description ? <Text style={styles.notesText} numberOfLines={2}>{item.description}</Text> : null}
      <TouchableOpacity
        style={[styles.actionBtn, { backgroundColor: colors.accent }]}
        onPress={onApply}
        accessibilityRole="button"
        accessibilityLabel={tx(`Apply to join ${item.teamName}`, `${item.teamName} मा सामेल हुन आवेदन दिनुहोस्`)}
      >
        <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>{tx('Apply to join team', 'टिममा सामेल हुन आवेदन दिनुहोस्')}</Text>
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
    sportChipActive: { backgroundColor: colors.primary },
    sportChipText: { color: colors.textMuted, fontSize: 11 },
    sportChipTextActive: { color: colors.onPrimary, fontWeight: 'bold' },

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
  const { language } = useLanguage();
  const tx = useCallback((en: string, ne: string) => (language === 'ne' ? ne : en), [language]);
  const categoryLabel = useCallback((cat: Category) => {
    switch (cat) {
      case 'Following': return tx('Following', 'फलो गरेका');
      case 'Posts': return tx('Posts', 'पोस्टहरू');
      case 'Challenges': return tx('Challenges', 'च्यालेन्जहरू');
      case 'Players Needed': return tx('Players Needed', 'खेलाडी चाहिएको');
      default: return tx('All', 'सबै');
    }
  }, [tx]);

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

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async (isRefresh = false) => {
    const seq = ++loadSeqRef.current;
    const isStale = () => !mountedRef.current || seq !== loadSeqRef.current;

    if (isRefresh) setRefreshing(true);
    setError(null);

    if (!isSupabaseConfigured) {
      setPosts([]);
      setChallenges([]);
      setSpots([]);
      setRecruitments([]);
      setError('The community feed is temporarily unavailable. Please try again later.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      // One request identifies the viewer; the feed sources are independent
      // and run together, so one slow table does not delay the others.
      const { data: session } = await supabase.auth.getSession();
      if (isStale()) return;
      const uid = session.session?.user.id ?? null;
      const nowIso = new Date().toISOString();

      const loadPosts = async () => {
        const primary = await supabase
          .from('team_posts')
          .select('id, team_id, author_id, kind, body, like_count, image_path, created_at, team:teams(id,name,sport_id), author:profiles!team_posts_author_id_fkey(display_name)')
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(FEED_LIMIT);
        if (!primary.error) return primary;

        if (isEmbedRelationshipError(primary.error) || isMissingColumnError(primary.error)) {
          const withoutAuthor = await supabase
            .from('team_posts')
            .select('id, team_id, author_id, kind, body, like_count, image_path, created_at, team:teams(id,name,sport_id)')
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .limit(FEED_LIMIT);
          if (!withoutAuthor.error) return withoutAuthor;

          if (isMissingColumnError(withoutAuthor.error, ['image_path'])) {
            return supabase
              .from('team_posts')
              .select('id, team_id, author_id, kind, body, like_count, created_at, team:teams(id,name,sport_id)')
              .is('deleted_at', null)
              .order('created_at', { ascending: false })
              .limit(FEED_LIMIT);
          }
          return withoutAuthor;
        }
        return primary;
      };

      const loadChallenges = async () => {
        const primary = await supabase
          .from('challenges')
          .select('id, team_id, sport_id, ground_name, starts_at, players_per_side, skill, notes, team:teams!challenges_team_id_fkey(name)')
          .eq('status', 'open')
          .gt('starts_at', nowIso)
          .order('starts_at', { ascending: true })
          .limit(FEED_LIMIT);
        if (!primary.error || !isEmbedRelationshipError(primary.error)) return primary;
        return supabase
          .from('challenges')
          .select('id, team_id, sport_id, ground_name, starts_at, players_per_side, skill, notes, team:teams(name)')
          .eq('status', 'open')
          .gt('starts_at', nowIso)
          .order('starts_at', { ascending: true })
          .limit(FEED_LIMIT);
      };

      const loadSpots = async () => {
        const primary = await supabase
          .from('spot_posts')
          .select('id, team_id, sport_id, spots, positions, min_skill, starts_at, ground_name, note, team:teams(name)')
          .eq('status', 'open')
          .gt('starts_at', nowIso)
          .order('starts_at', { ascending: true })
          .limit(FEED_LIMIT);
        if (!primary.error || !isMissingColumnError(primary.error, ['min_skill'])) return primary;
        return supabase
          .from('spot_posts')
          .select('id, team_id, sport_id, spots, positions, starts_at, ground_name, note, team:teams(name)')
          .eq('status', 'open')
          .gt('starts_at', nowIso)
          .order('starts_at', { ascending: true })
          .limit(FEED_LIMIT);
      };

      const loadRecruitments = async () => {
        if (getSchemaCapability('teamRecruitmentsTable') === 'unsupported') {
          return { data: [], error: null };
        }
        const res = await supabase
          .from('team_recruitments')
          .select('id, team_id, sport_id, title, positions, min_skill, area, description, created_at, team:teams(name)')
          .eq('status', 'open')
          .order('created_at', { ascending: false })
          .limit(FEED_LIMIT);
        if (res.error) {
          if (isMissingRelationError(res.error) || isPermissionDeniedError(res.error)) {
            setSchemaCapability('teamRecruitmentsTable', 'unsupported');
            return { data: [], error: null };
          }
          return res;
        }
        setSchemaCapability('teamRecruitmentsTable', 'supported');
        return res;
      };

      const loadMyTeams = async (): Promise<{ data: MyTeam[]; error: unknown }> => {
        if (!uid) return { data: [], error: null };
        const rpcRes = await supabase.rpc('list_my_teams');
        if (!rpcRes.error) {
          return { data: (rpcRes.data ?? []) as MyTeam[], error: null };
        }
        const fallback = await supabase
          .from('team_members')
          .select('team_id, role, teams!inner(name, sport_id)')
          .eq('user_id', uid);
        if (fallback.error) return { data: [], error: fallback.error };
        const mapped: MyTeam[] = ((fallback.data ?? []) as {
          team_id: string;
          role: string;
          teams: { name: string; sport_id?: number } | { name: string; sport_id?: number }[];
        }[]).map((row) => {
          const team = one(row.teams);
          return {
            team_id: row.team_id,
            name: team?.name ?? 'Team',
            sport_id: team?.sport_id,
            role: row.role,
          };
        });
        return { data: mapped, error: null };
      };

      const loadFollowing = async () => {
        if (!uid || getSchemaCapability('followingIdsRpc') === 'unsupported') {
          return { data: null, error: null };
        }
        const res = await supabase.rpc('get_my_following_ids');
        if (res.error) {
          if (isMissingRpcSignatureError(res.error)) {
            setSchemaCapability('followingIdsRpc', 'unsupported');
          }
          return { data: null, error: null };
        }
        setSchemaCapability('followingIdsRpc', 'supported');
        return res;
      };

      const [postsResult, challengesResult, spotsResult, recruitmentsResult, teamsResult, blockedResult, followingResult] = await Promise.all([
        loadPosts(),
        loadChallenges(),
        loadSpots(),
        loadRecruitments(),
        loadMyTeams(),
        uid ? supabase.from('blocks').select('blocked_id').eq('blocker_id', uid) : Promise.resolve({ data: [], error: null }),
        loadFollowing(),
      ]);
      if (isStale()) return;

      // Only surface an error when every active core feed source failed; a single
      // failing section should not replace the rest of the feed with an error screen.
      if (postsResult.error && challengesResult.error && spotsResult.error) {
        setError(friendlyError(postsResult.error));
        return;
      }

      setViewerId(uid);
      setMyTeams(teamsResult.data ?? []);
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
      setSpots((spotsResult.data ?? []).map((row: Record<string, unknown>) => {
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
      setRecruitments((recruitmentsResult.data ?? []).map((row: Record<string, unknown>) => {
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
      const commentCounts = new Map<string, number>();
      if (postRows.length > 0) {
        const postIds = postRows.map((row) => row.id);
        const [likesResp, commentsResp] = await Promise.all([
          uid
            ? supabase.from('team_post_likes').select('post_id').eq('user_id', uid).in('post_id', postIds)
            : Promise.resolve({ data: [], error: null }),
          getSchemaCapability('teamPostCommentsTable') === 'unsupported'
            ? Promise.resolve({ data: [], error: null })
            : supabase.from('team_post_comments').select('post_id').is('deleted_at', null).in('post_id', postIds),
        ]);
        if (isStale()) return;
        if (commentsResp.error && isMissingRelationError(commentsResp.error)) {
          setSchemaCapability('teamPostCommentsTable', 'unsupported');
        } else if (!commentsResp.error && getSchemaCapability('teamPostCommentsTable') === 'unknown') {
          setSchemaCapability('teamPostCommentsTable', 'supported');
        }
        likedIds = new Set((likesResp.data ?? []).map((row) => row.post_id as string));
        for (const row of (commentsResp.data ?? []) as { post_id: string }[]) {
          commentCounts.set(row.post_id, (commentCounts.get(row.post_id) ?? 0) + 1);
        }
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
          commentCount: commentCounts.get(row.id) ?? 0,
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
      if (!isStale() && imageUrls.length > 0) {
        const urlsById = new Map(imageUrls.map(({ id, imageUrl }) => [id, imageUrl]));
        setPosts((current) => current.map((post) => ({
          ...post,
          imageUrl: urlsById.get(post.id) ?? post.imageUrl,
        })));
      }
    } catch (cause) {
      if (!isStale()) {
        setError(friendlyError(cause));
      }
    } finally {
      if (!isStale()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void reloadKey;
    void load();
  }, [load, reloadKey]));

  // Collapse bursts of row changes into one refetch and use a unique channel name
  // so fast blur/focus transitions never collide with an already-subscribed channel.
  useFocusEffect(useCallback(() => {
    if (!isSupabaseConfigured) return;
    const scheduled = debounce(() => { void load(); }, 900);
    let channel = supabase.channel(`community-feed:${Date.now()}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_posts' }, () => scheduled.run())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'challenges' }, () => scheduled.run())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spot_posts' }, () => scheduled.run());
    if (getSchemaCapability('teamRecruitmentsTable') !== 'unsupported') {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'team_recruitments' }, () => scheduled.run());
    }
    if (getSchemaCapability('followingIdsRpc') !== 'unsupported') {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'team_follows' }, () => scheduled.run());
    }
    channel.subscribe(realtimeStatusLogger('community-feed'));
    return () => { scheduled.cancel(); void supabase.removeChannel(channel); };
  }, [load]));

  const toggleLike = useCallback(async (post: PostItem) => {
    if (!viewerId) {
      showToast.warn(tx('Create an account to support your community.', 'आफ्नो समुदायलाई समर्थन गर्न खाता बनाउनुहोस्।'), tx('Sign in to like posts', 'लाइक गर्न साइन इन गर्नुहोस्'));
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
      showToast.error(friendlyError(likeError), tx('Could not update like', 'लाइक अद्यावधिक गर्न सकिएन'));
    }
  }, [viewerId, tx]);

  const sharePost = useCallback(async (post: PostItem) => {
    const message = buildPostShareMessage({
      postId: post.id,
      teamId: post.teamId,
      teamName: post.teamName,
      authorName: post.authorName,
      kind: post.kind,
      body: post.body,
    });
    if (Platform.OS === 'web') {
      try {
        await Clipboard.setStringAsync(message);
        showToast.success(tx('Post copied to clipboard to share!', 'शेयर गर्न पोस्ट क्लिपबोर्डमा प्रतिलिपि भयो!'));
      } catch {
        showToast.warn(tx('Could not copy post link in this browser.', 'यो ब्राउजरमा पोस्ट लिङ्क प्रतिलिपि गर्न सकिएन।'));
      }
      return;
    }
    try {
      await Share.share({ message });
    } catch {
      // Share sheet cancelled
    }
  }, [tx]);

  const followingPosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          followingTeamIds.has(p.teamId) ||
          (p.authorId ? followingUserIds.has(p.authorId) : false),
      ),
    [posts, followingTeamIds, followingUserIds],
  );

  const followingItemsCount = useMemo(
    () =>
      followingPosts.length +
      challenges.filter((c) => followingTeamIds.has(c.teamId)).length +
      spots.filter((s) => followingTeamIds.has(s.teamId)).length +
      recruitments.filter((r) => followingTeamIds.has(r.teamId)).length,
    [followingPosts.length, challenges, spots, recruitments, followingTeamIds],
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
      showToast.warn(tx('Create an account or sign in to apply to this team.', 'यो टिममा आवेदन दिन साइन इन गर्नुहोस्।'), tx('Sign in to apply', 'आवेदन दिन साइन इन गर्नुहोस्'));
      return;
    }
    const { error: applyErr } = await supabase.rpc('apply_to_recruitment', {
      p_recruitment_id: item.id,
      p_message: null,
    });
    if (applyErr) {
      showToast.error(friendlyError(applyErr), tx('Could not apply', 'आवेदन पठाउन सकिएन'));
      return;
    }
    showToast.success(
      tx(`Your application to join ${item.teamName} has been sent to the team admins and coach.`, `${item.teamName} मा सामेल हुन तपाईंको आवेदन पठाइयो।`),
      tx('Application sent', 'आवेदन पठाइयो'),
    );
  }, [viewerId, tx]);

  const handlePostMore = useCallback((post: PostItem) => {
    const canDelete = Boolean(
      viewerId && (
        post.authorId === viewerId ||
        myTeams.some((t) => t.team_id === post.teamId && hasTeamAdminRole(t.role))
      ),
    );
    const submitReport = async (reason: 'spam' | 'abuse' | 'fake' | 'unsafe' | 'other') => {
      const { error: reportErr } = await supabase.rpc('report_content', {
        p_type: 'post',
        p_target_id: post.id,
        p_reason: reason,
        p_details: null,
      });
      if (reportErr) {
        showToast.error(friendlyError(reportErr), tx('Could not report post', 'पोस्ट रिपोर्ट गर्न सकिएन'));
        return;
      }
      showToast.success(tx('Thanks — our team will review this post.', 'धन्यवाद — हाम्रो टोलीले यो पोस्टको समीक्षा गर्नेछ।'), tx('Reported', 'रिपोर्ट गरियो'));
    };

    const options: { label: string; destructive?: boolean; onPress: () => void }[] = [];
    if (canDelete) {
      options.push({
        label: tx('Delete post', 'पोस्ट मेटाउनुहोस्'),
        destructive: true,
        onPress: () => {
          void (async () => {
            const ok = await showConfirm({
              title: tx('Delete post?', 'पोस्ट मेटाउने?'),
              message: tx('This post will be removed from the community feed.', 'यो पोस्ट समुदाय फिडबाट हटाइनेछ।'),
              confirmText: tx('Delete', 'मेटाउनुहोस्'),
              cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
              destructive: true,
            });
            if (!ok) return;
            const { error: delErr } = await supabase.rpc('delete_team_post', { p_post_id: post.id });
            if (delErr) {
              showToast.error(friendlyError(delErr), tx('Could not delete post', 'पोस्ट मेटाउन सकिएन'));
              return;
            }
            setPosts((current) => current.filter((p) => p.id !== post.id));
            showToast.success(tx('Post deleted.', 'पोस्ट मेटाइयो।'));
          })();
        },
      });
    }
    if (viewerId && post.authorId !== viewerId) {
      options.push({
        label: tx('Report post', 'पोस्ट रिपोर्ट गर्नुहोस्'),
        onPress: () => {
          void showActionSheet({
            title: tx('Report reason', 'रिपोर्टको कारण'),
            cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
            options: [
              { label: tx('Spam', 'स्प्याम'), onPress: () => void submitReport('spam') },
              { label: tx('Abuse or harassment', 'दुर्व्यवहार'), onPress: () => void submitReport('abuse') },
              { label: tx('Fake or misleading', 'नक्कली वा भ्रामक'), onPress: () => void submitReport('fake') },
              { label: tx('Unsafe content', 'असुरक्षित सामग्री'), onPress: () => void submitReport('unsafe') },
              { label: tx('Other', 'अन्य'), onPress: () => void submitReport('other') },
            ],
          });
        },
      });
    }
    if (options.length === 0) {
      showToast.warn(tx('Sign in to report posts.', 'पोस्ट रिपोर्ट गर्न साइन इन गर्नुहोस्।'));
      return;
    }
    void showActionSheet({
      title: post.teamName,
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      options,
    });
  }, [viewerId, myTeams, tx]);

  const filteredItems = useMemo(() => {
    if (sportFilter === 'All') return items;
    return items.filter((item) => sportName(sports, item.sportId).toLowerCase() === sportFilter.toLowerCase());
  }, [items, sportFilter, sports]);

  const openComposer = useCallback(() => {
    if (!viewerId) {
      showToast.warn(tx('Join a team as a captain or vice-captain to share updates.', 'अपडेट साझा गर्न कप्तान वा उप-कप्तानको रूपमा साइन इन गर्नुहोस्।'), tx('Sign in to post', 'पोस्ट गर्न साइन इन गर्नुहोस्'));
      return;
    }
    const managed = myTeams.filter((team) => hasTeamAdminRole(team.role));
    if (managed.length === 0) {
      showToast.info(tx('Posts are published from your team page. Ask a team admin to share updates.', 'पोस्टहरू तपाईंको टिम पृष्ठबाट प्रकाशित हुन्छन्।'), tx('Team admins only', 'टिम एडमिनहरू मात्र'));
      return;
    }
    if (managed.length === 1) {
      navigation.navigate('CreatePostModal', { teamId: managed[0].team_id });
      return;
    }
    void showActionSheet({
      title: tx('Choose a team', 'टिम छान्नुहोस्'),
      message: tx('Which team are you posting for?', 'कुन टिमको लागि पोस्ट गर्दै हुनुहुन्छ?'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      options: managed.map((team) => ({
        label: team.name,
        onPress: () => navigation.navigate('CreatePostModal', { teamId: team.team_id }),
      })),
    });
  }, [viewerId, myTeams, navigation, tx]);

  const renderItem = useCallback(({ item }: { item: FeedItem }) => {
    if (item.type === 'post') {
      return (
        <PostCard
          item={item}
          sports={sports}
          styles={styles}
          colors={colors}
          tx={tx}
          onOpenTeam={() => navigation.navigate('TeamProfileDetail', { id: item.teamId })}
          onLike={() => void toggleLike(item)}
          onComment={() => setCommentsTarget({ id: item.id, teamName: item.teamName })}
          onShare={() => void sharePost(item)}
          onMore={() => handlePostMore(item)}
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
          tx={tx}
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
          tx={tx}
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
        tx={tx}
        onPress={() => navigation.navigate('AskToPlay', { spotId: item.id })}
      />
    );
  }, [sports, styles, colors, tx, navigation, toggleLike, sharePost, applyToRecruitment, handlePostMore]);

  const keyExtractor = useCallback((item: FeedItem) => `${item.type}-${item.id}`, []);

  const listHeader = useMemo(() => (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
        {CATEGORIES.map((cat) => {
          const count = cat === 'Following' ? followingItemsCount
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
              accessibilityLabel={`${categoryLabel(cat)}${count > 0 ? ` (${count})` : ''}`}
              accessibilityState={{ selected: activeCategory === cat }}
            >
              <Text style={[styles.categoryChipText, activeCategory === cat && styles.categoryChipTextActive]}>
                {categoryLabel(cat)}{count > 0 ? ` (${count})` : ''}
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
            accessibilityLabel={s === 'All' ? tx('All sports', 'सबै खेल') : s}
            accessibilityState={{ selected: sportFilter === s }}
          >
            <Text style={[styles.sportChipText, sportFilter === s && styles.sportChipTextActive]}>
              {s === 'All' ? tx('All', 'सबै') : s}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.divider} />
    </View>
  ), [activeCategory, sportFilter, sports, myTeams, followingItemsCount, posts.length, challenges.length, spots.length, recruitments.length, styles, categoryLabel, tx]);

  const listEmpty = useMemo(() => {
    if (error) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => setReloadKey((key) => key + 1)}
            accessibilityRole="button"
            accessibilityLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
          >
            <Text style={styles.retryBtnText}>{tx('Try again', 'फेरि प्रयास गर्नुहोस्')}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.emptyState}>
        <Ionicons name="newspaper-outline" size={48} color={colors.textPlaceholder} />
        <Text style={styles.emptyText}>
          {activeCategory === 'Following'
            ? tx('Updates from teams and players you follow will appear here. Follow a team or player to get started.', 'तपाईंले फलो गरेका टिम र खेलाडीका अपडेटहरू यहाँ देखिनेछन्।')
            : activeCategory === 'Posts'
            ? tx('No team posts yet. Captains and vice-captains can share updates from their team page.', 'अहिलेसम्म कुनै टिम पोस्ट छैन। कप्तान र उप-कप्तानले अपडेट साझा गर्न सक्छन्।')
            : activeCategory === 'Challenges'
            ? tx('No open challenges right now. Issue one from your team profile.', 'अहिले कुनै खुला च्यालेन्ज छैन। आफ्नो टिम प्रोफाइलबाट सिर्जना गर्नुहोस्।')
            : activeCategory === 'Players Needed'
            ? tx('No open spots right now. Post one from a scheduled match.', 'अहिले कुनै खाली स्थान छैन।')
            : sportFilter === 'All'
            ? tx('Nothing in the community feed yet.', 'समुदाय फिडमा अहिले केही छैन।')
            : tx(`Nothing for ${sportFilter} yet.`, `${sportFilter} को लागि अहिले केही छैन।`)}
        </Text>
      </View>
    );
  }, [error, activeCategory, sportFilter, styles, colors, tx]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>{tx('Community', 'समुदाय')}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={tx('Search players, teams and matches', 'खेलाडी, टिम र खेल खोज्नुहोस्')}
            onPress={() => navigation.navigate('SearchFilters')}
          >
            <Ionicons name="search-outline" size={22} color={colors.accent} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={tx('Refresh feed', 'फिड रिफ्रेस गर्नुहोस्')}
            onPress={() => void load(true)}
          >
            <Ionicons name="refresh-outline" size={22} color={colors.accent} />
          </TouchableOpacity>
        </View>
      </View>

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
        ListEmptyComponent={loading ? <CommunityFeedSkeleton rows={3} /> : listEmpty}
        {...listPerfProps}
      />

      <TouchableOpacity
        style={styles.fab}
        accessibilityRole="button"
        accessibilityLabel={tx('Create a post', 'पोस्ट बनाउनुहोस्')}
        onPress={openComposer}
      >
        {loading && items.length === 0 ? <ActivityIndicator size="small" color={colors.onPrimary} /> : <Ionicons name="add" size={18} color={colors.onPrimary} />}
        <Text style={styles.fabText}>{tx('Post', 'पोस्ट')}</Text>
      </TouchableOpacity>
      <PostCommentsModal
        postId={commentsTarget?.id ?? null}
        postTitle={commentsTarget?.teamName}
        onClose={() => setCommentsTarget(null)}
        onCommentCountChange={(postId, delta) => {
          setPosts((current) => current.map((post) => (
            post.id === postId
              ? { ...post, commentCount: Math.max(0, post.commentCount + delta) }
              : post
          )));
        }}
      />
    </SafeAreaView>
  );
}
