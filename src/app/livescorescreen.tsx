import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, Pressable, StyleSheet, Text, View } from 'react-native';

import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { isSupabaseConfigured } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { useSports, sportName } from '@/lib/sports';
import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import {
  Screen,
  IconButton,
  Input,
  Select,
  VirtualizedList,
  EmptyState,
  StatusPill,
} from '@/components/ui';
import { useLanguage } from '@/lib/i18n';
import { useNetworkStatus } from '@/hooks/use-network-status';

type LiveMatch = {
  match_id: string;
  team_a_name: string;
  team_b_name: string;
  a_primary: number;
  a_secondary: number | null;
  b_primary: number;
  b_secondary: number | null;
  status_text: string | null;
  ground_name: string;
  sport_id: number;
};

export default function LiveScoreScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => (language === 'ne' ? nepali : english), [language]);

  const styles = useMemo(() => StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.base },
    headerCenter: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
    liveDot: { width: 8, height: 8, borderRadius: radii.pill, backgroundColor: colors.danger },
    headerTitle: { color: colors.text, fontSize: fontSize.h2, fontWeight: fontWeight.bold },
    searchRow: { marginBottom: spacing.md },
    offlineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.warningSoft, borderRadius: radii.sm, padding: spacing.md, marginBottom: spacing.md },
    offlineText: { flex: 1, color: colors.warning, fontSize: fontSize.small, fontWeight: fontWeight.bold },
    filterRow: { gap: spacing.sm, paddingBottom: spacing.md },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderLeftWidth: 3,
      borderLeftColor: colors.danger,
      padding: spacing.base,
      marginBottom: spacing.md,
    },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
    liveBadge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    sport: { color: colors.primary, fontSize: fontSize.small, fontWeight: fontWeight.semibold },
    venue: { color: colors.textMuted, fontSize: fontSize.small, flex: 1, textAlign: 'right' },
    scoreRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    teamCol: { flex: 1 },
    teamRight: { alignItems: 'flex-end' },
    teamName: { color: colors.textSecondary, fontSize: fontSize.body, fontWeight: fontWeight.semibold, marginBottom: spacing.xs },
    textRight: { textAlign: 'right' },
    score: { color: colors.text, fontSize: fontSize.display, fontWeight: fontWeight.extrabold },
    vs: { color: colors.textPlaceholder, fontSize: fontSize.body, fontWeight: fontWeight.bold, paddingHorizontal: spacing.xs },
    statusText: { color: colors.textMuted, fontSize: fontSize.small, marginTop: spacing.md, textAlign: 'center' },
  }), [colors, spacing, radii, fontSize, fontWeight]);

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const { location: userLocation } = useLiveUserLocation(true);
  const { isOnline } = useNetworkStatus();
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSport, setSelectedSport] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    if (!isSupabaseConfigured) {
      setMatches([]);
      setError(tx('Live scores are temporarily unavailable.', 'प्रत्यक्ष नतिजा अस्थायी रूपमा अनुपलब्ध छ।'));
      setLoading(false);
      return;
    }
    try {
      const { data, error: rpcError } = await cachedRpc('list_live_matches', { p_limit: 30 }, 8000);
      if (rpcError) throw rpcError;
      setMatches((data ?? []) as LiveMatch[]);
      setError('');
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setLoading(false);
    }
  }, [tx]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  // Focus-gated realtime: pauses on blur/background, releases the shared channel
  // on cleanup. Coalesces bursts into one refetch (debounceMs).
  useRealtimeChannel({
    name: 'live-score-screen',
    table: 'match_live',
    event: '*',
    enabled: isSupabaseConfigured,
    debounceMs: 600,
    onEvent: () => void load(),
  });

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (selectedSport !== 'all' && m.sport_id !== selectedSport) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (
          !m.team_a_name.toLowerCase().includes(q) &&
          !m.team_b_name.toLowerCase().includes(q) &&
          !m.ground_name.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [matches, selectedSport, searchQuery]);

  const formatScore = (primary: number, secondary: number | null) =>
    secondary == null ? String(primary) : `${primary}/${secondary}`;

  const openMatch = useCallback(
    (item: LiveMatch) => navigation.navigate('MatchDetails', { id: item.match_id }),
    [navigation],
  );

  const renderMatch = useCallback(
    (item: LiveMatch) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${tx('View', 'हेर्नुहोस्')} ${item.team_a_name} ${tx('versus', 'विरुद्ध')} ${item.team_b_name}`}
        onPress={() => openMatch(item)}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.95 }]}
      >
        <View style={styles.cardTop}>
          <StatusPill label={tx('LIVE', 'प्रत्यक्ष')} tone="live" />
          <Text style={styles.sport}>{sportName(sports, item.sport_id)}</Text>
          <Text style={styles.venue} numberOfLines={1}>{item.ground_name}</Text>
        </View>
        <View style={styles.scoreRow}>
          <View style={styles.teamCol}>
            <Text style={styles.teamName} numberOfLines={2}>{item.team_a_name}</Text>
            <Text style={styles.score}>{formatScore(item.a_primary, item.a_secondary)}</Text>
          </View>
          <Text style={styles.vs}>{tx('VS', 'VS')}</Text>
          <View style={[styles.teamCol, styles.teamRight]}>
            <Text style={[styles.teamName, styles.textRight]} numberOfLines={2}>{item.team_b_name}</Text>
            <Text style={[styles.score, styles.textRight]}>{formatScore(item.b_primary, item.b_secondary)}</Text>
          </View>
        </View>
        {item.status_text ? <Text style={styles.statusText}>{item.status_text}</Text> : null}

        <GroundLocationActions groundName={item.ground_name} userLocation={userLocation} compact hideTitle />
      </Pressable>
    ),
    [styles, tx, sports, userLocation, openMatch],
  );

  const listHeader = (
    <View>
      {!isOnline ? (
        <View style={styles.offlineRow} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>{tx('You are offline. Showing cached live scores.', 'तपाईं अफलाइन हुनुहुन्छ। भण्डारण गरिएको प्रत्यक्ष नतिजा देखाइरहेका छौं।')}</Text>
        </View>
      ) : null}
      <View style={styles.searchRow}>
        <Input
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={tx('Search live match or venue...', 'प्रत्यक्ष खेल वा मैदान खोज्नुहोस्...')}
          leftIcon="search-outline"
          rightIcon={searchQuery ? 'close-circle' : undefined}
          onRightIconPress={searchQuery ? () => setSearchQuery('') : undefined}
          autoCapitalize="none"
          returnKeyType="search"
        />
      </View>
      {sports.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          <Select
            label={tx('Sport', 'खेल')}
            style={styles.dropdownItem}
            value={String(selectedSport)}
            options={[
              { value: 'all', label: tx('All Sports', 'सबै खेलहरू') },
              ...sports.map((sp) => ({ value: String(sp.id), label: sp.name })),
            ]}
            onChange={(v) => setSelectedSport(v === 'all' ? 'all' : Number(v))}
            placeholder={tx('All Sports', 'सबै खेलहरू')}
            searchable
          />
        </ScrollView>
      ) : null}
    </View>
  );

  const listEmpty = (
    <EmptyState
      emoji="📺"
      title={tx('No live matches', 'कुनै प्रत्यक्ष खेल छैन')}
      subtitle={searchQuery ? tx('No live matches match your filter.', 'तपाईंको फिल्टरसँग मिल्ने कुनै प्रत्यक्ष खेल छैन।') : tx('When matches go live, scores will appear here in real time.', 'खेल प्रत्यक्ष हुँदा स्कोर यहाँ वास्तविक समयमा देखिनेछ।')}
    />
  );

  return (
    <Screen
      scroll={false}
      header={
        <View style={styles.header}>
          <IconButton icon="chevron-back" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack} />
          <View style={styles.headerCenter}>
            <View style={styles.liveDot} accessibilityRole="image" accessibilityLabel={tx('Live', 'प्रत्यक्ष')} />
            <Text style={styles.headerTitle} numberOfLines={2}>{tx('Live scores', 'प्रत्यक्ष नतिजा')}</Text>
          </View>
          <IconButton icon="refresh-outline" accessibilityLabel={tx('Refresh live scores', 'प्रत्यक्ष नतिजा ताजा गर्नुहोस्')} onPress={() => void load()} />
        </View>
      }
    >
      <VirtualizedList
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: spacing.base, paddingBottom: spacing.xxl }}
        data={filteredMatches}
        loading={loading}
        refreshing={loading && matches.length > 0}
        onRefresh={() => void load()}
        refreshTintColor={colors.accent}
        error={error && matches.length === 0 ? error : null}
        onRetry={() => void load()}
        keyOf={(item) => item.match_id}
        renderItem={renderMatch}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
      />
    </Screen>
  );
}
