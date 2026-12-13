import React, { useCallback, useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { isValidCoordinates } from '@/lib/ground-location';
import { useThemeColors } from '@/theme/theme-context';
import { Avatar, Button, Card, EmptyState, Screen } from '@/components/ui';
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
        sportRow: { flexDirection: 'row', gap: 8, paddingBottom: 10 },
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
      'Delete team?',
      `"${team.name}" will be removed permanently. Teams with active matches cannot be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusyId(team.id);
              const { error } = await supabase.rpc('delete_team', { p_team_id: team.id });
              setBusyId('');
              if (error) {
                Alert.alert('Could not delete team', friendlyError(error));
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
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Manage Teams</Text>
      </View>
      <Text style={[styles.district, { color: colors.textMuted, marginTop: 0 }]}>{filteredTeams.length} active</Text>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={styles.blockedTitle}>Platform admins only</Text>
          <Text style={styles.blockedText}>Managing teams across the platform requires administrator privileges.</Text>
          <Button label="Go Back" variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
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
            placeholder="Search team name, area, or ground..."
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
          <TouchableOpacity
            style={[styles.chip, selectedSport === 'all' && styles.chipActive]}
            onPress={() => setSelectedSport('all')}
          >
            <Text style={[styles.chipText, selectedSport === 'all' && styles.chipTextActive]}>All Sports</Text>
          </TouchableOpacity>
          {sports.map((s) => (
            <TouchableOpacity
              key={s.id}
              style={[styles.chip, selectedSport === s.id && styles.chipActive]}
              onPress={() => setSelectedSport(s.id)}
            >
              <Text style={[styles.chipText, selectedSport === s.id && styles.chipTextActive]}>{s.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>{errorMsg}</Text>
            <Button
              label="Try Again"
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
                Deleting is limited to teams you run; other teams can still be edited.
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
                        {[sportName(sports, t.sport_id), t.skill, t.home_area].filter(Boolean).join(' · ')}
                      </Text>
                      {t.home_ground ? (
                        <Text style={[styles.district, { color: colors.textMuted }]} numberOfLines={1}>
                          Ground: {t.home_ground}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.actions}>
                    <Button
                      label="View"
                      variant="outline"
                      size="sm"
                      onPress={() => navigation.navigate('TeamProfileDetail', { id: t.id })}
                    />
                    <Button
                      label="Edit"
                      variant="soft"
                      size="sm"
                      onPress={() => navigation.navigate('ManageTeamDetails', { id: t.id })}
                    />
                    {t.home_ground || hasCoords ? (
                      <Button
                        label="Track Ground"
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
                                  groundName: t.home_ground || `${t.name} Ground`,
                                  ...(t.home_area ? { areaLabel: t.home_area } : {}),
                                }
                              : { mode: 'grounds', track: '1', ...(t.home_ground ? { groundName: t.home_ground } : {}) },
                          })
                        }
                      />
                    ) : null}
                    {deletableIds.has(t.id) ? (
                      <Button
                        label={busyId === t.id ? '…' : 'Delete'}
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
          <EmptyState emoji="🛡️" title="No matching teams" subtitle="Adjust your search or sport filter." />
        )}
      </ScrollView>
    </Screen>
  );
}
