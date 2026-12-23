import { SafeAreaView } from 'react-native-safe-area-context';
import { memo, useCallback, useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { commonStyles } from '@/theme/styles';
import { control, fontSize, fontWeight, radii, spacing, type ThemeColors } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import {
  Avatar,
  EmptyState,
  IconButton,
  Input,
  ScreenHeader,
  Select,
  showToast,
  useToast,
  VirtualizedList,
} from '@/components/ui';
import { getImageUrl } from '@/lib/storage';
import { formatDistance } from '@/lib/nearby';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useSports } from '@/lib/sports';

type Player = {
  id: string;
  display_name: string;
  avatar_path?: string | null;
  avatar_url?: string | null;
  position: string | null;
  skill: string;
  matches_played: number;
  rating_avg: number | null;
  r_count: number;
  reliability_pct: number | null;
  distance_km?: number | null;
  area_label: string | null;
  availability_status?: 'available' | 'busy' | 'away' | 'injured' | null;
  is_verified?: boolean | null;
};

type SortMode = 'top' | 'name' | 'distance';
type SkillFilter = 'all' | 'beginner' | 'intermediate' | 'pro';
type AvailabilityFilter = 'all' | 'available' | 'busy' | 'away' | 'injured';

function buildStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: commonStyles.screenContainer,
    gutter: { paddingHorizontal: spacing.base },
    searchWrap: { marginTop: spacing.xs, marginBottom: spacing.sm },
    selectRow: { flexGrow: 0 },
    selectRowContent: {
      gap: spacing.md,
      paddingHorizontal: spacing.base,
      paddingTop: spacing.xs,
      paddingBottom: spacing.sm,
    },
    selectSort: { width: control.selectRowWidth, marginBottom: 0 },
    selectSkill: { width: control.selectRowWidth, marginBottom: 0 },
    content: { paddingHorizontal: spacing.base, paddingBottom: spacing.xl, flexGrow: 1 },
    columnRow: { gap: spacing.md },
    playerCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      padding: spacing.md,
      borderRadius: radii.md2,
      marginBottom: spacing.sm,
      minWidth: 0,
    },
    playerCardGrid: { flex: 1 },
    playerPressable: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
    playerCopy: { flex: 1, marginLeft: spacing.md, minWidth: 0 },
    chatBtn: {
      marginLeft: spacing.sm,
      width: control.touchTargetMin,
      height: control.touchTargetMin,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nameRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
    nameWrap: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
    playerName: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.body, flexShrink: 1 },
    rating: { color: colors.accent, fontWeight: fontWeight.bold, fontSize: fontSize.small },
    playerRole: { color: colors.textSecondary, fontSize: fontSize.caption, marginTop: spacing.xs },
    reviews: { color: colors.textMuted, fontSize: fontSize.label, marginTop: spacing.xs },
    availTag: { fontSize: fontSize.label, fontWeight: fontWeight.semibold, marginTop: spacing.xs },
    loader: { marginTop: spacing.xl },
  });
}

type CardStyles = ReturnType<typeof buildStyles>;

type PlayerCardProps = {
  player: Player;
  styles: CardStyles;
  colors: ThemeColors;
  columns: number;
  chatBusy: boolean;
  chatDisabled: boolean;
  tx: (english: string, nepali: string) => string;
  onOpenProfile: (player: Player) => void;
  onMessage: (player: Player) => void;
};

const PlayerCard = memo(function PlayerCard({
  player,
  styles,
  colors,
  columns,
  chatBusy,
  chatDisabled,
  tx,
  onOpenProfile,
  onMessage,
}: PlayerCardProps) {
  const roleLine =
    [
      player.position,
      player.skill,
      player.area_label,
      player.distance_km != null ? formatDistance(Number(player.distance_km)) : null,
    ]
      .filter(Boolean)
      .join(' · ') || tx('Player', 'खेलाडी');

  return (
    <View style={[styles.playerCard, columns > 1 && styles.playerCardGrid]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${tx('View', 'हेर्नुहोस्')} ${player.display_name}${tx("'s profile", 'को प्रोफाइल')}`}
        style={styles.playerPressable}
        activeOpacity={0.8}
        onPress={() => onOpenProfile(player)}
      >
        <Avatar name={player.display_name} imageUrl={player.avatar_url} size="md" />
        <View style={styles.playerCopy}>
          <View style={styles.nameRow}>
            <View style={styles.nameWrap}>
              <Text style={styles.playerName} numberOfLines={1}>{player.display_name}</Text>
              {player.is_verified ? (
                <Ionicons
                  name="checkmark-circle"
                  size={15}
                  color={colors.accent}
                  accessibilityLabel={tx('Verified player', 'प्रमाणित खेलाडी')}
                />
              ) : null}
            </View>
            <Text style={styles.rating}>
              {player.rating_avg == null ? tx('New', 'नयाँ') : `★ ${Number(player.rating_avg).toFixed(1)}`}
            </Text>
          </View>
          <Text style={styles.playerRole}>{roleLine}</Text>
          <Text style={styles.reviews}>
            {player.matches_played} {tx('matches', 'खेलहरू')} · {player.r_count} {tx('ratings', 'मूल्याङ्कन')} ·{' '}
            {player.reliability_pct == null
              ? '—'
              : `${Math.round(Number(player.reliability_pct))}% ${tx('reliable', 'विश्वसनीय')}`}
          </Text>
          {player.availability_status ? (
            <Text
              style={[
                styles.availTag,
                {
                  color:
                    player.availability_status === 'available'
                      ? colors.success
                      : player.availability_status === 'injured'
                        ? colors.danger
                        : colors.warning,
                },
              ]}
            >
              ●{' '}
              {player.availability_status === 'available'
                ? tx('Available', 'उपलब्ध')
                : player.availability_status === 'busy'
                  ? tx('Busy', 'व्यस्त')
                  : player.availability_status === 'injured'
                    ? tx('Injured', 'घाइते')
                    : tx('Away', 'बाहिर')}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${tx('Message', 'सन्देश')} ${player.display_name}`}
        accessibilityState={{ disabled: chatDisabled }}
        style={styles.chatBtn}
        disabled={chatDisabled}
        onPress={() => onMessage(player)}
      >
        {chatBusy ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : (
          <Ionicons name="chatbubble-ellipses-outline" size={control.iconMd} color={colors.accent} />
        )}
      </TouchableOpacity>
    </View>
  );
});

