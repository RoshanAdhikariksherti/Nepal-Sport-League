import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAuthSession } from '@/lib/auth-session';
import { radii } from '@/theme/colors';
import { Screen, Button, Avatar } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

/**
 * First onboarding step: pick the sport you play.
 *
 * The screen used to write `profiles.preferred_sport_id`, a column that exists in no
 * migration, and ignored the resulting error — so the choice was never stored. The
 * schema stores a player's sports in `player_sports`, written only through the
 * `save_profile` RPC (20261021000013_app_wiring.sql:12). This screen now calls that
 * RPC with the selected sport as a beginner skill, and only when the player does not
 * already have sports configured (so re-entering onboarding never wipes a profile).
 */
type Sport = { id: number; name: string; slug?: string };

export default function SportsSelectScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12 },
    title: { fontSize: 20, fontWeight: 'bold' },
    subtitle: { fontSize: 12, marginTop: 4 },
    scroll: { flex: 1, paddingHorizontal: 16 },
    sportCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radii.md, borderWidth: 1, marginBottom: 10, backgroundColor: colors.surface },
    info: { flex: 1 },
    name: { fontSize: 14, fontWeight: 'bold' },
    meta: { fontSize: 11, marginTop: 2 },
    footer: { padding: 16, borderTopWidth: 1, borderTopColor: colors.border },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 24 },
    error: { color: colors.danger, fontSize: 12, marginBottom: 10, textAlign: 'center' },
  }), [colors]);

  const router = useRouter();
  const { session } = useAuthSession();
  const [sports, setSports] = useState<Sport[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    if (!isSupabaseConfigured) {
      setSports([]);
      setErrorMsg('Sports are temporarily unavailable.');
      setLoading(false);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const [{ data, error }, { data: sessionData }] = await Promise.all([
          supabase.rpc('list_sports'),
          supabase.auth.getSession(),
        ]);
        if (error) throw error;
        if (active) setSports((data ?? []) as Sport[]);
        const uid = sessionData.session?.user?.id;
        if (uid && active) {
          const { data: existingSports } = await supabase
            .from('player_sports')
            .select('sport_id')
            .eq('user_id', uid)
            .limit(1);
          if (active && existingSports?.[0]?.sport_id) {
            setSelected(Number(existingSports[0].sport_id));
          }
        }
      } catch (error) {
        if (active) setErrorMsg(friendlyError(error));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []));

  const handleContinue = async () => {
    if (!session?.user || !selected || saving) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const [{ data: profile, error: profileError }, { data: existing, error: existingError }] = await Promise.all([
        supabase.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle(),
        supabase.from('player_sports').select('sport_id').eq('user_id', session.user.id).limit(1),
      ]);
      if (profileError) throw profileError;
      if (existingError) throw existingError;
      // Only seed the first sport: save_profile replaces the whole player_sports set.
      if (!existing || existing.length === 0) {
        const name = (profile?.display_name ?? '').trim();
        const metaName = typeof session.user.user_metadata?.display_name === 'string'
          ? session.user.user_metadata.display_name.trim()
          : '';
        const phoneFallback = session.user.phone ? `Player ${session.user.phone.slice(-4)}` : '';
        const fallback = metaName || (session.user.email?.split('@')[0] ?? '') || phoneFallback || 'NSL Player';
        const displayName = (name.length >= 2 ? name : fallback).slice(0, 40);
        if (displayName.length < 2) throw new Error('Add your name in your profile first.');
        const { error } = await supabase.rpc('save_profile', {
          p_display_name: displayName,
          p_sports: [{ sport_id: selected, skill: 'beginner' }],
        });
        if (error) throw error;
      }
      router.replace('/locationselectscreen');
    } catch (error) {
      setErrorMsg(friendlyError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Select Your Sport</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Choose what you play</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : sports.length === 0 ? (
          <Text style={styles.empty}>{errorMsg || 'No sports available yet.'}</Text>
        ) : (
          sports.map((sport) => (
            <TouchableOpacity
              key={sport.id}
              accessibilityRole="button"
              accessibilityState={{ selected: selected === sport.id }}
              style={[styles.sportCard, { borderColor: selected === sport.id ? colors.primary : colors.border }]}
              onPress={() => setSelected(sport.id)}
            >
              <Avatar name={sport.name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{sport.name}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
      <View style={styles.footer}>
        {errorMsg && sports.length > 0 ? <Text style={styles.error}>{errorMsg}</Text> : null}
        <Button
          label={saving ? 'Saving…' : 'Continue'}
          variant="primary"
          size="sm"
          disabled={!selected || saving}
          onPress={handleContinue}
        />
        <TouchableOpacity
          style={{ marginTop: 10, alignItems: 'center', paddingVertical: 8 }}
          onPress={() => router.replace('/locationselectscreen')}
        >
          <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>
            Skip (I am a fan, spectator, or reviewer)
          </Text>
        </TouchableOpacity>
      </View>
    </Screen>
  );
}
