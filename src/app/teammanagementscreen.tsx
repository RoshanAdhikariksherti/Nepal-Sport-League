import { friendlyError } from '@/lib/errors';
import { memo, useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { getUserLocation } from '@/lib/nearby';
import { sportName, useSports, type Sport } from '@/lib/sports';
import { useLanguage } from '@/lib/i18n';
import { skillLabel } from '@/lib/skill-label';
import { useTheme } from '@/theme/theme-context';
import { control, spacing } from '@/theme/colors';
import { Avatar, BackButton, Button, Card, CardHead, IconButton, Pill, Screen, SectionTitle, Segmented } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

type TeamRow = {
  id: string;
  name: string;
  skill: string;
  home_area?: string | null;
  team_size: number;
  members: number;
  rating_avg: number | null;
  distance_km?: number | null;
  sport_id: number;
  entity_type?: 'team' | 'club';
  is_official?: boolean;
  my_membership: string | null;
};

type TeamCardProps = {
  item: TeamRow;
  sports: Sport[];
  language: 'en' | 'ne';
  onPress: (id: string) => void;
};

/**
 * Memoized team grid card. Stable identity across re-renders so the multi-column
 * FlatList only re-renders rows whose `item` actually changed.
 */
const TeamCard = memo(function TeamCard({ item, sports, language, onPress }: TeamCardProps) {
  const { colors } = useTheme();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);

  return (
    <Card style={[styles.gridItem, { marginBottom: 12 }]}>
      <CardHead
        title={item.name}
        subtitle={`${sportName(sports, item.sport_id)} · ${skillLabel(item.skill, language)} · ${item.members}/${item.team_size}`}
        actions={<Avatar name={item.name} size="sm" sport />}
      />
      <View
        accessibilityRole="summary"
        accessibilityLabel={tx(
          `Rating ${item.rating_avg == null ? 'New' : Number(item.rating_avg).toFixed(1)}`,
          `मूल्याङ्कन ${item.rating_avg == null ? 'नयाँ' : Number(item.rating_avg).toFixed(1)}`,
        )}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="star" size={control.iconSm} color={colors.warningAccent} />
          <Text style={[styles.ratingText, { color: colors.accent }]}>
            {item.rating_avg == null ? tx('New', 'नयाँ') : `${Number(item.rating_avg).toFixed(1)}`}
          </Text>
        </View>
        {item.entity_type === 'club' || item.is_official ? <Pill label={tx('Club', 'क्लब')} variant="info" /> : null}
        {item.distance_km != null ? (
          <Text style={[styles.ratingText, { color: colors.textMuted, marginLeft: 'auto' }]}>
            {Number(item.distance_km).toFixed(1)} {tx('km', 'किमी')}
          </Text>
        ) : item.home_area ? (
          <Text style={[styles.ratingText, { color: colors.textMuted, marginLeft: 'auto' }]} numberOfLines={1}>
            {item.home_area}
          </Text>
        ) : null}
      </View>
      <Button
        label={tx('View Team', 'टिम हेर्नुहोस्')}
        variant="outline"
        size="sm"
        block
        style={{ marginTop: 12 }}
        onPress={() => onPress(item.id)}
      />
    </Card>
  );
});

