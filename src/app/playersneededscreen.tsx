import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  TextInput,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { screenColumn } from '@/lib/responsive';
import { useRealtimeOpenSpots, type StoredOpenSpot } from '@/lib/realtime-service';
import { useSports, sportName } from '@/lib/sports';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useToast } from '@/components/ui';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';

type RecruitmentItem = {
  id: string;
  team_id: string;
  teamName: string;
  sport: string;
  title: string;
  positions: string[];
  min_skill: string;
  area: string | null;
  homeGround: string | null;
  homeLat: number | null;
  homeLng: number | null;
  description: string | null;
};

export default function PlayersNeededScreen() {
  const colors = useThemeColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: 8,
          gap: 8,
        },
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
        backBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
        headerTitle: commonStyles.headerTitle,
        headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        mapBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 16,
          gap: 4,
        },
        mapBtnText: { color: colors.accent, fontWeight: '700', fontSize: 12 },
        postBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.accent,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 16,
          gap: 4,
        },
        postBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 12 },
        content: { padding: 16, paddingTop: 4, paddingBottom: 24 },
        subTitle: { color: colors.textMuted, fontSize: 12, marginBottom: 12 },
        searchBox: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          minHeight: 42,
          marginBottom: 12,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 13.5, paddingVertical: 8 },
        tabContainer: {
          flexDirection: 'row',
          backgroundColor: colors.surface,
          borderRadius: 8,
          padding: 4,
          marginBottom: 14,
        },
        tabButton: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
        activeTabButton: { backgroundColor: colors.accent },
        tabText: { color: colors.textMuted, fontWeight: '600', fontSize: 12 },
        activeTabText: { color: colors.onPrimary },
        chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
        chip: { backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16 },
        activeChip: { backgroundColor: colors.accentGreen },
        chipText: { color: colors.textSecondary, fontSize: 12 },
        activeChipText: { color: colors.text, fontWeight: 'bold' },
        card: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 14,
          marginBottom: 12,
          borderWidth: 1,
          borderColor: colors.border,
        },
        cardHeader: { flexDirection: 'row', alignItems: 'center' },
        avatar: {
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: colors.surfaceAlt,
          justifyContent: 'center',
          alignItems: 'center',
        },
        avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 12 },
        teamName: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
        teamSub: { color: colors.textMuted, fontSize: 11 },
        spotsBadge: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
        spotsBadgeText: { color: colors.accent, fontWeight: 'bold', fontSize: 11 },
        needText: { color: colors.accent, fontSize: 12, fontWeight: '600', marginTop: 10 },
        matchTime: { color: colors.textSecondary, fontSize: 11.5, marginTop: 4 },
        notesText: { color: colors.textMuted, fontSize: 11.5, marginTop: 4, fontStyle: 'italic' },
        actionBtn: {
          backgroundColor: colors.accent,
          paddingVertical: 10,
          borderRadius: 6,
          alignItems: 'center',
          marginTop: 12,
        },
        actionBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 13 },
        emptyState: { alignItems: 'center', paddingVertical: 44, gap: 8 },
        emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
        errorState: { alignItems: 'center', paddingVertical: 44, gap: 12 },
        errorText: { color: colors.danger, fontSize: 13, textAlign: 'center', paddingHorizontal: 24 },
        retryBtn: { backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
        retryBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 13 },
        loadingState: { alignItems: 'center', paddingVertical: 60 },
        headerSection: { paddingHorizontal: 4, paddingTop: 4 },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const [activeTab, setActiveTab] = useState<'Team recruitment' | 'Match spots'>('Team recruitment');
  const [sport, setSport] = useState('All');
  const [search, setSearch] = useState('');
  const { sports } = useSports();

  const { spots, loading: loadingSpots, error, refresh } = useRealtimeOpenSpots();
  const [recruitments, setRecruitments] = useState<RecruitmentItem[]>([]);
  const [loadingRecruitments, setLoadingRecruitments] = useState(true);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const isLoading = activeTab === 'Match spots' ? loadingSpots : isSupabaseConfigured && loadingRecruitments;

  const loadRecruitments = useCallback(async (): Promise<RecruitmentItem[] | null> => {
    if (!isSupabaseConfigured) return null;
    const { data } = await supabase
      .from('team_recruitments')
      .select(
        'id, team_id, sport_id, title, positions, min_skill, area, description, team:teams(name, home_ground, home_lat, home_lng, home_area)',
      )
      .eq('status', 'open')
      .order('created_at', { ascending: false })
      .limit(50);
    if (!data) return null;
    return data.map((row: any) => {
      const teamObj = Array.isArray(row.team) ? row.team[0] : row.team;
      return {
        id: row.id,
        team_id: row.team_id,
        teamName: teamObj?.name ?? 'Team',
        sport: sportName(sports, row.sport_id),
        title: row.title,
        positions: row.positions ?? [],
        min_skill: row.min_skill ?? 'any',
        area: row.area ?? teamObj?.home_area ?? null,
        homeGround: teamObj?.home_ground ?? null,
        homeLat: teamObj?.home_lat != null ? Number(teamObj.home_lat) : null,
        homeLng: teamObj?.home_lng != null ? Number(teamObj.home_lng) : null,
        description: row.description ?? null,
      };
    });
  }, [sports]);

  useEffect(() => {
    let active = true;
    void loadRecruitments()
      .then((items) => {
        if (!active) return;
        if (items) setRecruitments(items);
        setLoadingRecruitments(false);
      })
      .catch(() => {
        if (active) setLoadingRecruitments(false);
      });
    return () => {
      active = false;
    };
  }, [loadRecruitments]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [, items] = await Promise.all([refresh(), loadRecruitments()]);
      if (items) setRecruitments(items);
    } finally {
      setRefreshing(false);
    }
  }, [refresh, loadRecruitments]);

  const handleApplyRecruitment = async (item: RecruitmentItem) => {
    if (applyingId) return;
    setApplyingId(item.id);
    const { error: applyErr } = await supabase.rpc('apply_to_recruitment', {
      p_recruitment_id: item.id,
      p_message: null,
    });
    setApplyingId(null);
    if (applyErr) {
      Alert.alert('Could not apply', friendlyError(applyErr));
      return;
    }
    toast.success(`Application sent to ${item.teamName}!`, 'Applied');
  };

  const filteredSpots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return spots.filter((s) => {
      if (sport !== 'All' && s.sport.toLowerCase() !== sport.toLowerCase()) return false;
      if (q) {
        const hay = `${s.teamName} ${s.venue} ${s.positions.join(' ')} ${s.level}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [spots, sport, search]);

  const filteredRecruitments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recruitments.filter((r) => {
      if (sport !== 'All' && r.sport.toLowerCase() !== sport.toLowerCase()) return false;
      if (q) {
        const hay = `${r.teamName} ${r.title} ${r.area ?? ''} ${r.homeGround ?? ''} ${r.positions.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recruitments, sport, search]);

  const renderSpotCard = ({ item }: { item: StoredOpenSpot }) => (
    <View key={item.id} style={styles.card}>
      <TouchableOpacity
        style={styles.cardHeader}
        disabled={!item.teamId}
        onPress={() => {
          if (item.teamId) navigation.navigate('TeamProfileDetail', { id: item.teamId });
        }}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {item.teamName
              .split(' ')
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.teamName}>{item.teamName}</Text>
          <Text style={styles.teamSub}>
            {item.sport} · {item.level}
          </Text>
        </View>
        <View style={styles.spotsBadge}>
          <Text style={styles.spotsBadgeText}>
            {item.spots} spot{item.spots > 1 ? 's' : ''}
          </Text>
        </View>
      </TouchableOpacity>

      <Text style={styles.needText}>
        Needs {item.spots} player{item.spots > 1 ? 's' : ''} ·{' '}
        {item.positions.length ? item.positions.join(', ') : 'Any position'}
      </Text>
      <Text style={styles.matchTime}>
        {item.date} · {item.venue}
      </Text>
      {item.notes ? <Text style={styles.notesText}>{item.notes}</Text> : null}

      <GroundLocationActions
        groundName={item.venue}
        lat={item.lat}
        lng={item.lng}
        userLocation={userLocation}
        compact
        hideTitle
      />

      <TouchableOpacity
        style={styles.actionBtn}
        onPress={() => navigation.navigate('AskToPlay', { spotId: item.id })}
        accessibilityRole="button"
        accessibilityLabel={`Ask to play for ${item.teamName}`}
      >
        <Text style={styles.actionBtnText}>Ask to play</Text>
      </TouchableOpacity>
    </View>
  );

  const renderRecruitmentCard = ({ item }: { item: RecruitmentItem }) => (
    <View key={item.id} style={styles.card}>
      <TouchableOpacity
        style={styles.cardHeader}
        onPress={() => navigation.navigate('TeamProfileDetail', { id: item.team_id })}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {item.teamName
              .split(' ')
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.teamName}>{item.teamName}</Text>
          <Text style={styles.teamSub}>
            {item.sport} · {item.min_skill === 'any' ? 'Any level' : item.min_skill}
            {item.area ? ` · ${item.area}` : ''}
          </Text>
        </View>
        <View style={styles.spotsBadge}>
          <Text style={styles.spotsBadgeText}>Recruiting</Text>
        </View>
      </TouchableOpacity>
      <Text style={styles.needText}>{item.title}</Text>
      {item.positions.length ? <Text style={styles.matchTime}>Positions: {item.positions.join(', ')}</Text> : null}
      {item.description ? <Text style={styles.notesText}>{item.description}</Text> : null}

      {item.homeGround || (item.homeLat != null && item.homeLng != null) ? (
        <GroundLocationActions
          groundName={item.homeGround || `${item.teamName} Ground`}
          areaLabel={item.area}
          lat={item.homeLat}
          lng={item.homeLng}
          userLocation={userLocation}
          compact
        />
      ) : null}

      <TouchableOpacity
        style={[styles.actionBtn, applyingId === item.id && { opacity: 0.65 }]}
        disabled={applyingId === item.id}
        onPress={() => void handleApplyRecruitment(item)}
        accessibilityRole="button"
      >
        <Text style={styles.actionBtnText}>{applyingId === item.id ? 'Applying…' : 'Apply to join team'}</Text>
      </TouchableOpacity>
    </View>
  );

  const ListHeaderComponent = () => (
    <View style={styles.headerSection}>
      <Text style={styles.subTitle}>Find teams recruiting squad members or looking for match players.</Text>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Filter by team, position, area, or ground..."
          placeholderTextColor={colors.textPlaceholder}
        />
        {search.length > 0 ? (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={17} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.tabContainer}>
        {(['Team recruitment', 'Match spots'] as const).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tabButton, activeTab === tab && styles.activeTabButton]}
            onPress={() => setActiveTab(tab)}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === tab }}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.chipRow}>
        {['All', ...sports.map((item) => item.name)].map((s) => (
          <TouchableOpacity
            key={s}
            style={[styles.chip, sport === s && styles.activeChip]}
            onPress={() => setSport(s)}
            accessibilityRole="button"
            accessibilityState={{ selected: sport === s }}
          >
            <Text style={[styles.chipText, sport === s && styles.activeChipText]}>{s}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const ListEmptyComponent = () => {
    if (isLoading) {
      return (
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.emptyText}>Loading open spots...</Text>
        </View>
      );
    }

    if (error && activeTab === 'Match spots') {
      return (
        <View style={styles.errorState}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => void refresh()}>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.emptyState}>
        <Ionicons name="people-outline" size={48} color={colors.textPlaceholder} />
        <Text style={styles.emptyText}>No open spots match these filters.</Text>
      </View>
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Players needed</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.mapBtn}
            onPress={() => navigation.navigate('MapView', { mode: 'grounds' })}
          >
            <Ionicons name="navigate-outline" size={14} color={colors.accent} />
            <Text style={styles.mapBtnText}>Map</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Post open spots"
            style={styles.postBtn}
            onPress={() => navigation.navigate('PostOpenSpots')}
          >
            <Ionicons name="add" size={16} color={colors.onPrimary} />
            <Text style={styles.postBtnText}>Post spot</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={(activeTab === 'Team recruitment' ? filteredRecruitments : filteredSpots) as any[]}
        renderItem={(info) =>
          activeTab === 'Team recruitment' ? renderRecruitmentCard(info as any) : renderSpotCard(info as any)
        }
        keyExtractor={(item: any) => item.id}
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        ListHeaderComponent={ListHeaderComponent}
        ListEmptyComponent={ListEmptyComponent}
        initialNumToRender={10}
        maxToRenderPerBatch={5}
        windowSize={5}
      />
    </SafeAreaView>
  );
}
