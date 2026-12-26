import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Button, Card, Chip, ChipGroup, Field, BackButton, Screen, useToast } from '@/components/ui';
import { useTheme } from '@/theme/theme-context';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useAuthSession } from '@/lib/auth-session';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { markOnboardingComplete } from '@/hooks/onboarding-state';
import { completeOnboardingRpc } from '@/lib/rpc';
import { districtsOf, localLevelsOf, PROVINCES, wardsOf } from '@/lib/nepal-geo';
import { formatCoordinates, getCurrentPositionOnce, type GeoPoint } from '@/lib/ground-location';
import { useLanguage } from '@/lib/i18n';

const LOCATION_STORAGE_KEY = 'nepal-sport-league:location';

type LocationPick = {
  province: string;
  district: string;
  municipality: string;
  ward: string;
  coords?: GeoPoint | null;
};

function ChipRow({
  options,
  value,
  onChange,
  disabled,
  disabledHint,
}: {
  options: string[];
  value: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  disabledHint?: string;
}) {
  const { colors, fontSize, fontWeight } = useTheme();

  if (disabled) {
    return (
      <Text style={{ color: colors.textMuted, fontSize: fontSize.note, fontWeight: fontWeight.medium }}>
        {disabledHint}
      </Text>
    );
  }

  return (
    <ChipGroup>
      {options.map((option) => (
        <Chip key={option} label={option} selected={option === value} onPress={() => onChange(option)} />
      ))}
    </ChipGroup>
  );
}

