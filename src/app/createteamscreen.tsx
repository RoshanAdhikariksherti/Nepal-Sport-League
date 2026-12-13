import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import {
  invalidateGroundsCache,
  TeamGroundSelector,
  type GroundSelectionValue,
} from '@/components/ground/GroundLocationActions';
import { formColumn } from '@/lib/responsive';
import { addGround } from '@/lib/realtime-service';
import { isValidCoordinates } from '@/lib/ground-location';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports } from '@/lib/sports';
import { createTeamSchema } from '@/lib/schemas';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { formatCategoryTag, TeamGenderCategory } from '@/lib/team-category';

type SkillLevel = 'beginner' | 'intermediate' | 'pro';

export default function CreateTeamScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        flex: { flex: 1 },
        container: commonStyles.screenContainer,
        content: { flexGrow: 1, padding: 24 },
        backButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginBottom: 20 },
        backText: { color: colors.accent, marginLeft: 4 },
        title: { fontSize: 22, fontWeight: 'bold', color: colors.text, marginBottom: 20 },
        logoCircle: {
          width: 84,
          height: 84,
          borderRadius: 42,
          backgroundColor: colors.surface,
          justifyContent: 'center',
          alignItems: 'center',
          alignSelf: 'center',
          marginBottom: 24,
        },
        logoText: { color: colors.accent, fontSize: 9, fontWeight: 'bold', marginTop: 2 },
        label: { color: colors.textSecondary, marginBottom: 6 },
        input: commonStyles.input,
        sportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
        sportChip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: colors.surface },
        selectedSportChip: { backgroundColor: colors.accent },
        sportText: { color: colors.textSecondary, fontSize: 12 },
        selectedSportText: commonStyles.primaryButtonText,
        sizeRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 12,
          marginBottom: 14,
        },
        counterGroup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        counterBtn: {
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        },
        counterVal: { color: colors.text, fontSize: 15, fontWeight: 'bold', minWidth: 26, textAlign: 'center' },
        infoText: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 20 },
        btn: commonStyles.primaryButton,
        disabledBtn: { opacity: 0.65 },
        btnText: commonStyles.primaryButtonText,
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const [teamName, setTeamName] = useState('');
  const [sportId, setSportId] = useState<number | null>(null);
  const [homeArea, setHomeArea] = useState('');
  const [skill, setSkill] = useState<SkillLevel>('intermediate');
  const [teamSizeOverride, setTeamSizeOverride] = useState<number | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [aboutText, setAboutText] = useState('');
  const [category, setCategory] = useState<TeamGenderCategory>('men');
  const [entityType, setEntityType] = useState<'team' | 'club'>('team');
  const [foundedYear, setFoundedYear] = useState('');
  const [website, setWebsite] = useState('');
  const [groundSelection, setGroundSelection] = useState<GroundSelectionValue>({
    groundId: null,
    groundName: '',
    lat: null,
    lng: null,
    ownershipType: 'public',
    hourlyRateNpr: '',
    registerGround: false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const rateLimit = useRateLimit({ actionKey: 'create_team', defaultCooldownSeconds: 30 });
  const selectedSport = sports.find((item) => item.id === sportId) ?? sports[0];

  const minSize = selectedSport?.min_team_size ?? 2;
  const maxSize = selectedSport?.max_team_size ?? 30;
  const effectiveTeamSize = Math.min(
    maxSize,
    Math.max(minSize, teamSizeOverride ?? selectedSport?.default_team_size ?? 11),
  );

  const handleCreateTeam = async () => {
    if (isSaving) return;
    const name = teamName.trim();
    if (!name) {
      toast.warn('Enter a name before creating your team.', 'Team name required');
      Alert.alert('Team name required', 'Enter a name before creating your team.');
      return;
    }
    if (homeArea.trim().length < 2) {
      toast.warn('Enter the area where your team usually plays.', 'Home area required');
      Alert.alert('Home area required', 'Enter the area where your team usually plays.');
      return;
    }
    if (!isSupabaseConfigured) {
      toast.error('Team creation is temporarily unavailable. Please try again later.', 'Service unavailable');
      Alert.alert('Service unavailable', 'Team creation is temporarily unavailable. Please try again later.');
      return;
    }
    if (!selectedSport) {
      toast.error('Could not load the sports catalog. Check your connection and try again.', 'Sports unavailable');
      Alert.alert('Sports unavailable', 'Could not load the sports catalog. Check your connection and try again.');
      return;
    }

    const aboutPayload = formatCategoryTag(category, aboutText.trim());
    const validation = createTeamSchema.safeParse({
      name,
      sportId: selectedSport.id,
      homeArea: homeArea.trim(),
      about: aboutPayload,
      teamSize: effectiveTeamSize,
    });
    if (!validation.success) {
      const msg = validation.error.issues[0]?.message ?? 'Review the information and try again.';
      toast.warn(msg, 'Check your team details');
      Alert.alert('Check your team details', msg);
      return;
    }

    if (rateLimit.isRateLimited) {
      Alert.alert('Slow down', `Please wait ${rateLimit.formatRemainingTime()} before creating another team.`);
      return;
    }

    setIsSaving(true);
    try {
      const hasCoords = isValidCoordinates(groundSelection.lat, groundSelection.lng);
      const cleanGroundName = groundSelection.groundName.trim();
      if (!groundSelection.groundId && groundSelection.registerGround && hasCoords && cleanGroundName.length >= 2) {
        const parsedRate = groundSelection.hourlyRateNpr
          ? Number.parseInt(groundSelection.hourlyRateNpr, 10)
          : null;
        await addGround({
          name: cleanGroundName,
          areaLabel: homeArea.trim(),
          lat: groundSelection.lat as number,
          lng: groundSelection.lng as number,
          isPaid: groundSelection.ownershipType === 'private',
          ownershipType: groundSelection.ownershipType,
          hourlyRateNpr:
            groundSelection.ownershipType === 'private' && parsedRate && parsedRate > 0 ? parsedRate : null,
        }).catch(() => undefined);
        invalidateGroundsCache();
      }

      const { data: createdId, error } = await supabase.rpc('create_team', {
        p_name: validation.data.name,
        p_sport_id: validation.data.sportId,
        p_home_area: validation.data.homeArea,
        p_about: aboutPayload,
        p_team_size: effectiveTeamSize,
        p_is_public: isPublic,
        p_home_lat: hasCoords ? Number((groundSelection.lat as number).toFixed(2)) : null,
        p_home_lng: hasCoords ? Number((groundSelection.lng as number).toFixed(2)) : null,
        p_skill: skill,
        p_home_ground: cleanGroundName || null,
      });
      if (error) throw error;
      if (entityType === 'club' && createdId) {
        const parsedYear = foundedYear.trim() ? Number.parseInt(foundedYear.trim(), 10) : null;
        const validYear = parsedYear && parsedYear >= 1900 && parsedYear <= 2100 ? parsedYear : null;
        const { error: clubErr } = await supabase.rpc('set_team_club_profile', {
          p_team_id: createdId,
          p_entity_type: 'club',
          p_is_official: true,
          p_founded_year: validYear,
          p_website: website.trim() || null,
        });
        if (clubErr) throw clubErr;
      }
      rateLimit.triggerRateLimit();
      toast.success(
        entityType === 'club'
          ? `Official Sports Club "${name}" created! Invite your players now.`
          : `Team "${name}" created! Invite your squad now.`,
        entityType === 'club' ? 'Club Created' : 'Team Created',
      );
      if (createdId) {
        navigation.navigate('TeamInvite', { teamId: String(createdId), newTeam: '1' });
      } else {
        navigation.navigate('TeamManagement');
      }
    } catch (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not create team');
      Alert.alert('Could not create team', errMsg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={navigation.goBack}
            style={styles.backButton}
          >
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
            <Text style={styles.backText}>Team</Text>
          </TouchableOpacity>

          <Text style={styles.title}>{entityType === 'club' ? 'Register your sports club' : 'Create your team'}</Text>
          <View style={styles.logoCircle}>
            <Ionicons name={entityType === 'club' ? 'shield-checkmark' : 'people'} size={30} color={colors.accent} />
            <Text style={styles.logoText}>{entityType === 'club' ? 'CLUB' : 'TEAM'}</Text>
          </View>

          <Text style={styles.label}>Presence type</Text>
          <View style={styles.sportRow}>
            {[
              { id: 'team' as const, label: 'Team / Squad', icon: 'people-outline' },
              { id: 'club' as const, label: 'Official Sports Club', icon: 'shield-checkmark-outline' },
            ].map((kind) => {
              const selected = entityType === kind.id;
              return (
                <TouchableOpacity
                  key={kind.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setEntityType(kind.id)}
                  style={[styles.sportChip, selected && styles.selectedSportChip, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}
                >
                  <Ionicons name={kind.icon as any} size={14} color={selected ? colors.onPrimary : colors.accent} />
                  <Text style={[styles.sportText, selected && styles.selectedSportText]}>{kind.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Team name</Text>
          <TextInput
            style={styles.input}
            value={teamName}
            onChangeText={setTeamName}
            placeholder="e.g. Baneshwor Strikers"
            placeholderTextColor={colors.textMuted}
            maxLength={40}
            returnKeyType="next"
          />

          <Text style={styles.label}>Home area</Text>
          <TextInput
            style={styles.input}
            value={homeArea}
            onChangeText={setHomeArea}
            placeholder="e.g. Baneshwor, Kathmandu"
            placeholderTextColor={colors.textMuted}
            maxLength={60}
          />

          <Text style={styles.label}>Sport</Text>
          <View style={styles.sportRow}>
            {sports.map((item) => {
              const selected = item.id === selectedSport?.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setSportId(item.id);
                    setTeamSizeOverride(null);
                  }}
                  style={[styles.sportChip, selected && styles.selectedSportChip]}
                >
                  <Text style={[styles.sportText, selected && styles.selectedSportText]}>{item.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Skill level</Text>
          <View style={styles.sportRow}>
            {(
              [
                { id: 'beginner', label: 'Beginner' },
                { id: 'intermediate', label: 'Intermediate' },
                { id: 'pro', label: 'Pro' },
              ] as const
            ).map((lvl) => {
              const selected = skill === lvl.id;
              return (
                <TouchableOpacity
                  key={lvl.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setSkill(lvl.id)}
                  style={[styles.sportChip, selected && styles.selectedSportChip]}
                >
                  <Text style={[styles.sportText, selected && styles.selectedSportText]}>{lvl.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Team Division / Gender</Text>
          <View style={styles.sportRow}>
            {[
              { id: 'men' as const, label: "Men's Team", icon: 'male' },
              { id: 'women' as const, label: "Women's Team", icon: 'female' },
              { id: 'coed' as const, label: 'Co-ed / Mixed', icon: 'people' },
            ].map((cat) => {
              const selected = category === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setCategory(cat.id)}
                  style={[
                    styles.sportChip,
                    selected && styles.selectedSportChip,
                    { flexDirection: 'row', alignItems: 'center', gap: 6 },
                  ]}
                >
                  <Ionicons
                    name={cat.icon as any}
                    size={14}
                    color={selected ? colors.onPrimary : colors.accent}
                  />
                  <Text style={[styles.sportText, selected && styles.selectedSportText]}>
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.sizeRow}>
            <View>
              <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>Squad capacity</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                Allowed for {selectedSport?.name ?? 'sport'}: {minSize}–{maxSize} players
              </Text>
            </View>
            <View style={styles.counterGroup}>
              <TouchableOpacity
                style={styles.counterBtn}
                disabled={effectiveTeamSize <= minSize}
                onPress={() => setTeamSizeOverride(Math.max(minSize, effectiveTeamSize - 1))}
              >
                <Ionicons name="remove" size={18} color={colors.accent} />
              </TouchableOpacity>
              <Text style={styles.counterVal}>{effectiveTeamSize}</Text>
              <TouchableOpacity
                style={styles.counterBtn}
                disabled={effectiveTeamSize >= maxSize}
                onPress={() => setTeamSizeOverride(Math.min(maxSize, effectiveTeamSize + 1))}
              >
                <Ionicons name="add" size={18} color={colors.accent} />
              </TouchableOpacity>
            </View>
          </View>

          <TeamGroundSelector value={groundSelection} onChange={setGroundSelection} disabled={isSaving} />

          <Text style={styles.label}>About team (optional)</Text>
          <TextInput
            style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
            value={aboutText}
            onChangeText={setAboutText}
            placeholder="Describe your play schedule, style, or goals"
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={220}
          />

          <View style={styles.sizeRow}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>Public team</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Visible in team search &amp; directory</Text>
            </View>
            <Switch
              value={isPublic}
              onValueChange={setIsPublic}
              trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
              thumbColor={isPublic ? colors.onPrimary : colors.textMuted}
            />
          </View>

          {entityType === 'club' ? (
            <>
              <Text style={styles.label}>Founded year (optional)</Text>
              <TextInput
                style={styles.input}
                value={foundedYear}
                onChangeText={setFoundedYear}
                placeholder="e.g. 2018"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                maxLength={4}
              />
              <Text style={styles.label}>Club website or social page (optional)</Text>
              <TextInput
                style={styles.input}
                value={website}
                onChangeText={setWebsite}
                placeholder="e.g. https://facebook.com/yourclub"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                maxLength={120}
              />
            </>
          ) : null}

          <Text style={styles.infoText}>
            You will be the admin. Next, you can invite all your players and assign a coach or vice-captain.
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            disabled={isSaving || !isSupabaseConfigured}
            style={[styles.btn, (isSaving || !isSupabaseConfigured) && styles.disabledBtn]}
            onPress={handleCreateTeam}
          >
            <Text style={styles.btnText}>
              {isSaving ? 'Creating…' : entityType === 'club' ? 'Create official club' : 'Create team'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
