import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAuthSession } from '@/lib/auth-session';
import { useLanguage } from '@/lib/i18n';
import { radii } from '@/theme/colors';
import { Screen, Button, Avatar, ErrorState } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

/**
 * First onboarding step: pick the sport you play.
 * Persists via `save_profile` RPC while preserving any existing `player_sports`.
 */
type Sport = { id: number; name: string; slug?: string };
type ExistingSport = { sport_id: number; skill: string; position: string | null };

export default function SportsSelectScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
    title: { fontSize: 20, fontWeight: 'bold' },
    subtitle: { fontSize: 12, marginTop: 2 },
    scroll: { flex: 1, paddingHorizontal: 16 },
    sportCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radii.md, borderWidth: 1, marginBottom: 10, backgroundColor: colors.surface },
    info: { flex: 1 },
    name: { fontSize: 14, fontWeight: 'bold' },
    footer: { padding: 16, borderTopWidth: 1, borderTopColor: colors.border },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 24 },
    error: { color: colors.danger, fontSize: 12, marginBottom: 10, textAlign: 'center' },
  }), [colors]);

  const router = useRouter();
  const { session } = useAuthSession();
  const [sports, setSports] = useState<Sport[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadSportsList = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg('');
    if (!isSupabaseConfigured) {
      setSports([]);
      setErrorMsg(tx('Sports are temporarily unavailable.', 'खेलहरू अस्थायी रूपमा उपलब्ध छैनन्।'));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const [{ data, error }, { data: sessionData }] = await Promise.all([
        supabase.rpc('list_sports'),
        supabase.auth.getSession(),
      ]);
      if (error) throw error;
      setSports((data ?? []) as Sport[]);
      const uid = sessionData.session?.user?.id;
      if (uid) {
        const { data: existingSports } = await supabase
          .from('player_sports')
          .select('sport_id')
          .eq('user_id', uid)
          .limit(1);
        if (existingSports?.[0]?.sport_id) {
          setSelected((prev) => prev ?? Number(existingSports[0].sport_id));
        }
      }
    } catch (error) {
      setErrorMsg(friendlyError(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void loadSportsList(false);
  }, [loadSportsList]));

  const handleContinue = async () => {
    if (!session?.user || !selected || saving) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const [{ data: profile, error: profileError }, { data: existing, error: existingError }] = await Promise.all([
        supabase.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle(),
        supabase.from('player_sports').select('sport_id, skill, position').eq('user_id', session.user.id),
      ]);
      if (profileError) throw profileError;
      if (existingError) throw existingError;
      const existingRows = (existing ?? []) as ExistingSport[];
      const alreadyHasSelected = existingRows.some((row) => Number(row.sport_id) === selected);
      if (!alreadyHasSelected) {
        const name = (profile?.display_name ?? '').trim();
        const metaName = typeof session.user.user_metadata?.display_name === 'string'
          ? session.user.user_metadata.display_name.trim()
          : '';
        const phoneFallback = session.user.phone ? `Player ${session.user.phone.slice(-4)}` : '';
        const fallback = metaName || (session.user.email?.split('@')[0] ?? '') || phoneFallback || 'NSL Player';
        const displayName = (name.length >= 2 ? name : fallback).slice(0, 40);
        if (displayName.length < 2) throw new Error(tx('Add your name in your profile first.', 'पहिले आफ्नो प्रोफाइलमा नाम थप्नुहोस्।'));
        const nextSports = [
          ...existingRows.slice(0, 4).map((r) => ({
            sport_id: Number(r.sport_id),
            skill: r.skill || 'beginner',
            ...(r.position ? { position: r.position } : {}),
          })),
          { sport_id: selected, skill: 'beginner' },
        ];
        const { error } = await supabase.rpc('save_profile', {
          p_display_name: displayName,
          p_sports: nextSports,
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
    <Screen header={
      <View style={styles.header}>
        {router.canGoBack() ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>{tx('Select Your Sport', 'आफ्नो खेल छान्नुहोस्')}</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{tx('Choose what you play', 'तपाईंले खेल्ने खेल छान्नुहोस्')}</Text>
        </View>
      </View>
    }>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadSportsList(true)} tintColor={colors.accent} />}
      >
        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg && sports.length === 0 ? (
          <ErrorState title={tx('Could not load sports', 'खेलहरू लोड गर्न सकिएन')} message={errorMsg} onRetry={() => void loadSportsList(false)} />
        ) : sports.length === 0 ? (
          <Text style={styles.empty}>{tx('No sports available yet.', 'अहिलेसम्म कुनै खेल उपलब्ध छैन।')}</Text>
        ) : (
          sports.map((sport) => {
            const isSelected = selected === sport.id;
            return (
              <TouchableOpacity
                key={sport.id}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={[styles.sportCard, { borderColor: isSelected ? colors.primary : colors.border }]}
                onPress={() => setSelected(sport.id)}
              >
                <Avatar name={sport.name} size="md" sport />
                <View style={styles.info}>
                  <Text style={[styles.name, { color: colors.text }]}>{sport.name}</Text>
                </View>
                {isSelected ? <Ionicons name="checkmark-circle" size={20} color={colors.primary} /> : null}
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
      <View style={styles.footer}>
        {errorMsg && sports.length > 0 ? <Text style={styles.error}>{errorMsg}</Text> : null}
        <Button
          label={saving ? tx('Saving…', 'सुरक्षित गर्दै…') : tx('Continue', 'जारी राख्नुहोस्')}
          variant="primary"
          size="sm"
          disabled={!selected || saving}
          onPress={() => void handleContinue()}
        />
        <TouchableOpacity
          style={{ marginTop: 10, alignItems: 'center', paddingVertical: 8 }}
          onPress={() => router.replace('/locationselectscreen')}
        >
          <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>
            {tx('Skip (I am a fan, spectator, or reviewer)', 'छोड्नुहोस् (म प्रशंसक, दर्शक वा समीक्षक हुँ)')}
          </Text>
        </TouchableOpacity>
      </View>
    </Screen>
  );
}

