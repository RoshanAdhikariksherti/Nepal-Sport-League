import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Button,
  Card,
  Chip,
  ChipGroup,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  SectionTitle,
  Screen,
  ScreenHeader,
  Segmented,
  showToast,
  showConfirm,
  useToast,
} from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { queryWithCache } from '@/lib/query-cache';
import { useTheme } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';

type Sport = { id: number; name: string; slug: string };
type SkillLevel = 'beginner' | 'intermediate' | 'pro';
type AvailabilityStatus = 'available' | 'busy' | 'away' | 'injured';

type PlayerSportConfig = {
  sport_id: number;
  skill: SkillLevel;
  position: string;
};

const SKILL_LEVELS: { id: SkillLevel; label: string; ne: string }[] = [
  { id: 'beginner', label: 'Beginner', ne: 'सुरुवाती' },
  { id: 'intermediate', label: 'Intermediate', ne: 'मध्यम' },
  { id: 'pro', label: 'Pro', ne: 'पेशेवर' },
];

const AVAILABILITY_OPTIONS: { id: AvailabilityStatus; en: string; ne: string }[] = [
  { id: 'available', en: 'Available', ne: 'उपलब्ध' },
  { id: 'busy', en: 'Busy', ne: 'व्यस्त' },
  { id: 'away', en: 'Away', ne: 'बाहिर' },
  { id: 'injured', en: 'Injured', ne: 'घाइते' },
];

const WEEK_DAYS: { id: string; en: string; ne: string }[] = [
  { id: 'sun', en: 'Sun', ne: 'आइत' },
  { id: 'mon', en: 'Mon', ne: 'सोम' },
  { id: 'tue', en: 'Tue', ne: 'मङ्गल' },
  { id: 'wed', en: 'Wed', ne: 'बुध' },
  { id: 'thu', en: 'Thu', ne: 'बिही' },
  { id: 'fri', en: 'Fri', ne: 'शुक्र' },
  { id: 'sat', en: 'Sat', ne: 'शनि' },
];

const POSITION_SUGGESTIONS: Record<string, string[]> = {
  cricket: ['Batsman', 'Bowler', 'All-Rounder', 'Wicketkeeper'],
  football: ['Striker', 'Midfielder', 'Defender', 'Goalkeeper', 'Winger'],
  futsal: ['Pivot', 'Flank', 'Fix', 'Goalkeeper'],
  basketball: ['Point Guard', 'Shooting Guard', 'Small Forward', 'Power Forward', 'Center'],
  volleyball: ['Setter', 'Outside Hitter', 'Middle Blocker', 'Libero', 'Opposite'],
};

const SPORTS_CATALOG_KEY = 'sports:catalog';
const MAX_SPORTS = 5;

