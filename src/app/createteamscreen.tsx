import { friendlyError } from '@/lib/errors';
import { useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Button, Input, Screen, ScreenHeader, Select, SwitchRow, TextArea, useToast } from '@/components/ui';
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
import { useLanguage } from '@/lib/i18n';
import { formatCategoryTag, TeamGenderCategory } from '@/lib/team-category';

type SkillLevel = 'beginner' | 'intermediate' | 'pro';

export default function CreateTeamScreen() {
  const colors = useThemeColors();
  const toast = useToast();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        content: { flexGrow: 1, paddingTop: 4 },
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
          borderWidth: 1,
          borderColor: colors.border,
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
        sizeLabel: { color: colors.text, fontWeight: '600', fontSize: 13 },
        sizeSub: { color: colors.textMuted, fontSize: 11 },
        infoText: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 20 },
        selectRow: { flexGrow: 0, marginBottom: 6 },
        selectRowContent: { gap: 10, paddingRight: 16 },
        selectField: { width: 160, marginBottom: 12 },
        selectWideField: { width: 160, marginBottom: 12 },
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
      toast.warn(tx('Enter a name before creating your team.', 'टोली बनाउनु अघि नाम लेख्नुहोस्।'), tx('Team name required', 'टोलीको नाम आवश्यक'));
      Alert.alert(tx('Team name required', 'टोलीको नाम आवश्यक'), tx('Enter a name before creating your team.', 'टोली बनाउनु अघि नाम लेख्नुहोस्।'));
      return;
    }
    if (homeArea.trim().length < 2) {
      toast.warn(tx('Enter the area where your team usually plays.', 'तपाईंको टोली सामान्यतया खेल्ने क्षेत्र लेख्नुहोस्।'), tx('Home area required', 'घर क्षेत्र आवश्यक'));
      Alert.alert(tx('Home area required', 'घर क्षेत्र आवश्यक'), tx('Enter the area where your team usually plays.', 'तपाईंको टोली सामान्यतया खेल्ने क्षेत्र लेख्नुहोस्।'));
      return;
    }
    if (!isSupabaseConfigured) {
      toast.error(tx('Team creation is temporarily unavailable. Please try again later.', 'टोली बनाउने सुविधा अहिले उपलब्ध छैन। पछि फेरि प्रयास गर्नुहोस्।'), tx('Service unavailable', 'सेवा उपलब्ध छैन'));
      Alert.alert(tx('Service unavailable', 'सेवा उपलब्ध छैन'), tx('Team creation is temporarily unavailable. Please try again later.', 'टोली बनाउने सुविधा अहिले उपलब्ध छैन। पछि फेरि प्रयास गर्नुहोस्।'));
      return;
    }
    if (!selectedSport) {
      toast.error(tx('Could not load the sports catalog. Check your connection and try again.', 'खेल सूची ल्याउन सकिएन। इन्टरनेट जडान हेरी फेरि प्रयास गर्नुहोस्।'), tx('Sports unavailable', 'खेल उपलब्ध छैन'));
      Alert.alert(tx('Sports unavailable', 'खेल उपलब्ध छैन'), tx('Could not load the sports catalog. Check your connection and try again.', 'खेल सूची ल्याउन सकिएन। इन्टरनेट जडान हेरी फेरि प्रयास गर्नुहोस्।'));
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
      const msg = validation.error.issues[0]?.message ?? tx('Review the information and try again.', 'दिइएको जानकारी हेरी फेरि प्रयास गर्नुहोस्।');
      toast.warn(msg, tx('Check your team details', 'तपाईंको टोली विवरण जाँच्नुहोस्'));
      Alert.alert(tx('Check your team details', 'तपाईंको टोली विवरण जाँच्नुहोस्'), msg);
      return;
    }

    if (rateLimit.isRateLimited) {
      Alert.alert(
        tx('Slow down', 'अलि बिस्तारै'),
        tx(
          `Please wait ${rateLimit.formatRemainingTime()} before creating another team.`,
          `अर्को टोली बनाउनु अघि ${rateLimit.formatRemainingTime()} पर्खनुहोस्।`,
        ),
      );
      return;
    }

    setIsSaving(true);
    try {
      const hasCoords = isValidCoordinates(groundSelection.lat, groundSelection.lng);
      const cleanGroundName = groundSelection.groundName.trim();
      let groundRegistered = true;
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
        }).catch(() => { groundRegistered = false; });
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
          ? tx(
              `Official Sports Club "${name}" created! Invite your players now.`,
              `आधिकारिक खेल क्लब "${name}" बन्यो! अब आफ्ना खेलाडीहरूलाई निमन्त्रणा गर्नुहोस्।`,
            )
          : tx(
              `Team "${name}" created! Invite your squad now.`,
              `टोली "${name}" बन्यो! अब आफ्ना खेलाडीहरूलाई निमन्त्रणा गर्नुहोस्।`,
            ),
        entityType === 'club' ? tx('Club Created', 'क्लब बन्यो') : tx('Team Created', 'टोली बन्यो'),
      );
      if (!groundRegistered) {
        toast.info(
          tx('Team created, but the new home ground could not be saved. You can add it later.', 'टोली बन्यो, तर नयाँ घर मैदान सुरक्षित गर्न सकिएन। पछि थप्न सक्नुहुन्छ।'),
          tx('Ground not saved', 'मैदान सुरक्षित भएन'),
        );
      }
      if (createdId) {
        navigation.navigate('TeamInvite', { teamId: String(createdId), newTeam: '1' });
      } else {
        navigation.navigate('MyTeams');
      }
    } catch (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, tx('Could not create team', 'टोली बनाउन सकिएन'));
      Alert.alert(tx('Could not create team', 'टोली बनाउन सकिएन'), errMsg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={entityType === 'club' ? tx('Register your sports club', 'आफ्नो खेल क्लब दर्ता गर्नुहोस्') : tx('Create your team', 'आफ्नो टोली बनाउनुहोस्')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
          }
        />
      }
    >
      <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">
        <View style={styles.logoCircle}>
          <Ionicons name={entityType === 'club' ? 'shield-checkmark' : 'people'} size={30} color={colors.accent} />
          <Text style={styles.logoText}>{entityType === 'club' ? tx('CLUB', 'क्लब') : tx('TEAM', 'टोली')}</Text>
        </View>

        <Text style={styles.sizeLabel}>{tx('Presence type', 'उपस्थिति प्रकार')}</Text>
        <View style={[styles.sportRow, { marginTop: 6 }]}>
          {[
            { id: 'team' as const, label: tx('Team / Squad', 'टोली / सम्भावित टोली'), icon: 'people-outline' },
            { id: 'club' as const, label: tx('Official Sports Club', 'आधिकारिक खेल क्लब'), icon: 'shield-checkmark-outline' },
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

        <Input
          label={tx('Team name', 'टोलीको नाम')}
          required
          value={teamName}
          onChangeText={setTeamName}
          placeholder={tx('e.g. Baneshwor Strikers', 'जस्तै: बानेश्वर स्ट्राइकरस्')}
          maxLength={40}
        />

        <Input
          label={tx('Home area', 'घर क्षेत्र')}
          required
          value={homeArea}
          onChangeText={setHomeArea}
          placeholder={tx('e.g. Baneshwor, Kathmandu', 'जस्तै: बानेश्वर, काठमाडौं')}
          maxLength={60}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.selectRow}
          contentContainerStyle={styles.selectRowContent}
        >
          <Select
            label={tx('Sport', 'खेल')}
            placeholder={tx('Select sport', 'खेल छान्नुहोस्')}
            searchable
            style={styles.selectField}
            value={selectedSport ? String(selectedSport.id) : null}
            options={sports.map((item) => ({ value: String(item.id), label: item.name }))}
            onChange={(v) => {
              setSportId(Number(v));
              setTeamSizeOverride(null);
            }}
          />
          <Select
            label={tx('Skill level', 'सीप स्तर')}
            placeholder={tx('Select skill', 'सीप छान्नुहोस्')}
            style={styles.selectField}
            value={skill}
            options={[
              { value: 'beginner', label: tx('Beginner', 'नयाँ') },
              { value: 'intermediate', label: tx('Intermediate', 'मध्यम') },
              { value: 'pro', label: tx('Pro', 'पेशावर') },
            ]}
            onChange={(v) => setSkill(v as SkillLevel)}
          />
          <Select
            label={tx('Division / Gender', 'विभाग / लिङ्ग')}
            placeholder={tx('Select division', 'विभाग छान्नुहोस्')}
            style={styles.selectWideField}
            value={category}
            options={[
              { value: 'men', label: tx("Men's Team", 'पुरुष टोली'), icon: 'male' },
              { value: 'women', label: tx("Women's Team", 'महिला टोली'), icon: 'female' },
              { value: 'coed', label: tx('Co-ed / Mixed', 'मिश्रित टोली'), icon: 'people' },
            ]}
            onChange={(v) => setCategory(v as TeamGenderCategory)}
          />
        </ScrollView>

        <View style={styles.sizeRow}>
          <View>
            <Text style={styles.sizeLabel}>{tx('Squad capacity', 'खेलाडी क्षमता')}</Text>
            <Text style={styles.sizeSub}>
              {tx(
                `Allowed for ${selectedSport?.name ?? 'sport'}: ${minSize}–${maxSize} players`,
                `${selectedSport?.name ?? 'खेल'} को लागि अनुमति: ${minSize}–${maxSize} खेलाडी`,
              )}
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

        <TextArea
          label={tx('About team (optional)', 'टोलीबारे (वैकल्पिक)')}
          value={aboutText}
          onChangeText={setAboutText}
          placeholder={tx('Describe your play schedule, style, or goals', 'आफ्नो खेल समयशैली, शैली वा लक्ष्यहरू वर्णन गर्नुहोस्')}
          maxLength={220}
        />

        <SwitchRow
          label={tx('Public team', 'सार्वजनिक टोली')}
          sublabel={tx('Visible in team search & directory', 'टोली खोज र निर्देशिका देखिन्छ')}
          value={isPublic}
          onValueChange={setIsPublic}
        />

        {entityType === 'club' ? (
          <>
            <Input
              label={tx('Founded year (optional)', 'स्थापना वर्ष (वैकल्पिक)')}
              value={foundedYear}
              onChangeText={setFoundedYear}
              placeholder={tx('e.g. 2018', 'जस्तै: २०१८')}
              keyboardType="number-pad"
              maxLength={4}
            />
            <Input
              label={tx('Club website or social page (optional)', 'क्लब वेबसाइट वा सामाजिक पृष्ठ (वैकल्पिक)')}
              value={website}
              onChangeText={setWebsite}
              placeholder={tx('e.g. https://facebook.com/yourclub', 'जस्तै: https://facebook.com/yourclub')}
              autoCapitalize="none"
              maxLength={120}
            />
          </>
        ) : null}

        <Text style={[styles.infoText, { marginTop: 16 }]}>
          {tx(
            'You will be the admin. Next, you can invite all your players and assign a coach or vice-captain.',
            'तपाईं प्रशासक हुनुहुनेछ। त्यसपछि सबै खेलाडीलाई निमन्त्रणा गरी प्रशिक्षक वा उप-कप्तान तोक्न सक्नुहुन्छ।',
          )}
        </Text>

        <Button
          block
          loading={isSaving}
          disabled={!isSupabaseConfigured}
          label={isSaving ? tx('Creating…', 'बनाउँदै…') : entityType === 'club' ? tx('Create official club', 'आधिकारिक क्लब बनाउनुहोस्') : tx('Create team', 'टोली बनाउनुहोस्')}
          onPress={handleCreateTeam}
        />
      </ScrollView>
    </Screen>
  );
}