export default function PlayersDirectoryScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const toast = useToast();
  const navigation = useAppNavigation();
  const { columns } = useResponsive();
  const params = useLocalSearchParams<{ q?: string }>();
  const { sports } = useSports();
  const [search, setSearch] = useState(params.q ?? '');
  const [sortBy, setSortBy] = useState<SortMode>('top');
  const [skillFilter, setSkillFilter] = useState<SkillFilter>('all');
  const [sportFilter, setSportFilter] = useState<string>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [chatFor, setChatFor] = useState<string | null>(null);
  const { location: userLocation, refreshOnce } = useLiveUserLocation(false);

  const styles = useMemo(() => buildStyles(colors), [colors]);

  const openChat = useCallback(
    async (player: Player) => {
      if (chatFor) return;
      if (!isSupabaseConfigured) {
        showToast.info(
          tx('Messaging is temporarily unavailable. Please try again later.', 'सन्देश प्रवाह अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।'),
          tx('Chats unavailable', 'च्याट अनुपलब्ध'),
        );
        return;
      }
      setChatFor(player.id);
      try {
        const { data, error: chatError } = await supabase.rpc('start_direct_chat', { p_user_id: player.id });
        if (chatError) throw chatError;
        if (!data) throw new Error(tx('Please try again.', 'कृपया फेरि प्रयास गर्नुहोस्।'));
        navigation.navigate('MatchChat', { conversationId: data, title: player.display_name });
      } catch (cause) {
        showToast.error(friendlyError(cause), tx('Could not open chat', 'च्याट खोल्न सकिएन'));
      } finally {
        setChatFor(null);
      }
    },
    [chatFor, navigation, tx],
  );

  const handleOpenProfile = useCallback(
    (player: Player) => navigation.navigate('SinglePlayerProfile', { id: player.id }),
    [navigation],
  );

  const handleSortChange = async (nextSort: SortMode) => {
    setSortBy(nextSort);
    if (nextSort === 'distance' && !userLocation) {
      const loc = await refreshOnce();
      if (!loc) {
        toast.info(tx('Enable GPS location to sort players by distance.', 'खेलाडीहरू दूरी अनुसार क्रमबद्ध गर्न GPS स्थान सक्षम गर्नुहोस्।'));
      }
    }
  };

  const fetchPage = useCallback(
    async (offset: number, limit: number) => {
      const rpcParams: Record<string, unknown> = {
        p_q: search.trim() || null,
        p_sport: sportFilter === 'all' ? null : Number(sportFilter),
        p_skill: skillFilter === 'all' ? null : skillFilter,
        p_lat: sortBy === 'distance' && userLocation ? userLocation.latitude : null,
        p_lng: sortBy === 'distance' && userLocation ? userLocation.longitude : null,
        p_sort: sortBy,
        p_limit: limit,
        p_offset: offset,
      };
      if (availabilityFilter !== 'all') {
        rpcParams.p_availability = availabilityFilter;
      }
      const { data, error: rpcError } = await cachedRpc('search_players', rpcParams, 20000);
      if (rpcError) throw rpcError;
      const rawRows = (data ?? []) as (Player & { total_count?: number })[];
      const rows = await Promise.all(
        rawRows.map(async (row) => ({
          ...row,
          avatar_url: row.avatar_path ? await getImageUrl('avatars', row.avatar_path).catch(() => null) : null,
        })),
      );
      return { rows, total: rawRows[0]?.total_count ?? null };
    },
    [search, sportFilter, skillFilter, availabilityFilter, sortBy, userLocation],
  );

  const { items: players, status, error, loadingMore, loadMore, refresh } = usePaginatedList<Player>({
    queryKey: `${search.trim()}|${sportFilter}|${sortBy}|${skillFilter}|${availabilityFilter}|${userLocation?.latitude ?? ''}`,
    fetchPage,
    getKey: (player) => player.id,
    pageSize: 25,
    debounceMs: search.trim() ? 250 : 0,
    enabled: isSupabaseConfigured,
  });

  const loading = status === 'loading';
  const listError = isSupabaseConfigured
    ? error
    : tx('The player directory is temporarily unavailable. Please try again later.', 'खेलाडी निर्देशिका अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।');

  const renderPlayer = useCallback(
    (player: Player) => (
      <PlayerCard
        player={player}
        styles={styles}
        colors={colors}
        columns={columns}
        chatBusy={chatFor === player.id}
        chatDisabled={chatFor !== null}
        tx={tx}
        onOpenProfile={handleOpenProfile}
        onMessage={(p) => void openChat(p)}
      />
    ),
    [chatFor, colors, columns, handleOpenProfile, openChat, styles, tx],
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={screenColumn}>
        <ScreenHeader
          title={tx('Players', 'खेलाडीहरू')}
          subtitle={tx('Find players and view their public stats.', 'खेलाडी खोज्नुहोस् र तिनको सार्वजनिक तथ्याङ्क हेर्नुहोस्।')}
          left={
            <IconButton
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि')}
              onPress={navigation.goBack}
            />
          }
        />
        <View style={[styles.gutter, styles.searchWrap]}>
          <Input
            placeholder={tx('Search by name or position', 'नाम वा स्थान अनुसार खोज्नुहोस्')}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            returnKeyType="search"
            leftIcon="search"
            rightIcon={search.length > 0 ? 'close-circle' : undefined}
            onRightIconPress={() => setSearch('')}
            rightIconAccessibilityLabel="Clear search"
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.selectRow}
          contentContainerStyle={styles.selectRowContent}
        >
          <Select
            label={tx('Sort by', 'क्रमबद्ध')}
            style={styles.selectSort}
            value={sortBy}
            options={[
              { value: 'top', label: tx('Top Rated', 'उच्च मूल्याङ्कित') },
              { value: 'name', label: tx('A–Z', 'क–ज्ञ') },
              { value: 'distance', label: tx('Near Me', 'नजिकै') },
            ]}
            onChange={(v) => void handleSortChange(v as SortMode)}
          />
          <Select
            label={tx('Sport', 'खेल')}
            style={styles.selectSkill}
            value={sportFilter}
            options={[
              { value: 'all', label: tx('All Sports', 'सबै खेल') },
              ...sports.map((s) => ({ value: String(s.id), label: s.name })),
            ]}
            onChange={setSportFilter}
          />
          <Select
            label={tx('Skill', 'सीप')}
            style={styles.selectSkill}
            value={skillFilter}
            options={[
              { value: 'all', label: tx('All Skills', 'सबै सीप') },
              { value: 'beginner', label: tx('Beginner', 'नयाँ') },
              { value: 'intermediate', label: tx('Intermediate', 'मध्यम') },
              { value: 'pro', label: tx('Pro', 'पेशेवर') },
            ]}
            onChange={(v) => setSkillFilter(v as SkillFilter)}
          />
          <Select
            label={tx('Availability', 'उपलब्धता')}
            style={styles.selectSkill}
            value={availabilityFilter}
            options={[
              { value: 'all', label: tx('Any Status', 'सबै स्थिति') },
              { value: 'available', label: tx('Available', 'उपलब्ध') },
              { value: 'busy', label: tx('Busy', 'व्यस्त') },
              { value: 'away', label: tx('Away', 'बाहिर') },
              { value: 'injured', label: tx('Injured', 'घाइते') },
            ]}
            onChange={(v) => setAvailabilityFilter(v as AvailabilityFilter)}
          />
        </ScrollView>
      </View>
      <VirtualizedList<Player>
        data={players}
        loading={loading}
        error={listError}
        onRetry={() => void refresh()}
        keyOf={(player) => player.id}
        renderItem={renderPlayer}
        extraData={chatFor}
        numColumns={columns}
        columnWrapperStyle={styles.columnRow}
        contentContainerStyle={[styles.content, screenColumn]}
        keyboardShouldPersistTaps="handled"
        refreshing={loading && players.length > 0}
        onRefresh={() => {
          void refresh();
        }}
        refreshTintColor={colors.accent}
        onEndReached={() => loadMore()}
        skeleton={5}
        skeletonVariant="card"
        ListFooterComponent={
          loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={styles.loader} /> : null
        }
        ListEmptyComponent={
          <EmptyState
            emoji="🔍"
            title={tx('No players found', 'कुनै खेलाडी भेटिएन')}
            subtitle={
              search
                ? `${tx('No players match', 'कुनै खेलाडी भेटिएन')}: “${search}”.`
                : tx('No discoverable players yet.', 'अहिलेसम्म कुनै खोज्न मिल्ने खेलाडी छैन।')
            }
          />
        }
      />
    </SafeAreaView>
  );
}