export default function TeamManagementScreen() {
  const navigation = useAppNavigation();
  const router = useRouter();
  const { colors } = useTheme();
  const { sports } = useSports();
  const { columns } = useResponsive();
  const { language } = useLanguage();
  const { isOnline } = useNetworkStatus();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const [activeSport, setActiveSport] = useState('All sport');
  const [search, setSearch] = useState('');
  const sportFilters = ['All sport', ...sports.map((sport) => sport.name)];
  const [myTeamIds, setMyTeamIds] = useState<string[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const loadTeams = useCallback(
    async (isActive: () => boolean, forceFresh = false) => {
      if (!isSupabaseConfigured) {
        if (isActive()) {
          setMyTeamIds([]);
          setTeams([]);
          setError(tx('Team management is temporarily unavailable. Please try again later.', 'टिम व्यवस्थापन अस्थायी रूपमा उपलब्ध छैन। कृपया पछि प्रयास गर्नुहोस्।'));
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError || !auth.user) throw authError ?? new Error(tx('Sign in to browse teams.', 'टिमहरू हेर्न साइन इन गर्नुहोस्।'));
        const loc = await getUserLocation().catch(() => null);
        const sportId =
          activeSport === 'All sport'
            ? null
            : sports.find((s) => s.name.toLowerCase() === activeSport.toLowerCase())?.id ?? null;
        const [{ data: membershipData, error: membershipError }, { data: teamData, error: teamError }] = await Promise.all([
          supabase.from('team_members').select('team_id').eq('user_id', auth.user.id),
          cachedRpc<TeamRow[]>(
            'search_teams',
            {
              p_q: search.trim() || null,
              p_sport: sportId,
              p_lat: loc?.lat ?? null,
              p_lng: loc?.lon ?? null,
              p_sort: loc ? 'distance' : 'top',
              p_limit: 50,
              p_offset: 0,
            },
            20000,
            undefined,
            forceFresh,
          ),
        ]);
        if (membershipError) throw membershipError;
        if (teamError) throw teamError;
        if (!isActive()) return;
        setMyTeamIds((membershipData ?? []).map((row) => row.team_id as string));
        setTeams((teamData ?? []) as TeamRow[]);
        setError('');
      } catch (cause) {
        if (isActive()) {
          setMyTeamIds([]);
          setTeams([]);
          setError(friendlyError(cause));
        }
      } finally {
        if (isActive()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tx is a stable inline helper; sports/activeSport/search drive the fetch.
    [activeSport, search, sports],
  );

  useFocusEffect(
    useCallback(() => {
      void refreshKey;
      let active = true;
      setLoading(true);
      setError('');
      void loadTeams(() => active);
      return () => {
        active = false;
      };
    }, [loadTeams, refreshKey]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadTeams(() => true, true);
  }, [loadTeams]);

  const onOpenTeam = useCallback(
    (id: string) => navigation.navigate('TeamProfileDetail', { id }),
    [navigation],
  );

  const shownTeams = useMemo(
    () => teams.filter((team) => !myTeamIds.includes(team.id)),
    [myTeamIds, teams],
  );

  return (
    <Screen
      header={
        <View
          accessibilityRole="toolbar"
          style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.divider }]}
        >
          <BackButton fallback="/(tabs)/home" />
          <Text style={[styles.pageTitle, { color: colors.text, flex: 1 }]}>{tx('Teams', 'टिमहरू')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton
              icon="shield-outline"
              size="md"
              accessibilityLabel={tx('My teams', 'मेरा टिमहरू')}
              onPress={() => navigation.navigate('MyTeams')}
            />
            <IconButton
              icon="map-outline"
              size="md"
              accessibilityLabel={tx('Live ground map', 'प्रत्यक्ष मैदान नक्सा')}
              onPress={() => router.push({ pathname: '/mapviewscreen', params: { mode: 'grounds', track: '1' } })}
            />
            <IconButton
              icon="add-circle-outline"
              size="md"
              accessibilityLabel={tx('Create team', 'टिम सिर्जना गर्नुहोस्')}
              onPress={() => navigation.navigate('CreateTeam')}
            />
            <IconButton
              icon="chatbubbles-outline"
              size="md"
              accessibilityLabel={tx('Open messages', 'सन्देशहरू खोल्नुहोस्')}
              onPress={() => navigation.navigate('ChatsList')}
            />
          </View>
        </View>
      }
      scroll={false}
    >
      {loading && !refreshing ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ListSkeleton rows={4} />
        </View>
      ) : error ? (
        <ScrollView contentContainerStyle={[styles.content, screenColumn]}>
          <Text style={[styles.errorText, { color: colors.dangerText }]} accessibilityRole="alert">
            {error}
          </Text>
          <Button
            label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
            variant="outline"
            size="sm"
            onPress={() => setRefreshKey((value) => value + 1)}
            style={{ marginTop: 16 }}
          />
        </ScrollView>
      ) : (
        <FlatList
          key={`team-mgmt-${columns}`}
          data={shownTeams}
          keyExtractor={(item) => item.id}
          numColumns={columns}
          contentContainerStyle={[styles.content, screenColumn]}
          columnWrapperStyle={columns > 1 ? styles.columnWrapper : undefined}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
          ListHeaderComponent={
            <>
              {!isOnline && (
                <View style={[styles.offlineBar, { backgroundColor: colors.warningSoft }]} accessibilityRole="alert">
                  <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
                  <Text style={[styles.offlineText, { color: colors.warning }]}>
                    {tx('Offline — showing cached teams.', 'अफलाइन — भण्डारित टिमहरू देखाइँदैछ।')}
                  </Text>
                </View>
              )}
              <View
                accessibilityRole="search"
                style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="search" size={control.iconSm} color={colors.textMuted} />
                <TextInput
                  accessibilityLabel={tx('Search teams or clubs', 'टिम वा क्लब खोज्नुहोस्')}
                  style={[styles.searchInput, { color: colors.text }]}
                  placeholder={tx('Search teams or clubs...', 'टिम वा क्लब खोज्नुहोस्...')}
                  placeholderTextColor={colors.textPlaceholder}
                  value={search}
                  onChangeText={setSearch}
                  returnKeyType="search"
                />
                {search ? (
                  <IconButton
                    icon="close-circle"
                    size="sm"
                    style={styles.clearBtn}
                    accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')}
                    onPress={() => setSearch('')}
                  />
                ) : null}
              </View>

              <View style={styles.quickActions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={tx(`My Teams, ${myTeamIds.length}`, `मेरा टिमहरू, ${myTeamIds.length}`)}
                  style={[styles.quickBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  onPress={() => navigation.navigate('MyTeams')}
                >
                  <Ionicons name="people" size={control.iconSm} color={colors.accent} />
                  <Text style={[styles.quickText, { color: colors.text }]}>{`${tx('My Teams', 'मेरा टिमहरू')} (${myTeamIds.length})`}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={tx('Directory', 'निर्देशिका')}
                  style={[styles.quickBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  onPress={() => navigation.navigate('TeamDirectory')}
                >
                  <Ionicons name="compass-outline" size={control.iconSm} color={colors.accent} />
                  <Text style={[styles.quickText, { color: colors.text }]}>{tx('Directory', 'निर्देशिका')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={tx('Invite Code', 'आमन्त्रण कोड')}
                  style={[styles.quickBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  onPress={() => navigation.navigate('TeamInvite')}
                >
                  <Ionicons name="ticket-outline" size={control.iconSm} color={colors.accent} />
                  <Text style={[styles.quickText, { color: colors.text }]}>{tx('Invite Code', 'आमन्त्रण कोड')}</Text>
                </TouchableOpacity>
              </View>

              <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                <Segmented
                  options={sportFilters.map((s) => ({ label: s === 'All sport' ? tx('All sport', 'सबै खेल') : s, value: s }))}
                  value={activeSport}
                  onChange={(v) => setActiveSport(v)}
                />
              </ScrollView>

              <SectionTitle title={activeSport === 'All sport' ? tx('Find teams', 'टिमहरू खोज्नुहोस्') : tx(`Find ${activeSport} teams`, `${activeSport} टिमहरू खोज्नुहोस्`)} style={{ marginBottom: 12 }} />
            </>
          }
          renderItem={({ item }) => (
            <TeamCard item={item} sports={sports} language={language} onPress={onOpenTeam} />
          )}
          ListEmptyComponent={
            <View style={{ paddingVertical: 40, alignItems: 'center' }}>
              <Ionicons name="people-circle-outline" size={spacing.huge} color={colors.textMuted} />
              <Text style={[styles.emptyText, { color: colors.textMuted, marginTop: 12, textAlign: 'center' }]}>
                {activeSport === 'All sport'
                  ? tx('No public teams match your search yet.', 'तपाईंको खसलाई मिल्ने कुनै सार्वजनिक टिम अहिलेसम्म छैन।')
                  : tx(`No public ${activeSport} teams match your search yet.`, `तपाईंको खसलाई मिल्ने कुनै सार्वजनिक ${activeSport} टिम अहिलेसम्म छैन।`)}
              </Text>
            </View>
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  pageTitle: { fontSize: 20, fontWeight: 'bold' },
  content: { padding: 16, paddingBottom: 110 },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  offlineText: { fontSize: 12, fontWeight: '600' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    marginBottom: 12,
    minHeight: 42,
  },
  searchInput: { flex: 1, fontSize: 13.5, paddingVertical: 8 },
  clearBtn: { marginLeft: -6 },
  quickActions: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  quickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
    minHeight: 44,
  },
  quickText: { fontSize: 12, fontWeight: '600' },
  errorText: { fontSize: 13, textAlign: 'center' },
  teamGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  teamGridMulti: { justifyContent: 'space-between' },
  columnWrapper: { gap: 10 },
  gridItem: { maxWidth: '100%' },
  ratingText: { fontSize: 11 },
  emptyText: { fontSize: 13 },
});
