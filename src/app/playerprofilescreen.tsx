import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type Sport = { id: number; name: string; slug: string };
type SkillLevel = 'beginner' | 'intermediate' | 'pro';

type PlayerSportConfig = {
  sport_id: number;
  skill: SkillLevel;
  position: string;
};

const SKILL_LEVELS: { id: SkillLevel; label: string; desc: string }[] = [
  { id: 'beginner', label: 'Beginner', desc: 'Recreational / learning' },
  { id: 'intermediate', label: 'Intermediate', desc: 'Regular club player' },
  { id: 'pro', label: 'Pro', desc: 'Competitive league level' },
];

const POSITION_SUGGESTIONS: Record<string, string[]> = {
  cricket: ['Batsman', 'Bowler', 'All-Rounder', 'Wicketkeeper'],
  football: ['Striker', 'Midfielder', 'Defender', 'Goalkeeper', 'Winger'],
  futsal: ['Pivot', 'Flank', 'Fix', 'Goalkeeper'],
  basketball: ['Point Guard', 'Shooting Guard', 'Small Forward', 'Power Forward', 'Center'],
  volleyball: ['Setter', 'Outside Hitter', 'Middle Blocker', 'Libero', 'Opposite'],
};

export default function PlayerProfileScreen() {
  const colors = useThemeColors();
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

  const styles = useMemo(
    () =>
      StyleSheet.create({
        flex: { flex: 1 },
        container: commonStyles.screenContainer,
        header: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingVertical: 10,
        },
        headerButton: { minWidth: 48, minHeight: 42, justifyContent: 'center' },
        headerTitle: commonStyles.headerTitle,
        saveText: { color: colors.accent, fontWeight: 'bold', fontSize: 14, textAlign: 'right' },
        content: { padding: 16, paddingBottom: 40 },
        infoBanner: {
          backgroundColor: colors.surfaceMuted,
          borderRadius: 12,
          padding: 14,
          borderWidth: 1,
          borderColor: colors.border,
          marginBottom: 20,
          flexDirection: 'row',
          gap: 12,
          alignItems: 'flex-start',
        },
        bannerTitle: { color: colors.text, fontSize: 14, fontWeight: 'bold', marginBottom: 2 },
        bannerText: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
        sectionTitle: { color: colors.text, fontSize: 15, fontWeight: 'bold', marginTop: 12, marginBottom: 8 },
        sectionHint: { color: colors.textMuted, fontSize: 12, marginBottom: 12 },
        sportChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
        sportChip: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: colors.surface,
          paddingHorizontal: 14,
          paddingVertical: 9,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: colors.border,
        },
        activeSportChip: {
          backgroundColor: colors.accent,
          borderColor: colors.accent,
        },
        sportChipText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
        activeSportChipText: { color: colors.onPrimary, fontSize: 13, fontWeight: '700' },
        sportCard: {
          backgroundColor: colors.surface,
          borderRadius: 12,
          padding: 16,
          marginBottom: 16,
          borderWidth: 1,
          borderColor: colors.border,
        },
        sportCardHeader: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          paddingBottom: 10,
          marginBottom: 12,
        },
        sportCardTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' },
        removeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4 },
        removeBtnText: { color: colors.danger, fontSize: 12, fontWeight: '600' },
        subLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 10 },
        skillRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
        skillBtn: {
          flex: 1,
          paddingVertical: 8,
          paddingHorizontal: 6,
          borderRadius: 8,
          backgroundColor: colors.surfaceMuted,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
        },
        activeSkillBtn: {
          backgroundColor: colors.accentSoft,
          borderColor: colors.accent,
        },
        skillBtnText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        activeSkillBtnText: { color: colors.accent, fontWeight: '700' },
        posSuggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
        posChip: {
          backgroundColor: colors.surfaceMuted,
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
        },
        activePosChip: {
          backgroundColor: colors.accent,
          borderColor: colors.accent,
        },
        posChipText: { color: colors.textMuted, fontSize: 11 },
        activePosChipText: { color: colors.onPrimary, fontWeight: 'bold' },
        posInput: {
          backgroundColor: colors.surfaceMuted,
          color: colors.text,
          borderRadius: 8,
          paddingHorizontal: 12,
          paddingVertical: 10,
          fontSize: 13,
          borderWidth: 1,
          borderColor: colors.border,
        },
        saveBtn: {
          backgroundColor: colors.accent,
          paddingVertical: 14,
          borderRadius: 8,
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 48,
          marginTop: 20,
        },
        saveBtnText: commonStyles.primaryButtonText,
        deactivateBtn: {
          marginTop: 16,
          paddingVertical: 12,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        },
        deactivateBtnText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
        disabled: { opacity: 0.6 },
        empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
        emptyText: { color: colors.textSecondary, fontSize: 14 },
      }),
    [colors]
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
            setLoadError('Player profile service is temporarily unavailable.');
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

        const [profileRes, sportsCatalogRes, playerSportsRes] = await Promise.all([
          supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
          supabase.from('sports').select('id, name, slug').order('id'),
          supabase.from('player_sports').select('sport_id, skill, position').eq('user_id', user.id),
        ]);

        if (profileRes.error) throw profileRes.error;
        if (sportsCatalogRes.error) throw sportsCatalogRes.error;
        if (playerSportsRes.error) throw playerSportsRes.error;
        if (!active) return;

        setUserId(user.id);
        setDisplayName(profileRes.data?.display_name || user.user_metadata?.full_name || 'Player');

        const catalog = (sportsCatalogRes.data as Sport[] | null) ?? [];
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
    }, [reloadNonce, refreshing])
  );

  const isCreate = useMemo(() => {
    return params.mode === 'create' || (initialConfig === '[]' && selectedSports.length === 0);
  }, [params.mode, initialConfig, selectedSports.length]);

  const isDirty = useMemo(() => {
    return JSON.stringify(selectedSports) !== initialConfig;
  }, [selectedSports, initialConfig]);

  const handleBack = () => {
    if (isDirty) {
      Alert.alert(
        'Discard changes?',
        'You have unsaved changes to your player profile. Are you sure you want to discard them?',
        [
          { text: 'Keep editing', style: 'cancel' },
          { text: 'Discard', style: 'destructive', onPress: navigation.goBack },
        ]
      );
    } else {
      navigation.goBack();
    }
  };

  const toggleSport = (sportId: number) => {
    const exists = selectedSports.some((s) => s.sport_id === sportId);
    if (exists) {
      setSelectedSports((current) => current.filter((s) => s.sport_id !== sportId));
    } else {
      if (selectedSports.length >= 5) {
        Alert.alert('Limit reached', 'You can register up to 5 sports in your player profile.');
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
    if (!userId) {
      Alert.alert('Sign in required', 'Please log in to manage your player profile.');
      return;
    }

    if (selectedSports.length === 0) {
      Alert.alert(
        'Choose at least one sport',
        'Select at least one sport to create or keep an active player profile. If you only want a normal community account, you can deactivate your player profile below.'
      );
      return;
    }

    // Validate per-sport positions (max 30 chars per database check)
    for (const sport of selectedSports) {
      if (sport.position && sport.position.trim().length > 30) {
        const sportObj = sportsCatalog.find((s) => s.id === sport.sport_id);
        Alert.alert(
          'Position too long',
          `Position for ${sportObj?.name ?? 'sport'} must be 30 characters or fewer.`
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

      const title = isCreate ? 'Player profile created' : 'Player profile saved';
      const msg = isCreate
        ? 'Your player profile is active! You can now join teams, play matches, and receive ratings.'
        : 'Your sports, positions, and skill levels have been updated.';

      setInitialConfig(JSON.stringify(selectedSports));
      toast.success(msg, title);
      Alert.alert(title, msg);
      navigation.goBack();
    } catch (err) {
      const errorMsg = friendlyError(err);
      toast.error(errorMsg, 'Could not save player profile');
      Alert.alert('Could not save player profile', errorMsg);
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = () => {
    Alert.alert(
      'Deactivate player profile?',
      'Switch back to a normal community account? Your past match records and reviews remain safe, but you will no longer appear in the player directory or match rosters.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: async () => {
            setSaving(true);
            try {
              const { error } = await supabase.rpc('save_profile', {
                p_display_name: displayName || 'Player',
                p_sports: [], // Clears player_sports in save_profile
              });
              if (error) throw error;
              toast.info('You are now in normal community mode (fan/reviewer).', 'Player profile deactivated');
              navigation.goBack();
            } catch (err) {
              Alert.alert('Could not deactivate', friendlyError(err));
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={handleBack}
          style={styles.headerButton}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {isCreate ? 'Create Player Profile' : 'Edit Player Profile'}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => void handleSave()}
          disabled={saving || loading}
          style={styles.headerButton}
        >
          <Text style={styles.saveText}>Save</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <FormSkeleton rows={5} />
      ) : loadError ? (
        <View style={styles.empty}>
          <Ionicons name="alert-circle-outline" size={44} color={colors.danger} />
          <Text style={styles.emptyText}>{loadError}</Text>
          <TouchableOpacity onPress={() => setReloadNonce((n) => n + 1)}>
            <Text style={styles.saveText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : !userId ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Log in to manage your player profile.</Text>
          <TouchableOpacity onPress={() => navigation.navigate('Login')}>
            <Text style={styles.saveText}>Log in</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[styles.content, formColumn]}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  setReloadNonce((n) => n + 1);
                }}
                tintColor={colors.accent}
              />
            }
          >
            {/* Info Banner */}
            <View style={styles.infoBanner}>
              <Ionicons name="shirt-outline" size={24} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={styles.bannerTitle}>Athletic & Player Information</Text>
                <Text style={styles.bannerText}>
                  Your player profile is tailored for matches and squads. Choose which sports you play, your preferred position, and your skill level for each sport.
                </Text>
              </View>
            </View>

            {/* Sport selection */}
            <Text style={styles.sectionTitle}>Select sports you play ({selectedSports.length}/5)</Text>
            <Text style={styles.sectionHint}>
              Tap to add or remove sports from your active player profile.
            </Text>
            <View style={styles.sportChipRow}>
              {sportsCatalog.map((sport) => {
                const selected = selectedSports.some((s) => s.sport_id === sport.id);
                return (
                  <TouchableOpacity
                    key={sport.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => toggleSport(sport.id)}
                    style={[styles.sportChip, selected && styles.activeSportChip]}
                  >
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'add-circle-outline'}
                      size={16}
                      color={selected ? colors.onPrimary : colors.textSecondary}
                    />
                    <Text
                      style={[styles.sportChipText, selected && styles.activeSportChipText]}
                    >
                      {sport.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Per-sport Skill and Position configuration */}
            {selectedSports.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>Skill level & Position per sport</Text>
                {selectedSports.map((sportConfig) => {
                  const sportObj = sportsCatalog.find((s) => s.id === sportConfig.sport_id);
                  const sportSlug = sportObj?.slug?.toLowerCase() ?? '';
                  const suggestions = POSITION_SUGGESTIONS[sportSlug] ?? ['Player'];

                  return (
                    <View key={sportConfig.sport_id} style={styles.sportCard}>
                      <View style={styles.sportCardHeader}>
                        <Text style={styles.sportCardTitle}>{sportObj?.name ?? 'Sport'}</Text>
                        <TouchableOpacity
                          style={styles.removeBtn}
                          onPress={() => toggleSport(sportConfig.sport_id)}
                        >
                          <Ionicons name="trash-outline" size={14} color={colors.danger} />
                          <Text style={styles.removeBtnText}>Remove</Text>
                        </TouchableOpacity>
                      </View>

                      {/* Skill Level */}
                      <Text style={styles.subLabel}>Skill level</Text>
                      <View style={styles.skillRow}>
                        {SKILL_LEVELS.map((lvl) => {
                          const active = sportConfig.skill === lvl.id;
                          return (
                            <TouchableOpacity
                              key={lvl.id}
                              style={[styles.skillBtn, active && styles.activeSkillBtn]}
                              onPress={() => updateSportSkill(sportConfig.sport_id, lvl.id)}
                            >
                              <Text
                                style={[styles.skillBtnText, active && styles.activeSkillBtnText]}
                              >
                                {lvl.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      {/* Position */}
                      <Text style={styles.subLabel}>Preferred position (optional)</Text>
                      <View style={styles.posSuggestions}>
                        {suggestions.map((pos) => {
                          const isPicked =
                            sportConfig.position.toLowerCase() === pos.toLowerCase();
                          return (
                            <TouchableOpacity
                              key={pos}
                              style={[styles.posChip, isPicked && styles.activePosChip]}
                              onPress={() =>
                                updateSportPosition(
                                  sportConfig.sport_id,
                                  isPicked ? '' : pos
                                )
                              }
                            >
                              <Text
                                style={[
                                  styles.posChipText,
                                  isPicked && styles.activePosChipText,
                                ]}
                              >
                                {pos}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <TextInput
                        style={styles.posInput}
                        value={sportConfig.position}
                        onChangeText={(txt) =>
                          updateSportPosition(sportConfig.sport_id, txt)
                        }
                        placeholder="Custom position (e.g. Striker, Point Guard)"
                        placeholderTextColor={colors.textMuted}
                        maxLength={30}
                      />
                    </View>
                  );
                })}
              </>
            ) : null}

            {/* Save Button */}
            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.disabled]}
              onPress={() => void handleSave()}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color={colors.background} />
              ) : (
                <Text style={styles.saveBtnText}>
                  {isCreate ? 'Create Player Profile' : 'Save Changes'}
                </Text>
              )}
            </TouchableOpacity>

            {/* Deactivate Option for existing players */}
            {!isCreate && initialConfig !== '[]' ? (
              <TouchableOpacity
                style={styles.deactivateBtn}
                onPress={handleDeactivate}
                disabled={saving}
              >
                <Text style={styles.deactivateBtnText}>
                  Deactivate Player Profile (Keep as Community User)
                </Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}