export default function LocationSelectScreen() {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { session } = useAuthSession();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pick, setPick] = useState<LocationPick>({
    province: '',
    district: '',
    municipality: '',
    ward: '',
    coords: null,
  });

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(LOCATION_STORAGE_KEY).then((raw) => {
      if (!active || !raw) return;
      try {
        const parsed = JSON.parse(raw) as Partial<LocationPick>;
        setPick({
          province: typeof parsed.province === 'string' ? parsed.province : '',
          district: typeof parsed.district === 'string' ? parsed.district : '',
          municipality: typeof parsed.municipality === 'string' ? parsed.municipality : '',
          ward: typeof parsed.ward === 'string' ? parsed.ward : '',
          coords: parsed.coords ?? null,
        });
      } catch (error) {
        console.error('[locationselect] failed to parse cached location', error);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const styles = useMemo(() => StyleSheet.create({
    page: { paddingHorizontal: spacing.base, paddingBottom: spacing.base },
    headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
    title: { fontSize: fontSize.h1, fontWeight: fontWeight.extrabold, color: colors.text },
    subtitle: { fontSize: fontSize.note, marginTop: 4, color: colors.textSecondary },
    path: {
      marginTop: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceMuted ?? colors.surface,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    pathText: { flex: 1, fontSize: fontSize.note, lineHeight: 17, color: colors.textSecondary },
    footer: { paddingHorizontal: spacing.base, paddingBottom: spacing.xl, gap: spacing.md },
  }), [colors, spacing, radii, fontSize, fontWeight]);

  const districts = useMemo(
    () => (pick.province ? districtsOf(pick.province).map((d) => d.name) : []),
    [pick.province],
  );
  const municipalities = useMemo(
    () =>
      pick.province && pick.district
        ? localLevelsOf(pick.province, pick.district).map((l) => l.name)
        : [],
    [pick.province, pick.district],
  );
  const wards = useMemo(
    () =>
      pick.province && pick.district && pick.municipality
        ? wardsOf(pick.province, pick.district, pick.municipality).map(
            (n) => `Ward ${String(n).padStart(2, '0')}`,
          )
        : [],
    [pick.province, pick.district, pick.municipality],
  );

  const pathParts = [pick.province, pick.district, pick.municipality, pick.ward].filter(Boolean);
  const canSave = Boolean((pick.province && pick.district) || pick.coords);

  const handleDetectGps = async () => {
    setLocating(true);
    const res = await getCurrentPositionOnce();
    setLocating(false);
    if (res.ok) {
      setPick((prev) => ({ ...prev, coords: res.location }));
      toast.success(`GPS locked (${formatCoordinates(res.location.latitude, res.location.longitude, 4)})`);
    } else {
      toast.error(res.message, 'Location Unavailable');
    }
  };

  const finishSetup = async () => {
    if (isSupabaseConfigured && session?.user) {
      // Server-side onboarding gate for referral rewards. Never blocks the user.
      const { error } = await completeOnboardingRpc();
      if (error) void writeDiagnosticLog('onboarding.complete', error);
    }
    await markOnboardingComplete();
    router.replace('/(tabs)/home');
  };

  const setProvince = (province: string) =>
    setPick((prev) => ({ ...prev, province, district: '', municipality: '', ward: '' }));
  const setDistrict = (district: string) =>
    setPick((prev) => ({ ...prev, district, municipality: '', ward: '' }));
  const setMunicipality = (municipality: string) =>
    setPick((prev) => ({ ...prev, municipality, ward: '' }));
  const setWard = (ward: string) => setPick((prev) => ({ ...prev, ward }));

  const handleSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    let saved = false;
    try {
      await AsyncStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(pick));
      if (isSupabaseConfigured && session?.user && isOnline) {
        const label =
          [pick.municipality || pick.district, pick.ward].filter(Boolean).join(', ') ||
          (pick.coords ? `GPS ${formatCoordinates(pick.coords.latitude, pick.coords.longitude, 3)}` : '');
        if (label.length < 2) {
          throw new Error(
            tx(
              'Please select a valid playing location before saving.',
              'सुरक्षित गर्नु अघि कृपया मान्य खेल्ने स्थान छान्नुहोस्।',
            ),
          );
        }
        // save_profile is SECURITY DEFINER and preserves any existing show_area
        // privacy preference (new rows default to show_area = true).
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('display_name')
          .eq('id', session.user.id)
          .maybeSingle();
        if (profileError) throw profileError;

        const displayName = (profile?.display_name ?? '').trim();
        if (displayName.length < 2) {
          throw new Error(
            tx(
              'Please complete your display name before saving your location.',
              'स्थान सुरक्षित गर्नु अघि कृपया आफ्नो नाम (display name) पूरा गर्नुहोस्।',
            ),
          );
        }

        const { error } = await supabase.rpc('save_profile', {
          p_display_name: displayName.slice(0, 40),
          p_area: label.slice(0, 60),
        });
        if (error) throw error;
        toast.success(tx('Playing location saved!', 'खेल्ने स्थान सुरक्षित भयो!'));
      } else if (isSupabaseConfigured && session?.user && !isOnline) {
        toast.success(tx('Location saved on this device.', 'स्थान यो यन्त्रमा सुरक्षित भयो।'));
      } else {
        toast.success(tx('Playing location saved!', 'खेल्ने स्थान सुरक्षित भयो!'));
      }
      saved = true;
    } catch (cause) {
      void writeDiagnosticLog('location.save', cause);
      const message =
        cause instanceof Error && cause.message
          ? cause.message
          : tx('Could not save your playing location.', 'तपाईंको खेल्ने स्थान सुरक्षित गर्न सकिएन।');
      toast.error(message, tx('Location Save Failed', 'स्थान सुरक्षित गर्न असफल'));
    } finally {
      setSaving(false);
    }
    if (saved) {
      await finishSetup();
    }
  };

  return (
    <Screen
      header={
        <View style={styles.page}>
          <View style={styles.headerTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{tx('Where do you play?', 'तपाईं कहाँ खेल्नुहुन्छ?')}</Text>
              <Text style={styles.subtitle}>
                {tx('Province → District → Municipality → Ward, or detect via GPS.', 'प्रदेश → जिल्ला → नगरपालिका → वडा, वा GPS बाट पत्ता लगाउनुहोस्।')}
              </Text>
            </View>
            <BackButton fallback="/(tabs)/home" />
          </View>
        </View>
      }
    >
      {!isOnline && (
        <View
          style={[styles.path, { backgroundColor: colors.warningSoft, marginBottom: spacing.md }]}
          accessibilityRole="alert"
        >
          <Ionicons name="cloud-offline-outline" size={16} color={colors.warningAccent} />
          <Text style={[styles.pathText, { color: colors.warningAccent }]}>
            {tx('You are offline. Your location is saved on this device; it will sync when you reconnect.', 'तपाईं अफलाइन हुनुहुन्छ। स्थान यो यन्त्रमा सुरक्षित हुन्छ; जोडिँदा सिंक हुनेछ।')}
          </Text>
        </View>
      )}

      <Card>
        <Button
          label={
            locating
              ? tx('Detecting Live GPS...', 'प्रत्यक्ष GPS पत्ता लगाउँदै...')
              : pick.coords
                ? `GPS Locked: ${formatCoordinates(pick.coords.latitude, pick.coords.longitude, 4)}`
                : tx('Use My Current GPS Location', 'मेरो वर्तमान GPS स्थान प्रयोग गर्नुहोस्')
          }
          variant="soft"
          size="md"
          block
          icon="locate"
          onPress={() => void handleDetectGps()}
          loading={locating}
          disabled={locating}
          accessibilityLabel={tx('Detect my current GPS location', 'मेरो वर्तमान GPS स्थान पत्ता लगाउनुहोस्')}
        />
        {locating ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              marginTop: spacing.sm,
            }}
          >
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={{ color: colors.textMuted, fontSize: fontSize.note }}>
              {tx('Reading your GPS signal…', 'तपाईंको GPS संकेत पढ्दै…')}
            </Text>
          </View>
        ) : null}

        <View style={{ marginTop: spacing.base }}>
          <Field label={tx('Province', 'प्रदेश')} required={!pick.coords}>
            <ChipRow options={PROVINCES} value={pick.province || null} onChange={setProvince} />
          </Field>
          <Field label={tx('District', 'जिल्ला')} required={!pick.coords}>
            <ChipRow
              options={districts}
              value={pick.district || null}
              onChange={setDistrict}
              disabled={!pick.province}
              disabledHint={tx('Select a province first.', 'पहिले प्रदेश चयन गर्नुहोस्।')}
            />
          </Field>
          <Field label={tx('Municipality', 'नगरपालिका')}>
            <ChipRow
              options={municipalities}
              value={pick.municipality || null}
              onChange={setMunicipality}
              disabled={!pick.district}
              disabledHint={tx('Select a district first.', 'पहिले जिल्ला चयन गर्नुहोस्।')}
            />
          </Field>
          <Field label={tx('Ward', 'वडा')}>
            <ChipRow
              options={wards}
              value={pick.ward || null}
              onChange={setWard}
              disabled={!pick.municipality}
              disabledHint={tx('Select a municipality first.', 'पहिले नगरपालिका चयन गर्नुहोस्।')}
            />
          </Field>
        </View>

        <View style={styles.path}>
          <Ionicons name="location-outline" size={15} color={colors.primary} style={{ marginTop: 1 }} />
          <Text style={styles.pathText}>
            {pathParts.length
              ? pathParts.join('  ›  ')
              : pick.coords
                ? `GPS coordinates ready (${formatCoordinates(pick.coords.latitude, pick.coords.longitude, 4)})`
                : tx('Select a province or tap GPS to begin.', 'सुरु गर्न प्रदेश चयन गर्नुहोस् वा GPS थिच्नुहोस्।')}
          </Text>
        </View>
      </Card>

      <View style={styles.footer}>
        <Button
          label={tx('Save & continue', 'सुरक्षित गर्नुहोस् र अगाडि बढ्नुहोस्')}
          variant="primary"
          size="lg"
          block
          disabled={!canSave}
          loading={saving}
          onPress={() => void handleSave()}
        />
        <Button
          label={tx('Skip for now', 'अहिलेका लागि छोड्नुहोस्')}
          variant="ghost"
          size="md"
          onPress={() => void finishSetup()}
        />
      </View>
    </Screen>
  );
}
