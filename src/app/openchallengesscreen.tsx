import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { sportName, useSports } from '@/lib/sports';
import { radii } from '@/theme/colors';
import { Screen, Button, EmptyState } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

/**
 * Row shape returned by `search_challenges` (see
 * supabase/migrations/20261027000001_guest_browsing.sql). The table columns are
 * intentionally NOT selected directly: the challenge table has no title or
 * expiry column, and guests have no table access at all.
 */
type OpenChallenge = {
  id: string;
  team_id: string;
  team_name: string;
  team_rating_avg: number | null;
  team_played: number | null;
  sport_id: number;
  ground_name: string;
  starts_at: string;
  players_per_side: number;
  skill: string;
  format: string | null;
  notes: string | null;
  distance_km: number | null;
  is_mine: boolean | null;
  my_request_status: string | null;
};

const formatWhen = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time to be confirmed';
  return date.toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function OpenChallengesScreen() {
  const colors = useThemeColors();
  const { sports } = useSports();
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12 },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    challengeCard: { padding: 14, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10 },
    challengeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
    challengeTitle: { flex: 1, fontSize: 15, fontWeight: 'bold' },
    meta: { fontSize: 11, marginTop: 3 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
    footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, gap: 8 },
    badge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.surfaceAlt, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4 },
    badgeText: { fontSize: 10, fontWeight: '700' },
    errorText: { color: colors.danger, textAlign: 'center', paddingVertical: 16 },
    retry: { marginTop: 12, alignSelf: 'center' },
  }), [colors]);

  const router = useRouter();
  const [challenges, setChallenges] = useState<OpenChallenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reloadKey; // nonce: incrementing forces this effect to re-run on retry
    setErrorMsg(null);
    if (!isSupabaseConfigured) {
      setChallenges([]);
      setErrorMsg('Challenges are temporarily unavailable. Please try again later.');
      setLoading(false);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('search_challenges', {
          p_from: new Date().toISOString(),
          p_limit: 30,
          p_offset: 0,
        });
        if (error) throw error;
        if (active) setChallenges((data ?? []) as unknown as OpenChallenge[]);
      } catch (error) {
        if (active) { setChallenges([]); setErrorMsg(friendlyError(error)); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [reloadKey]));

  const open = (id: string) => router.navigate({ pathname: '/challengedetailscreen', params: { id } });

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Open Challenges</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.errorText}>{errorMsg}</Text>
            <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} />
          </View>
        ) : challenges.length > 0 ? (
          challenges.map((c) => (
            <TouchableOpacity
              key={c.id}
              style={styles.challengeCard}
              accessibilityRole="button"
              accessibilityLabel={`Open challenge from ${c.team_name}`}
              onPress={() => open(c.id)}
            >
              <View style={styles.challengeHeader}>
                <Ionicons name="flash-outline" size={20} color={colors.primary} />
                <Text style={[styles.challengeTitle, { color: colors.text }]} numberOfLines={1}>{c.team_name}</Text>
                {c.is_mine ? (
                  <View style={styles.badge}><Text style={[styles.badgeText, { color: colors.accent }]}>YOUR TEAM</Text></View>
                ) : null}
              </View>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {sportName(sports, c.sport_id)} · {c.players_per_side} a side · {c.skill}
              </Text>
              <View style={styles.metaRow}>
                <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
                <Text style={[styles.meta, { color: colors.textMuted, marginTop: 0 }]}>{formatWhen(c.starts_at)}</Text>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={13} color={colors.textMuted} />
                <Text style={[styles.meta, { color: colors.textMuted, marginTop: 0 }]} numberOfLines={1}>
                  {c.ground_name}{c.distance_km == null ? '' : ` · ${Number(c.distance_km).toFixed(1)} km`}
                </Text>
              </View>
              <View style={styles.footer}>
                <Text style={[styles.meta, { color: colors.textSecondary, marginTop: 0 }]}>
                  {c.team_rating_avg == null ? 'New team' : `★ ${Number(c.team_rating_avg).toFixed(1)} · ${c.team_played ?? 0} played`}
                </Text>
                <Button
                  label={c.my_request_status ? `Request ${c.my_request_status}` : 'View challenge'}
                  variant="primary"
                  size="sm"
                  onPress={() => open(c.id)}
                />
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="⚔️" title="No open challenges" subtitle="Be the first to issue a challenge!" />
        )}
      </ScrollView>
    </Screen>
  );
}
