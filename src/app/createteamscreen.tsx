import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, useMemo } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports } from '@/lib/sports';
import { createTeamSchema } from '@/lib/schemas';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { formatCategoryTag, TeamGenderCategory } from '@/lib/team-category';

export default function CreateTeamScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const styles = useMemo(() => StyleSheet.create({
  flex: { flex: 1 },
  container: commonStyles.screenContainer,
  content: { flexGrow: 1, padding: 24, justifyContent: 'center' },
  backButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginBottom: 20 },
  backText: { color: colors.accent, marginLeft: 4 },
  title: { fontSize: 22, fontWeight: 'bold', color: colors.text, marginBottom: 20 },
  logoCircle: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.surface, justifyContent: 'center', alignItems: 'center', alignSelf: 'center', marginBottom: 24 },
  logoText: { color: colors.accent, fontSize: 9, fontWeight: 'bold', marginTop: 2 },
  label: { color: colors.textSecondary, marginBottom: 6 },
  input: commonStyles.input,
  sportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  sportChip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: colors.surface },
  selectedSportChip: { backgroundColor: colors.accent },
  sportText: { color: colors.textSecondary, fontSize: 12 },
  selectedSportText: commonStyles.primaryButtonText,
  infoText: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 20 },
  btn: commonStyles.primaryButton,
  disabledBtn: { opacity: 0.65 },
  btnText: commonStyles.primaryButtonText }), [colors]);

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const [teamName, setTeamName] = useState('');
  const [sportId, setSportId] = useState<number | null>(null);
  const [homeArea, setHomeArea] = useState('');
  const [category, setCategory] = useState<TeamGenderCategory>('men');
  const [entityType, setEntityType] = useState<'team' | 'club'>('team');
  const [foundedYear, setFoundedYear] = useState('');
  const [website, setWebsite] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const rateLimit = useRateLimit({ actionKey: 'create_team', defaultCooldownSeconds: 30 });
  const selectedSport = sports.find((item) => item.id === sportId) ?? sports[0];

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
    const validation = createTeamSchema.safeParse({
      name,
      sportId: selectedSport.id,
      homeArea: homeArea.trim(),
      about: '',
      teamSize: selectedSport.default_team_size,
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
      const { data: createdId, error } = await supabase.rpc('create_team', {
        p_name: validation.data.name,
        p_sport_id: validation.data.sportId,
        p_home_area: validation.data.homeArea,
        p_about: formatCategoryTag(category),
        p_team_size: validation.data.teamSize,
        p_is_public: true,
        p_skill: 'intermediate',
        p_home_ground: null,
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
                  <Ionicons name={kind.icon as any} size={14} color={selected ? colors.background : colors.accent} />
                  <Text style={[styles.sportText, selected && styles.selectedSportText]}>{kind.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Home area</Text>
          <TextInput
            style={styles.input}
            value={homeArea}
            onChangeText={setHomeArea}
            placeholder="e.g. Baneshwor, Kathmandu"
            placeholderTextColor={colors.textMuted}
            maxLength={60}
          />

          <Text style={styles.label}>Team name</Text>
          <TextInput
            style={styles.input}
            value={teamName}
            onChangeText={setTeamName}
            placeholder="e.g. Baneshwor Strikers"
            placeholderTextColor={colors.textMuted}
            maxLength={40}
            returnKeyType="done"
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
                  onPress={() => setSportId(item.id)}
                  style={[styles.sportChip, selected && styles.selectedSportChip]}
                >
                  <Text style={[styles.sportText, selected && styles.selectedSportText]}>{item.name}</Text>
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
                    color={selected ? colors.background : colors.accent}
                  />
                  <Text style={[styles.sportText, selected && styles.selectedSportText]}>
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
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