export default function PlayerProfileScreen() {
  const { colors, fontSize, spacing } = useTheme();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language]
  );
  const toast = useToast();
  const navigation = useAppNavigation();
  const params = useLocalSearchParams<{ mode?: string }>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [sportsCatalog, setSportsCatalog] = useState<Sport[]>([]);
  const [selectedSports, setSelectedSports] = useState<PlayerSportConfig[]>([]);
  const [initialConfig, setInitialConfig] = useState<string>('[]');
  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>('available');
  const [availableDays, setAvailableDays] = useState<string[]>([]);
  const [availabilityNote, setAvailabilityNote] = useState('');
  const [initialAvailability, setInitialAvailability] = useState<string>(
    JSON.stringify({ status: 'available', days: [], note: '' }),
  );

  const styles = useMemo(
    () =>
      StyleSheet.create({
        column: { ...formColumn, width: '100%' },
        bannerRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
        bannerBody: { flex: 1 },
        bannerTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', marginBottom: 2 },
        bannerText: { color: colors.textMuted, fontSize: fontSize.small, lineHeight: 18 },
        sectionHint: { color: colors.textMuted, fontSize: fontSize.small, marginBottom: spacing.md },
        sportCardHeader: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: spacing.sm,
        },
        sportCardTitle: { color: colors.text, fontSize: fontSize.h3, fontWeight: '700', flexShrink: 1 },
        subLabel: {
          color: colors.textSecondary,
          fontSize: fontSize.small,
          fontWeight: '600',
          marginTop: spacing.base,
          marginBottom: spacing.sm,
        },
        skillSegment: { marginBottom: spacing.xs },
        posRow: { marginBottom: spacing.sm },
        saveBtn: { marginTop: spacing.lg },
        deactivateBtn: { marginTop: spacing.base },
      }),
    [colors, fontSize, spacing]
  );

  const loadSportsCatalog = useCallback(
    () =>
      queryWithCache<Sport[]>(SPORTS_CATALOG_KEY, async () => {
        const { data, error } = await supabase.from('sports').select('id, name, slug').order('id');
        if (error) throw error;
        return (data as Sport[] | null) ?? [];
      }),
    []
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void reloadNonce;
      const load = async () => {
        if (!refreshing) setLoading(true);
        setLoadError(null);
        if (!isSupabaseConfigured) {
          if (active) {
            setLoadError(tx('Player profile service is temporarily unavailable.', 'खेलाडी प्रोफाइल सेवा अस्थायी रूपमा अनुपलब्ध छ।'));
            setLoading(false);
            setRefreshing(false);
          }
          return;
        }

        const { data: auth, error: authErr } = await supabase.auth.getUser();
        if (authErr) throw authErr;
        const user = auth.user;
        if (!user) {
          if (active) {
            setUserId('');
            setLoading(false);
            setRefreshing(false);
          }
          return;
        }

        const [profileRes, playerSportsRes, availRes, catalog] = await Promise.all([
          supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
          supabase.from('player_sports').select('sport_id, skill, position').eq('user_id', user.id),
          supabase.from('profiles').select('availability_status, available_days, availability_note').eq('id', user.id).maybeSingle(),
          loadSportsCatalog(),
        ]);

        if (profileRes.error) throw profileRes.error;
        if (playerSportsRes.error) throw playerSportsRes.error;
        if (!active) return;

        setUserId(user.id);
        setDisplayName(profileRes.data?.display_name || user.user_metadata?.full_name || 'Player');

        const availData = !availRes.error && availRes.data
          ? (availRes.data as { availability_status?: string | null; available_days?: string[] | null; availability_note?: string | null })
          : null;
        const nextStatus: AvailabilityStatus =
          availData?.availability_status === 'busy' ||
          availData?.availability_status === 'away' ||
          availData?.availability_status === 'injured'
            ? availData.availability_status
            : 'available';
        const nextDays = Array.isArray(availData?.available_days) ? availData.available_days : [];
        const nextNote = availData?.availability_note ?? '';
        setAvailabilityStatus(nextStatus);
        setAvailableDays(nextDays);
        setAvailabilityNote(nextNote);
        setInitialAvailability(JSON.stringify({ status: nextStatus, days: nextDays, note: nextNote }));

        setSportsCatalog(catalog);

        const existingSports = (playerSportsRes.data ?? []) as {
          sport_id: number;
          skill: SkillLevel;
          position: string | null;
        }[];

        const config: PlayerSportConfig[] = existingSports.map((row) => ({
          sport_id: row.sport_id,
          skill: (['beginner', 'intermediate', 'pro'].includes(row.skill) ? row.skill : 'beginner') as SkillLevel,
          position: row.position ?? '',
        }));

        setSelectedSports(config);
        setInitialConfig(JSON.stringify(config));
        setLoading(false);
        setRefreshing(false);
      };

      void load().catch((err) => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
          setLoadError(friendlyError(err));
        }
      });

      return () => {
        active = false;
      };
    }, [reloadNonce, refreshing, loadSportsCatalog, tx])
  );

  const isCreate = useMemo(() => {
    return params.mode === 'create' || (initialConfig === '[]' && selectedSports.length === 0);
  }, [params.mode, initialConfig, selectedSports.length]);

  const currentAvailability = useMemo(
    () => JSON.stringify({ status: availabilityStatus, days: availableDays, note: availabilityNote.trim() }),
    [availabilityStatus, availableDays, availabilityNote],
  );

  const isDirty = useMemo(() => {
    return JSON.stringify(selectedSports) !== initialConfig || currentAvailability !== initialAvailability;
  }, [selectedSports, initialConfig, currentAvailability, initialAvailability]);

  const toggleAvailableDay = (dayId: string) => {
    setAvailableDays((current) =>
      current.includes(dayId) ? current.filter((d) => d !== dayId) : [...current, dayId],
    );
  };

  const handleBack = async () => {
    if (isDirty) {
      const ok = await showConfirm({
        title: tx('Discard changes?', 'परिवर्तनहरू छोड्ने?'),
        message: tx('You have unsaved changes to your player profile. Are you sure you want to discard them?', 'तपाईंको खेलाडी प्रोफाइलमा सुरक्षित नगरिएका परिवर्तनहरू छन्। साँच्चै छोड्न चाहनुहुन्छ?'),
        confirmText: tx('Discard', 'छोड्नुहोस्'),
        cancelText: tx('Keep editing', 'सम्पादन जारी राख्नुहोस्'),
        destructive: true,
      });
      if (!ok) return;
      navigation.goBack();
    } else {
      navigation.goBack();
    }
  };

  const toggleSport = (sportId: number) => {
    const exists = selectedSports.some((s) => s.sport_id === sportId);
    if (exists) {
      setSelectedSports((current) => current.filter((s) => s.sport_id !== sportId));
    } else {
      if (selectedSports.length >= MAX_SPORTS) {
        showToast.info(tx('You can register up to 5 sports in your player profile.', 'तपाईंले आफ्नो खेलाडी प्रोफाइलमा बढीमा ५ खेल दर्ता गर्न सक्नुहुन्छ।'), tx('Limit reached', 'सीमा पुग्यो'));
        return;
      }
      setSelectedSports((current) => [
        ...current,
        { sport_id: sportId, skill: 'beginner', position: '' },
      ]);
    }
  };

  const updateSportSkill = (sportId: number, skill: SkillLevel) => {
    setSelectedSports((current) =>
      current.map((s) => (s.sport_id === sportId ? { ...s, skill } : s))
    );
  };

  const updateSportPosition = (sportId: number, position: string) => {
    setSelectedSports((current) =>
      current.map((s) => (s.sport_id === sportId ? { ...s, position } : s))
    );
  };

  const handleSave = async () => {
    if (saving) return;

    if (!userId) {
      showToast.info(tx('Please log in to manage your player profile.', 'आफ्नो खेलाडी प्रोफाइल व्यवस्थापन गर्न कृपया लग इन गर्नुहोस्।'), tx('Sign in required', 'साइन इन आवश्यक'));
      return;
    }

    if (selectedSports.length === 0) {
      showToast.info(
        tx('Select at least one sport to create or keep an active player profile. If you only want a normal community account, you can deactivate your player profile below.', 'सक्रिय खेलाडी प्रोफाइल बनाउन वा राख्न कम्तीमा एउटा खेल छान्नुहोस्। यदि तपाईंले सामान्य समुदाय खाता मात्र चाहनुहुन्छ भने, तल आफ्नो खेलाडी प्रोफाइल निष्क्रिय गर्न सक्नुहुन्छ।'),
        tx('Choose at least one sport', 'कम्तीमा एउटा खेल छान्नुहोस्')
      );
      return;
    }

    // Validate per-sport positions (max 30 chars per database check)
    for (const sport of selectedSports) {
      if (sport.position && sport.position.trim().length > 30) {
        const sportObj = sportsCatalog.find((s) => s.id === sport.sport_id);
        showToast.error(
          language === 'ne'
            ? `${sportObj?.name ?? 'खेल'} को स्थान ३० अक्षर वा सोभन्दा कम हुनुपर्छ।`
            : `Position for ${sportObj?.name ?? 'sport'} must be 30 characters or fewer.`,
          tx('Position too long', 'स्थान धेरै लामो')
        );
        return;
      }
    }

    setSaving(true);
    try {
      const payload = selectedSports.map((s) => ({
        sport_id: s.sport_id,
        skill: s.skill,
        position: s.position.trim() || null,
      }));

      // Call save_profile with atomic player_sports replacement
      const { error } = await supabase.rpc('save_profile', {
        p_display_name: displayName || 'Player',
        p_sports: payload,
      });

      if (error) throw error;

      let availabilitySaved = true;
      if (currentAvailability !== initialAvailability) {
        const { error: availError } = await supabase.rpc('set_player_availability', {
          p_status: availabilityStatus,
          p_available_days: availableDays,
          p_note: availabilityNote.trim() || null,
        });
        if (availError) {
          availabilitySaved = false;
          showToast.info(
            tx(
              'Sports were saved, but availability update requires the latest database migration.',
              'खेलहरू सुरक्षित भए, तर उपलब्धता अद्यावधिक गर्न पछिल्लो डेटाबेस माइग्रेसन आवश्यक छ।',
            ),
            tx('Availability pending', 'उपलब्धता बाँकी'),
          );
        } else {
          setInitialAvailability(currentAvailability);
        }
      }

      const title = isCreate ? tx('Player profile created', 'खेलाडी प्रोफाइल बन्यो') : tx('Player profile saved', 'खेलाडी प्रोफाइल सुरक्षित भयो');
      const msg = isCreate
        ? tx('Your player profile is active! You can now join teams, play matches, and receive ratings.', 'तपाईंको खेलाडी प्रोफाइल सक्रिय छ! अब तपाईं टोलीमा सामेल हुन, खेल खेल्न र मूल्याङ्कन पाउन सक्नुहुन्छ।')
        : availabilitySaved
          ? tx('Your sports, positions, skills, and availability have been updated.', 'तपाईंका खेल, स्थान, सीप र उपलब्धता अद्यावधिक गरिएका छन्।')
          : tx('Your sports, positions, and skill levels have been updated.', 'तपाईंका खेलहरू, स्थानहरू र सीप स्तरहरू अद्यावधिक गरिएका छन्।');

      setInitialConfig(JSON.stringify(selectedSports));
      toast.success(msg, title);
      navigation.goBack();
    } catch (err) {
      const errorMsg = friendlyError(err);
      toast.error(errorMsg, tx('Could not save player profile', 'खेलाडी प्रोफाइल सुरक्षित गर्न सकिएन'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (saving) return;
    const ok = await showConfirm({
      title: tx('Deactivate player profile?', 'खेलाडी प्रोफाइल निष्क्रिय गर्ने?'),
      message: tx('Switch back to a normal community account? Your past match records and reviews remain safe, but you will no longer appear in the player directory or match rosters.', 'सामान्य समुदाय खातामा फर्कने? तपाईंका पुराना खेल रेकर्ड र समीक्षाहरू सुरक्षित रहन्छन्, तर अब तपाईं खेलाडी निर्देशिका वा खेल रोस्टरमा देखिनुहुन्न।'),
      confirmText: tx('Deactivate', 'निष्क्रिय गर्नुहोस्'),
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('save_profile', {
        p_display_name: displayName || 'Player',
        p_sports: [], // Clears player_sports in save_profile
      });
      if (error) throw error;
      toast.info(tx('You are now in normal community mode (fan/reviewer).', 'अब तपाईं सामान्य समुदाय मोडमा हुनुहुन्छ (प्रशंसक/समीक्षक)।'), tx('Player profile deactivated', 'खेलाडी प्रोफाइल निष्क्रिय भयो'));
      navigation.goBack();
    } catch (err) {
      showToast.error(friendlyError(err), tx('Could not deactivate', 'निष्क्रिय गर्न सकिएन'));
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <ScreenHeader
      style={styles.column}
      title={isCreate ? tx('Create Player Profile', 'खेलाडी प्रोफाइल बनाउनुहोस्') : tx('Edit Player Profile', 'खेलाडी प्रोफाइल सम्पादन')}
      left={
        <IconButton
          icon="chevron-back"
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
          onPress={() => void handleBack()}
        />
      }
      right={
        <Button
          label={tx('Save', 'सुरक्षित')}
          variant="ghost"
          size="sm"
          onPress={() => void handleSave()}
          disabled={saving || loading}
          loading={saving}
          accessibilityLabel={tx('Save player profile', 'खेलाडी प्रोफाइल सुरक्षित गर्नुहोस्')}
        />
      }
    />
  );

  const refreshControl = useMemo(
    () => (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          setReloadNonce((n) => n + 1);
        }}
        tintColor={colors.accent}
      />
    ),
    [refreshing, colors.accent]
  );

  return (
    <Screen header={header} scrollViewProps={{ refreshControl }}>
      <View style={styles.column}>
        {loading ? (
          <FormSkeleton rows={5} />
        ) : loadError ? (
          <ErrorState
            title={tx('Could not load profile', 'प्रोफाइल लोड गर्न सकिएन')}
            message={loadError}
            retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        ) : !userId ? (
          <EmptyState
            emoji="🏅"
            title={tx('Sign in required', 'साइन इन आवश्यक')}
            subtitle={tx('Log in to manage your player profile.', 'आफ्नो खेलाडी प्रोफाइल व्यवस्थापन गर्न लग इन गर्नुहोस्।')}
            actions={
              <Button
                label={tx('Log in', 'लग इन')}
                onPress={() => navigation.navigate('Login')}
              />
            }
          />
        ) : (
          <>
            {/* Info Banner */}
            <Card style={{ marginBottom: spacing.lg }}>
              <View style={styles.bannerRow}>
                <Ionicons name="shirt-outline" size={24} color={colors.accent} />
                <View style={styles.bannerBody}>
                  <Text style={styles.bannerTitle}>{tx('Athletic & Player Information', 'एथलेटिक र खेलाडी जानकारी')}</Text>
                  <Text style={styles.bannerText}>
                    {tx('Your player profile is tailored for matches and squads. Choose which sports you play, your preferred position, and your skill level for each sport.', 'तपाईंको खेलाडी प्रोफाइल खेल र टोलीका लागि बनाइएको हो। कुन खेलहरू खेल्नुहुन्छ, मनपर्ने स्थान र प्रत्येक खेलको सीप स्तर छान्नुहोस्।')}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Sport selection */}
            <SectionTitle
              title={`${tx('Select sports you play', 'खेल्ने खेलहरू छान्नुहोस्')} (${selectedSports.length}/${MAX_SPORTS})`}
            />
            <Text style={styles.sectionHint}>
              {tx('Tap to add or remove sports from your active player profile.', 'आफ्नो सक्रिय खेलाडी प्रोफाइलबाट खेलहरू थप्न वा हटाउन ट्याप गर्नुहोस्।')}
            </Text>
            <ChipGroup style={{ marginBottom: spacing.lg }}>
              {sportsCatalog.map((sport) => {
                const selected = selectedSports.some((s) => s.sport_id === sport.id);
                return (
                  <Chip
                    key={sport.id}
                    label={sport.name}
                    selected={selected}
                    onPress={() => toggleSport(sport.id)}
                  />
                );
              })}
            </ChipGroup>

            {/* Per-sport Skill and Position configuration */}
            {selectedSports.length > 0 ? (
              <>
                <SectionTitle title={tx('Skill level & Position per sport', 'प्रति खेल सीप स्तर र स्थान')} />
                {selectedSports.map((sportConfig) => {
                  const sportObj = sportsCatalog.find((s) => s.id === sportConfig.sport_id);
                  const sportSlug = sportObj?.slug?.toLowerCase() ?? '';
                  const suggestions = POSITION_SUGGESTIONS[sportSlug] ?? ['Player'];

                  return (
                    <Card key={sportConfig.sport_id} style={{ marginBottom: spacing.base }}>
                      <View style={styles.sportCardHeader}>
                        <Text style={styles.sportCardTitle}>{sportObj?.name ?? tx('Sport', 'खेल')}</Text>
                        <IconButton
                          icon="close"
                          size="sm"
                          variant="ghost"
                          accessibilityLabel={tx(`Remove ${sportObj?.name ?? 'sport'}`, `${sportObj?.name ?? 'खेल'} हटाउनुहोस्`)}
                          onPress={() => toggleSport(sportConfig.sport_id)}
                        />
                      </View>

                      {/* Skill Level */}
                      <Text style={styles.subLabel}>{tx('Skill level', 'सीप स्तर')}</Text>
                      <Segmented
                        style={styles.skillSegment}
                        options={SKILL_LEVELS.map((lvl) => ({ label: tx(lvl.label, lvl.ne), value: lvl.id }))}
                        value={sportConfig.skill}
                        onChange={(v) => updateSportSkill(sportConfig.sport_id, v as SkillLevel)}
                      />

                      {/* Position */}
                      <Text style={styles.subLabel}>{tx('Preferred position (optional)', 'मनपर्ने स्थान (वैकल्पिक)')}</Text>
                      <ChipGroup style={styles.posRow}>
                        {suggestions.map((pos) => {
                          const isPicked = sportConfig.position.toLowerCase() === pos.toLowerCase();
                          return (
                            <Chip
                              key={pos}
                              label={pos}
                              selected={isPicked}
                              onPress={() =>
                                updateSportPosition(
                                  sportConfig.sport_id,
                                  isPicked ? '' : pos
                                )
                              }
                            />
                          );
                        })}
                      </ChipGroup>
                      <Input
                        value={sportConfig.position}
                        onChangeText={(txt) => updateSportPosition(sportConfig.sport_id, txt)}
                        placeholder={tx('Custom position (e.g. Striker, Point Guard)', 'आफ्नै स्थान (जस्तै: स्ट्राइकर, पोइन्ट गार्ड)')}
                        maxLength={30}
                        autoCapitalize="words"
                        returnKeyType="done"
                      />
                    </Card>
                  );
                })}
              </>
            ) : null}

            {/* Player Availability */}
            <SectionTitle title={tx('Availability', 'खेल्ने उपलब्धता')} />
            <Card style={{ marginBottom: spacing.lg }}>
              <Text style={[styles.subLabel, { marginTop: 0 }]}>{tx('Current status', 'हालको स्थिति')}</Text>
              <Segmented
                style={styles.skillSegment}
                options={AVAILABILITY_OPTIONS.map((opt) => ({ label: tx(opt.en, opt.ne), value: opt.id }))}
                value={availabilityStatus}
                onChange={(v) => setAvailabilityStatus(v as AvailabilityStatus)}
              />

              <Text style={styles.subLabel}>{tx('Usually available on', 'सामान्यतया उपलब्ध दिनहरू')}</Text>
              <ChipGroup style={styles.posRow}>
                {WEEK_DAYS.map((day) => (
                  <Chip
                    key={day.id}
                    label={tx(day.en, day.ne)}
                    selected={availableDays.includes(day.id)}
                    onPress={() => toggleAvailableDay(day.id)}
                  />
                ))}
              </ChipGroup>

              <Text style={styles.subLabel}>{tx('Availability note (optional)', 'उपलब्धता नोट (वैकल्पिक)')}</Text>
              <Input
                value={availabilityNote}
                onChangeText={setAvailabilityNote}
                placeholder={tx('e.g. Evenings after 6 PM in Kathmandu', 'जस्तै: बेलुका ६ बजेपछि काठमाडौंमा')}
                maxLength={140}
                returnKeyType="done"
              />
            </Card>

            {/* Save Button */}
            <Button
              style={styles.saveBtn}
              block
              variant="primary"
              size="lg"
              label={isCreate ? tx('Create Player Profile', 'खेलाडी प्रोफाइल बनाउनुहोस्') : tx('Save Changes', 'परिवर्तनहरू सुरक्षित गर्नुहोस्')}
              onPress={() => void handleSave()}
              loading={saving}
              disabled={saving}
            />

            {/* Deactivate Option for existing players */}
            {!isCreate && initialConfig !== '[]' ? (
              <Button
                style={styles.deactivateBtn}
                block
                variant="danger"
                icon="person-remove-outline"
                label={tx('Deactivate Player Profile (Keep as Community User)', 'खेलाडी प्रोफाइल निष्क्रिय गर्नुहोस् (समुदाय प्रयोगकर्ताका रूपमा राख्नुहोस्)')}
                onPress={() => void handleDeactivate()}
                disabled={saving}
                loading={saving}
              />
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}
