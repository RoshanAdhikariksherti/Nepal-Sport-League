import React, { useCallback, useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { isValidCoordinates } from '@/lib/ground-location';
import { useLanguage } from '@/lib/i18n';
import { skillLabel } from '@/lib/skill-label';
import { useThemeColors } from '@/theme/theme-context';
import { Avatar, Button, Card, EmptyState, Screen, Select } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { ListSkeleton } from '@/components/shimmer';

type Team = {
  id: string;
  name: string;
  home_area: string | null;
  home_ground: string | null;
  home_lat: number | null;
  home_lng: number | null;
  sport_id: number;
  status: string;
  skill: string;
};

export default function ManageTeamsScreen() {
  const navigation = useAppNavigation();
  const router = useRouter();
  const colors = useThemeColors();
  const { sports } = useSports();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          paddingHorizontal: 16,
          paddingVertical: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        title: { fontSize: 18, fontWeight: 'bold' },
        container: { flex: 1, paddingHorizontal: 16 },
        searchBox: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          marginBottom: 10,
          minHeight: 42,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 13.5, paddingVertical: 8 },
        sportRow: { flexDirection: 'row', gap: 12, paddingVertical: 2, paddingRight: 4, paddingBottom: 10 },
        dropdownItem: { width: 160, marginBottom: 0 },
        teamCard: { padding: 12, marginBottom: 10, gap: 10 },
        topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        info: { flex: 1 },
        name: { fontSize: 14, fontWeight: 'bold' },
        district: { fontSize: 11.5, marginTop: 2 },
        actions: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
        empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 24 },
        retry: { alignSelf: 'center', marginTop: 12 },
        blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, marginTop: 40 },
        blockedTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
        blockedText: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
      }),
    [colors],
  );

  const adminState = usePlatformAdmin();
  const [teams, setTeams] = useState<Team[]>([]);
  const [deletableIds, setDeletableIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [selectedSport, setSelectedSport] = useState<number | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const fetchAll = useCallback(async (isActive: () => boolean) => {
    if (!isSupabaseConfigured) {
      if (isActive()) {
        setTeams([]);
        setDeletableIds(new Set());
        setErrorMsg('Team management is temporarily unavailable.');
        setLoading(false);
        setRefreshing(false);
      }
      return;
    }
    try {
      const [{ data, error }, { data: owned, error: ownedError }] = await Promise.all([
        supabase
          .from('teams')
          .select('id, name, home_area, home_ground, home_lat, home_lng, sport_id, status, skill')
          .eq('status', 'active')
          .order('name')
          .limit(150),
        supabase.auth.getUser().then(async ({ data: auth }) => {
          if (!auth.user) return { data: [] as { team_id: string }[], error: null };
          return await supabase
            .from('team_members')
            .select('team_id')
            .eq('user_id', auth.user.id)
            .in('role', ['admin', 'captain']);
        }),
      ]);
      if (error) throw error;
      if (ownedError) throw ownedError;
      if (isActive()) {
        setTeams((data ?? []) as Team[]);
        setDeletableIds(new Set(((owned ?? []) as { team_id: string }[]).map((row) => row.team_id)));
        setErrorMsg(null);
      }
    } catch (error) {
      if (isActive()) {
        setTeams([]);
        setDeletableIds(new Set());
        setErrorMsg(friendlyError(error));
      }
    } finally {
      if (isActive()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void reloadKey;
      void fetchAll(() => active);
      return () => {
        active = false;
      };
    }, [fetchAll, reloadKey]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchAll(() => true);
  }, [fetchAll]);

  const filteredTeams = useMemo(() => {
    const q = query.trim().toLowerCase();
    return teams.filter((t) => {
      if (selectedSport !== 'all' && t.sport_id !== selectedSport) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        Boolean(t.home_area?.toLowerCase().includes(q)) ||
        Boolean(t.home_ground?.toLowerCase().includes(q))
      );
    });
  }, [query, selectedSport, teams]);

  const handleDelete = (team: Team) => {
    Alert.alert(
      tx('Delete team?', 'टोली मेटाउने?'),
      tx(
        `"${team.name}" will be removed permanently. Teams with active matches cannot be deleted.`,
        `"${team.name}" स्थायी रूपमा हटाइनेछ। सक्रिय खेल भएका टोलीहरू मेटाउन मिल्दैन।`,
      ),
      [
        { text: tx('Cancel', 'रद्द'), style: 'cancel' },
        {
          text: tx('Delete', 'मेटाउनुहोस्'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusyId(team.id);
              const { error } = await supabase.rpc('delete_team', { p_team_id: team.id });
              setBusyId('');
              if (error) {
                Alert.alert(tx('Could not delete team', 'टोली मेटाउन सकिएन'), friendlyError(error));
                return;
              }
              setTeams((prev) => prev.filter((row) => row.id !== team.id));
            })();
          },
        },
      ],
    );
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>{tx('Manage Teams', 'टोली व्यवस्थापन')}</Text>
      </View>
      <Text style={[styles.district, { color: colors.textMuted, marginTop: 0 }]}>
        {filteredTeams.length} {tx('active', 'सक्रिय')}
      </Text>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>{tx('Platform admins only', 'केवल प्लेटफर्म व्यवस्थापक')}</Text>
          <Text style={styles.blockedText}>
            {tx(
              'Managing teams across the platform requires administrator privileges.',
              'प्लेटफर्मभर टोली व्यवस्थापन गर्न व्यवस्थापक अधिकार आवश्यक छ।',
            )}
          </Text>
          <Button label={tx('Go Back', 'पछाडि')} variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={tx('Search team name, area, or ground...', 'टोली नाम, क्षेत्र वा मैदान खोज्नुहोस्...')}
            placeholderTextColor={colors.textPlaceholder}
            value={query}
            onChangeText={setQuery}
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportRow}>
          <Select
            label={tx('Sport', 'खेल')}
            style={styles.dropdownItem}
            value={String(selectedSport)}
            options={[
              { value: 'all', label: tx('All Sports', 'सबै खेलहरू') },
              ...sports.map((s) => ({ value: String(s.id), label: s.name })),
            ]}
            onChange={(v) => setSelectedSport(v === 'all' ? 'all' : Number(v))}
            placeholder={tx('All Sports', 'सबै खेलहरू')}
            searchable
          />
        </ScrollView>

        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>
              {errorMsg === 'Team management is temporarily unavailable.'
                ? tx('Team management is temporarily unavailable.', 'टोली व्यवस्थापन अस्थायी रूपमा अनुपलब्ध छ।')
                : errorMsg}
            </Text>
            <Button
              label={tx('Try Again', 'फेरि प्रयास')}
              variant="outline"
              size="sm"
              onPress={() => setReloadKey((value) => value + 1)}
              style={styles.retry}
            />
          </View>
        ) : filteredTeams.length > 0 ? (
          <>
            {filteredTeams.some((team) => !deletableIds.has(team.id)) ? (
              <Text style={[styles.district, { color: colors.textMuted, marginBottom: 10 }]}>
                {tx(
                  'Deleting is limited to teams you run; other teams can still be edited.',
                  'मेटाउने तपाईंले चलाउने टोलीमा मात्र सीमित छ; अन्य टोलीहरू सम्पादन गर्न अझै मिल्छ।',
                )}
              </Text>
            ) : null}
            {filteredTeams.map((t) => {
              const hasCoords = isValidCoordinates(
                t.home_lat != null ? Number(t.home_lat) : null,
                t.home_lng != null ? Number(t.home_lng) : null,
              );
              return (
                <Card key={t.id} style={styles.teamCard}>
                  <View style={styles.topRow}>
                    <Avatar name={t.name} size="md" />
                    <View style={styles.info}>
                      <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                        {t.name}
                      </Text>
                      <Text style={[styles.district, { color: colors.textSecondary }]} numberOfLines={1}>
                        {[sportName(sports, t.sport_id), skillLabel(t.skill, language), t.home_area].filter(Boolean).join(' · ')}
                      </Text>
                      {t.home_ground ? (
                        <Text style={[styles.district, { color: colors.textMuted }]} numberOfLines={1}>
                          {tx('Ground', 'मैदान')}: {t.home_ground}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.actions}>
                    <Button
                      label={tx('View', 'हेर्नुहोस्')}
                      variant="outline"
                      size="sm"
                      onPress={() => navigation.navigate('TeamProfileDetail', { id: t.id })}
                    />
                    <Button
                      label={tx('Edit', 'सम्पादन')}
                      variant="soft"
                      size="sm"
                      onPress={() => navigation.navigate('ManageTeamDetails', { id: t.id })}
                    />
                    {t.home_ground || hasCoords ? (
                      <Button
                        label={tx('Track Ground', 'मैदान ट्र्याक')}
                        variant="outline"
                        size="sm"
                        onPress={() =>
                          router.push({
                            pathname: '/mapviewscreen',
                            params: hasCoords
                              ? {
                                  mode: 'grounds',
                                  track: '1',
                                  lat: String(t.home_lat),
                                  lng: String(t.home_lng),
                                  groundName: t.home_ground || tx(`${t.name} Home Ground`, `${t.name} घर मैदान`),
                                  ...(t.home_area ? { areaLabel: t.home_area } : {}),
                                }
                              : { mode: 'grounds', track: '1', ...(t.home_ground ? { groundName: t.home_ground } : {}) },
                          })
                        }
                      />
                    ) : null}
                    {deletableIds.has(t.id) ? (
                      <Button
                        label={busyId === t.id ? '…' : tx('Delete', 'मेटाउनुहोस्')}
                        variant="danger"
                        size="sm"
                        disabled={busyId === t.id}
                        onPress={() => handleDelete(t)}
                      />
                    ) : null}
                  </View>
                </Card>
              );
            })}
          </>
        ) : (
          <EmptyState
            emoji="🛡️"
            title={tx('No matching teams', 'कुनै मिल्ने टोली छैन')}
            subtitle={tx('Adjust your search or sport filter.', 'आफ्नो खोज वा खेल फिल्टर समायोजन गर्नुहोस्।')}
          />
        )}
      </ScrollView>
    </Screen>
  );
}
