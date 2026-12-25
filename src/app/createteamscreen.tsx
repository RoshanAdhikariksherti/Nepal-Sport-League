import { friendlyError } from '@/lib/errors';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Button, ErrorState, IconButton, Input, Screen, ScreenHeader, Select, SwitchRow, TextArea, useToast, showToast } from '@/components/ui';
import {
  invalidateGroundsCache,
  TeamGroundSelector,
  type GroundSelectionValue,
} from '@/components/ground/GroundLocationActions';
import { formColumn } from '@/lib/responsive';
import { addGround } from '@/lib/realtime-service';
import { isValidCoordinates } from '@/lib/ground-location';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { invalidateTeams, invalidatePlayers, invalidateRpc } from '@/lib/queries';
import { useSports } from '@/lib/sports';
import { createTeamSchema } from '@/lib/schemas';
import { useRateLimit } from '@/hooks/use-rate-limit';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { control } from '@/theme/colors';
import { useTheme } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { formatCategoryTag, TeamGenderCategory } from '@/lib/team-category';

type SkillLevel = 'beginner' | 'intermediate' | 'pro';

export default function CreateTeamScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const toast = useToast();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        content: { flexGrow: 1, paddingTop: spacing.xs },
        logoCircle: {
          width: 84,
          height: 84,
          borderRadius: 42,
          backgroundColor: colors.surface,
          justifyContent: 'center',
          alignItems: 'center',
          alignSelf: 'center',
          marginBottom: spacing.xl,
        },
        logoText: { color: colors.accent, fontSize: fontSize.label, fontWeight: fontWeight.bold, marginTop: spacing.xs },
        sportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.base },
        sportChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.surface, minHeight: control.touchTargetMin, justifyContent: 'center' },
        selectedSportChip: { backgroundColor: colors.accent },
        sportText: { color: colors.textSecondary, fontSize: fontSize.small },
        selectedSportText: { color: colors.onPrimary, fontWeight: fontWeight.bold },
        sizeRow: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: colors.surface,
          borderRadius: radii.md2,
          padding: spacing.md,
          marginBottom: spacing.md,
          borderWidth: 1,
          borderColor: colors.border,
        },
        counterGroup: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
        counterVal: { color: colors.text, fontSize: fontSize.body, fontWeight: fontWeight.bold, minWidth: spacing.lg, textAlign: 'center' },
        sizeLabel: { color: colors.text, fontWeight: fontWeight.semibold, fontSize: fontSize.note },
        sizeSub: { color: colors.textMuted, fontSize: fontSize.caption },
        infoText: { color: colors.textMuted, fontSize: fontSize.small, lineHeight: 18, marginBottom: spacing.xl },
        selectRow: { flexGrow: 0, marginBottom: spacing.xs },
        selectRowContent: { gap: spacing.sm, paddingRight: spacing.base },
        selectField: { width: control.selectRowWidth, marginBottom: spacing.md },
        selectWideField: { width: control.selectRowWidth, marginBottom: spacing.md },
        savingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.md },
        savingText: { color: colors.textMuted, fontSize: fontSize.small },
      }),
    [colors, spacing, radii, fontSize, fontWeight],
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
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [areaError, setAreaError] = useState<string | null>(null);
  const { isOnline, refresh: refreshNetwork } = useNetworkStatus();
  const rateLimit = useRateLimit({ actionKey: 'create_team', defaultCooldownSeconds: 30 });
  const selectedSport = sports.find((item) => item.id === sportId) ?? sports[0];

  const minSize = selectedSport?.min_team_size ?? 1;
  const maxSize = selectedSport?.max_team_size ?? 30;
  const effectiveTeamSize = Math.min(
    maxSize,
    Math.max(minSize, teamSizeOverride ?? selectedSport?.default_team_size ?? 11),
  );

  const handleCreateTeam = async () => {
    if (isSaving) return;
    const setFieldError = (field: 'name' | 'area', message: string) => {
      if (field === 'name') {
        setNameError(message);
        setAreaError(null);
      } else {
        setAreaError(message);
        setNameError(null);
      }
      toast.warn(message);
    };
    if (!isOnline) {
      const msg = tx('You appear to be offline. Reconnect and try again.', 'तपाईं अफलाइन देखिनुहुन्छ। पुनः जडान गरी फेरि प्रयास गर्नुहोस्।');
      setSubmitError(msg);
      toast.error(msg, tx('Offline', 'अफलाइन'));
      return;
    }
    const name = teamName.trim();
    if (!name) {
      setFieldError('name', tx('Enter a name before creating your team.', 'टोली बनाउनु अघि नाम लेख्नुहोस्।'));
      return;
    }
    if (homeArea.trim().length < 2) {
      setFieldError('area', tx('Enter the area where your team usually plays.', 'तपाईंको टोली सामान्यतया खेल्ने क्षेत्र लेख्नुहोस्।'));
      return;
    }
    if (!isSupabaseConfigured) {
      toast.error(tx('Team creation is temporarily unavailable. Please try again later.', 'टोली बनाउने सुविधा अहिले उपलब्ध छैन। पछि फेरि प्रयास गर्नुहोस्।'), tx('Service unavailable', 'सेवा उपलब्ध छैन'));
      return;
    }
    if (!selectedSport) {
      toast.error(tx('Could not load the sports catalog. Check your connection and try again.', 'खेल सूची ल्याउन सकिएन। इन्टरनेट जडान हेरी फेरि प्रयास गर्नुहोस्।'), tx('Sports unavailable', 'खेल उपलब्ध छैन'));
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
      return;
    }

    if (rateLimit.isRateLimited) {
      showToast.info(
        tx(
          `Please wait ${rateLimit.formatRemainingTime()} before creating another team.`,
          `अर्को टोली बनाउनु अघि ${rateLimit.formatRemainingTime()} पर्खनुहोस्।`,
        ),
        tx('Slow down', 'अलि बिस्तारै'),
      );
      return;
    }

    setIsSaving(true);
    setSubmitError(null);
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
      setNameError(null);
      setAreaError(null);
      invalidateTeams();
      invalidatePlayers();
      invalidateRpc('list_my_teams');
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
      setSubmitError(errMsg);
      toast.error(errMsg, tx('Could not create team', 'टोली बनाउन सकिएन'));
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
            <IconButton
              icon="chevron-back"
              variant="ghost"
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
        <View style={[styles.sportRow, { marginTop: spacing.xs }]}>
          {[
            { id: 'team' as const, label: tx('Team / Squad', 'टोली / सम्भावित टोली'), icon: 'people-outline' as const },
            { id: 'club' as const, label: tx('Official Sports Club', 'आधिकारिक खेल क्लब'), icon: 'shield-checkmark-outline' as const },
          ].map((kind) => {
            const selected = entityType === kind.id;
            return (
              <Pressable
                key={kind.id}
                accessibilityRole="button"
                accessibilityLabel={kind.label}
                accessibilityState={{ selected }}
                onPress={() => setEntityType(kind.id)}
                style={({ pressed }) => [
                  styles.sportChip,
                  selected && styles.selectedSportChip,
                  { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name={kind.icon} size={control.iconSm} color={selected ? colors.onPrimary : colors.accent} />
                <Text style={[styles.sportText, selected && styles.selectedSportText]} numberOfLines={2}>{kind.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Input
          label={tx('Team name', 'टोलीको नाम')}
          required
          value={teamName}
          onChangeText={(text) => {
            setTeamName(text);
            if (nameError) setNameError(null);
          }}
          error={nameError}
          placeholder={tx('e.g. Baneshwor Strikers', 'जस्तै: बानेश्वर स्ट्राइकरस्')}
          maxLength={40}
        />

        <Input
          label={tx('Home area', 'घर क्षेत्र')}
          required
          value={homeArea}
          onChangeText={(text) => {
            setHomeArea(text);
            if (areaError) setAreaError(null);
          }}
          error={areaError}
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
            <IconButton
              icon="remove"
              variant="soft"
              size="sm"
              accessibilityLabel={tx('Decrease squad capacity', 'खेलाडी क्षमता घटाउनुहोस्')}
              disabled={effectiveTeamSize <= minSize}
              onPress={() => setTeamSizeOverride(Math.max(minSize, effectiveTeamSize - 1))}
            />
            <Text style={styles.counterVal}>{effectiveTeamSize}</Text>
            <IconButton
              icon="add"
              variant="soft"
              size="sm"
              accessibilityLabel={tx('Increase squad capacity', 'खेलाडी क्षमता बढाउनुहोस्')}
              disabled={effectiveTeamSize >= maxSize}
              onPress={() => setTeamSizeOverride(Math.min(maxSize, effectiveTeamSize + 1))}
            />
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

        <Text style={[styles.infoText, { marginTop: spacing.base }]}>
          {tx(
            'You will be the admin. Next, you can invite all your players and assign a coach or vice-captain.',
            'तपाईं प्रशासक हुनुहुनेछ। त्यसपछि सबै खेलाडीलाई निमन्त्रणा गरी प्रशिक्षक वा उप-कप्तान तोक्न सक्नुहुन्छ।',
          )}
        </Text>

        {!isOnline ? (
          <ErrorState
            title={tx('You are offline', 'तपाईं अफलाइन हुनुहुन्छ')}
            message={tx('Reconnect to the internet to create your team.', 'टोली बनाउन इन्टरनेटमा जडान हुनुहोस्।')}
            retryLabel={tx('Check connection', 'जडान जाँच्नुहोस्')}
            onRetry={refreshNetwork}
            style={{ marginTop: spacing.base }}
          />
        ) : null}

        {submitError ? (
          <ErrorState
            title={tx('Could not create team', 'टोली बनाउन सकिएन')}
            message={submitError}
            retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
            onRetry={handleCreateTeam}
            style={{ marginTop: spacing.base }}
          />
        ) : null}

        <Button
          block
          loading={isSaving}
          disabled={!isSupabaseConfigured || !isOnline}
          label={isSaving ? tx('Creating…', 'बनाउँदै…') : entityType === 'club' ? tx('Create official club', 'आधिकारिक क्लब बनाउनुहोस्') : tx('Create team', 'टोली बनाउनुहोस्')}
          onPress={handleCreateTeam}
        />
        {isSaving ? (
          <View style={styles.savingRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={styles.savingText}>
              {entityType === 'club'
                ? tx('Saving your club, please wait…', 'तपाईंको क्लब सुरक्षित गर्दै, कृपया पर्खनुहोस्…')
                : tx('Saving your team, please wait…', 'तपाईंको टोली सुरक्षित गर्दै, कृपया पर्खनुहोस्…')}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
