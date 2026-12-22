import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { friendlyError } from '@/lib/errors';
import { useAuthSession } from '@/lib/auth-session';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/theme/theme-context';
import { Screen, Button, Avatar, IconButton, VirtualizedList } from '@/components/ui';

/**
 * First onboarding step: pick the sport you play.
 * Persists via `save_profile` RPC while preserving any existing `player_sports`.
 */
type Sport = { id: number; name: string; slug?: string };
type ExistingSport = { sport_id: number; skill: string; position: string | null };

export default function SportsSelectScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const styles = useMemo(() => StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.base, paddingVertical: spacing.md },
    title: { fontSize: fontSize.h2, fontWeight: fontWeight.bold, color: colors.text },
    subtitle: { fontSize: fontSize.note, marginTop: 2, color: colors.textSecondary },
    offline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radii.sm, backgroundColor: colors.warningSoft, marginHorizontal: spacing.base, marginBottom: spacing.md },
    offlineText: { flex: 1, fontSize: fontSize.note, color: colors.warningAccent },
    sportCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, marginBottom: spacing.md, backgroundColor: colors.surface },
    info: { flex: 1 },
    name: { fontSize: fontSize.body, fontWeight: fontWeight.bold, color: colors.text },
    footer: { padding: spacing.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    error: { color: colors.danger, fontSize: fontSize.note, marginBottom: spacing.sm, textAlign: 'center' },
  }), [colors, spacing, radii, fontSize, fontWeight]);

  const router = useRouter();
  const { isOnline } = useNetworkStatus();
  const { session } = useAuthSession();
  const [sports, setSports] = useState<Sport[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadSportsList = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    if (!isSupabaseConfigured) {
      setSports([]);
      setErrorMsg(tx('Sports are temporarily unavailable.', 'खेलहरू अस्थायी रूपमा उपलब्ध छैनन्।'));
      setLoading(false);
      return;
    }
    try {
      const [{ data, error: sportsError }, { data: sessionData }] = await Promise.all([
        cachedRpc<Sport[]>('list_sports'),
        supabase.auth.getSession(),
      ]);
      if (sportsError) throw sportsError;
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
    }
  }, [tx]);

  useFocusEffect(useCallback(() => {
    void loadSportsList();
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

  const renderSport = useCallback(
    (sport: Sport) => {
      const isSelected = selected === sport.id;
      return (
        <Pressable
          onPress={() => setSelected(sport.id)}
          accessibilityRole="button"
          accessibilityLabel={sport.name}
          accessibilityState={{ selected: isSelected }}
          style={({ pressed }) => [
            styles.sportCard,
            { borderColor: isSelected ? colors.primary : colors.border },
            pressed && { opacity: 0.92 },
          ]}
        >
          <Avatar name={sport.name} size="md" sport />
          <View style={styles.info}>
            <Text style={styles.name}>{sport.name}</Text>
          </View>
          {isSelected ? <Ionicons name="checkmark-circle" size={20} color={colors.primary} /> : null}
        </Pressable>
      );
    },
    [selected, styles, colors],
  );

  return (
    <Screen
      scroll={false}
      header={
        <View style={styles.header}>
          {router.canGoBack() ? (
            <IconButton icon="chevron-back" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={() => router.back()} />
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{tx('Select Your Sport', 'आफ्नो खेल छान्नुहोस्')}</Text>
            <Text style={styles.subtitle}>{tx('Choose what you play', 'तपाईंले खेल्ने खेल छान्नुहोस्')}</Text>
          </View>
          <IconButton icon="refresh" accessibilityLabel={tx('Refresh sports', 'खेलहरू रिफ्रेस गर्नुहोस्')} onPress={() => void loadSportsList()} />
        </View>
      }
    >
      {!isOnline && sports.length > 0 && (
        <View style={styles.offline} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={16} color={colors.warningAccent} />
          <Text style={styles.offlineText}>{tx('Offline — showing cached sports.', 'अफलाइन — भण्डारित खेलहरू देखाइँदैछ।')}</Text>
        </View>
      )}
      <VirtualizedList
        style={{ flex: 1, paddingHorizontal: spacing.base }}
        contentContainerStyle={{ paddingTop: spacing.sm }}
        data={sports}
        loading={loading}
        error={errorMsg && sports.length === 0 ? errorMsg : null}
        keyOf={(sport) => String(sport.id)}
        renderItem={renderSport}
        extraData={selected}
        onRetry={() => void loadSportsList()}
        onEndReached={undefined}
        ListEmptyComponent={
          <View style={{ padding: spacing.xl, alignItems: 'center' }}>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center' }}>
              {tx('No sports available yet.', 'अहिलेसम्म कुनै खेल उपलब्ध छैन।')}
            </Text>
          </View>
        }
      />
      <View style={styles.footer}>
        {errorMsg && sports.length > 0 ? <Text style={styles.error}>{errorMsg}</Text> : null}
        <Button
          label={saving ? tx('Saving…', 'सुरक्षित गर्दै…') : tx('Continue', 'जारी राख्नुहोस्')}
          variant="primary"
          size="lg"
          block
          disabled={!selected || saving}
          onPress={() => void handleContinue()}
        />
        <View style={{ marginTop: spacing.md, alignItems: 'center' }}>
          <Button
            label={tx('Skip (I am a fan, spectator, or reviewer)', 'छोड्नुहोस् (म प्रशंसक, दर्शक वा समीक्षक हुँ)')}
            variant="ghost"
            size="md"
            onPress={() => router.replace('/locationselectscreen')}
          />
        </View>
      </View>
    </Screen>
  );
}
