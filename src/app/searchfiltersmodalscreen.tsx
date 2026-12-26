import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ScrollView,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn } from '@/lib/responsive';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { selectGroundsWithPricing, type GroundPricingFields } from '@/lib/ground-pricing';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { friendlyError } from '@/lib/errors';
import { Avatar, Button, EmptyState, ErrorState, Input, ListRow, Screen, ScreenHeader } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';

type SearchCategory = 'all' | 'players' | 'teams' | 'matches' | 'grounds';

type PlayerResult = { id: string; display_name: string; avatar_path?: string | null; avatar_url?: string | null };
type TeamResult = { id: string; name: string; home_area?: string | null; logo_path?: string | null; logo_url?: string | null };
type MatchResult = { id: string; title: string; sport?: string | null; status?: string | null };
type GroundResult = GroundPricingFields & { id: string; name: string; area_label?: string | null; lat?: number | null; lng?: number | null; verified?: boolean };

export default function SearchFiltersModalScreen() {
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const catLabel = (cat: SearchCategory) =>
    tx(
      cat.charAt(0).toUpperCase() + cat.slice(1),
      cat === 'all' ? 'सबै' : cat === 'players' ? 'खेलाडी' : cat === 'teams' ? 'टोली' : cat === 'matches' ? 'खेल' : 'मैदान',
    );
  const colors = useThemeColors();
  const navigation = useAppNavigation();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchCategory>('all');
  const [loading, setLoading] = useState(false);

  const [players, setPlayers] = useState<PlayerResult[]>([]);
  const [teams, setTeams] = useState<TeamResult[]>([]);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [grounds, setGrounds] = useState<GroundResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const { location: userLocation } = useLiveUserLocation(false);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        },
        closeBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
        headerTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },
        content: { flex: 1, padding: 16 },
        searchBox: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface,
          borderRadius: 12,
          paddingHorizontal: 14,
          marginBottom: 14,
          minHeight: 48,
          borderWidth: 1,
          borderColor: colors.border,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
        categoriesRow: {
          flexDirection: 'row',
          gap: 8,
          marginBottom: 16,
        },
        catChip: {
          backgroundColor: colors.surface,
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: colors.border,
        },
        catChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
        catText: { color: colors.textSecondary, fontSize: 13, fontWeight: '500' },
        catTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
        sectionTitle: {
          color: colors.primary,
          fontSize: 13,
          fontWeight: 'bold',
          textTransform: 'uppercase',
          letterSpacing: 0.8,
          marginTop: 16,
          marginBottom: 8,
        },
        card: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: colors.surface,
          padding: 12,
          borderRadius: 12,
          marginBottom: 8,
          borderWidth: 1,
          borderColor: colors.border,
        },
        cardTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
        cardSubtitle: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
        iconCircle: {
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: colors.surfaceNeutral,
          alignItems: 'center',
          justifyContent: 'center',
        },
      }),
    [colors]
  );

  const executeSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setPlayers([]);
      setTeams([]);
      setMatches([]);
      setGrounds([]);
      setSearchError(null);
      return;
    }

    setLoading(true);
    setSearchError(null);
    try {
      // Escape SQL ILIKE wildcards so user input is matched literally.
      const escaped = trimmed.replace(/[\\%_]/g, '\\$&');
      const sanitized = `%${escaped}%`;

      const [pRes, tRes, mRes, gRows] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, display_name, avatar_path')
          .ilike('display_name', sanitized)
          .limit(8),
        supabase
          .from('teams')
          .select('id, name, home_area, logo_path')
          .ilike('name', sanitized)
          .limit(8),
        // The challenges table has no title/sport columns; the previous query
        // always failed and the match section silently stayed empty. Search the
        // venue label and embed the sport name instead.
        supabase
          .from('challenges')
          .select('id, ground_name, status, sports(name)')
          .ilike('ground_name', sanitized)
          .limit(8),
        selectGroundsWithPricing<GroundResult>({
          search: trimmed,
          limit: 8,
          orderByVerifiedAsc: false,
        }).catch(() => [] as GroundResult[]),
      ]);

      const firstError = pRes.error ?? tRes.error ?? mRes.error;
      if (firstError) setSearchError(friendlyError(firstError));

      const resolvedPlayers = await Promise.all(
        (pRes.data || []).map(async (p) => ({
          ...p,
          avatar_url: p.avatar_path ? await getImageUrl('avatars', p.avatar_path).catch(() => null) : null,
        })),
      );
      const resolvedTeams = await Promise.all(
        (tRes.data || []).map(async (t) => ({
          ...t,
          logo_url: t.logo_path ? await getImageUrl('team-logos', t.logo_path).catch(() => null) : null,
        })),
      );

      setPlayers(resolvedPlayers);
      setTeams(resolvedTeams);
      setMatches(((mRes.data ?? []) as {
        id: string;
        ground_name: string;
        status: string | null;
        sports: { name: string } | { name: string }[] | null;
      }[]).map((row) => ({
        id: row.id,
        title: row.ground_name,
        sport: (Array.isArray(row.sports) ? row.sports[0]?.name : row.sports?.name) ?? null,
        status: row.status,
      })));
      setGrounds(gRows);
    } catch (err) {
      setSearchError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced search trigger
  useEffect(() => {
    const timer = setTimeout(() => {
      void executeSearch(query);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, executeSearch]);

  const totalResults =
    (category === 'all' || category === 'players' ? players.length : 0) +
    (category === 'all' || category === 'teams' ? teams.length : 0) +
    (category === 'all' || category === 'matches' ? matches.length : 0) +
    (category === 'all' || category === 'grounds' ? grounds.length : 0);

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={tx('Global Search', 'व्यापक खोज')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="close"
              accessibilityLabel={tx('Close search', 'खोज बन्द गर्नुहोस्')}
              onPress={() => navigation.goBack()}
            />
          }
        />
      }
    >
      <View style={[styles.content, formColumn]}>
        <Input
          placeholder={tx('Search players, teams, matches, venues...', 'खेलाडी, टोली, खेल, मैदान खोल्नुहोस्...')}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          autoCapitalize="none"
          leftIcon="search"
          rightIcon={query.length > 0 ? 'close-circle' : undefined}
          onRightIconPress={() => setQuery('')}
          rightIconAccessibilityLabel="Clear search"
        />

        {/* Category Pills */}
        <View style={styles.categoriesRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {(['all', 'players', 'teams', 'matches', 'grounds'] as const).map((cat) => (
              <TouchableOpacity
                key={cat}
                accessibilityRole="button"
                accessibilityState={{ selected: category === cat }}
                style={[styles.catChip, category === cat && styles.catChipActive, { marginRight: 8 }]}
                onPress={() => setCategory(cat)}
              >
                <Text style={[styles.catText, category === cat && styles.catTextActive]}>
                  {catLabel(cat)}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Results List */}
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
          {loading ? (
            <ListSkeleton rows={4} />
          ) : searchError ? (
            <ErrorState
              title={tx('Search failed', 'खोज असफल')}
              message={searchError}
              onRetry={() => void executeSearch(query)}
            />
          ) : query.trim() && totalResults === 0 ? (
            <EmptyState
              emoji="🔍"
              title={tx('No results found', 'कुनै परिणाम भेटिएन')}
              subtitle={tx(`We couldn't find anything matching "${query}". Try another keyword.`, `"${query}" सँग मिल्ने केही भेटिएन। अर्को शब्द प्रयास गर्नुहोस्।`)}
            />
          ) : !query.trim() ? (
            <EmptyState
              emoji="⚡"
              title={tx('Search Nepal Sport League', 'नेपाल स्पोर्ट लिग खोज्नुहोस्')}
              subtitle={tx('Quickly discover athletes, clubs, active challenges, and turf grounds across Nepal.', 'नेपालभरका खेलाडी, क्लब, सक्रिय चुनौती र टर्फ मैदानहरू छिटो पत्ता लगाउनुहोस्।')}
            />
          ) : (
            <>
              {/* Players Section */}
              {(category === 'all' || category === 'players') && players.length > 0 && (
                <View>
                  <Text style={styles.sectionTitle}>{tx('Players', 'खेलाडी')} ({players.length})</Text>
                  {players.map((p) => (
                    <ListRow
                      key={p.id}
                      avatar={<Avatar name={p.display_name} imageUrl={p.avatar_url} size="md" />}
                      title={p.display_name}
                      subtitle={tx('Player Profile', 'खेलाडी प्रोफाइल')}
                      onPress={() => navigation.navigate('SinglePlayerProfile', { id: p.id })}
                    />
                  ))}
                </View>
              )}

              {/* Teams Section */}
              {(category === 'all' || category === 'teams') && teams.length > 0 && (
                <View>
                  <Text style={styles.sectionTitle}>{tx('Teams', 'टोली')} ({teams.length})</Text>
                  {teams.map((t) => (
                    <ListRow
                      key={t.id}
                      avatar={<Avatar name={t.name} imageUrl={t.logo_url} size="md" sport />}
                      title={t.name}
                      subtitle={t.home_area || tx('Nepal', 'नेपाल')}
                      onPress={() => navigation.navigate('TeamProfileDetail', { id: t.id })}
                    />
                  ))}
                </View>
              )}

              {/* Matches / Challenges Section */}
              {(category === 'all' || category === 'matches') && matches.length > 0 && (
                <View>
                  <Text style={styles.sectionTitle}>{tx('Matches & Challenges', 'खेल र चुनौती')} ({matches.length})</Text>
                  {matches.map((m) => (
                    <ListRow
                      key={m.id}
                      avatar={<View style={styles.iconCircle}><Ionicons name="football" size={20} color={colors.accent} /></View>}
                      title={m.title}
                      subtitle={`${m.sport ? `${m.sport} • ` : ''}${m.status || tx('Open', 'खुला')}`}
                      onPress={() => navigation.navigate('ChallengeDetail', { id: m.id })}
                    />
                  ))}
                </View>
              )}

              {/* Grounds / Venues Section */}
              {(category === 'all' || category === 'grounds') && grounds.length > 0 && (
                <View>
                  <Text style={styles.sectionTitle}>{tx('Grounds & Venues', 'मैदान र स्थलहरू')} ({grounds.length})</Text>
                  {grounds.map((g) => (
                    <View key={g.id} style={[styles.card, { flexDirection: 'column', alignItems: 'stretch' }]}>
                      <TouchableOpacity
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
                        onPress={() => navigation.navigate('BookGround', { id: g.id })}
                      >
                        <View style={styles.iconCircle}>
                          <Ionicons name="location" size={20} color={colors.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle}>{g.name}</Text>
                          <Text style={styles.cardSubtitle}>{g.area_label || tx('Sports Ground', 'खेल मैदान')}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                      </TouchableOpacity>
                      <GroundLocationActions
                        compact
                        hideTitle
                        groundId={g.id}
                        groundName={g.name}
                        areaLabel={g.area_label}
                        lat={g.lat}
                        lng={g.lng}
                        verified={g.verified}
                        pricing={g}
                        userLocation={userLocation}
                      />
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>
      </View>
    </Screen>
  );
}
