import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Button, Card, Screen, useToast } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { radii } from '@/theme/colors';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useAuthSession } from '@/lib/auth-session';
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

const chipStyles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { fontSize: 12, fontStyle: 'italic' },
});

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
  const colors = useThemeColors();

  if (disabled) return <Text style={[chipStyles.hint, { color: colors.textMuted }]}>{disabledHint}</Text>;

  return (
    <View style={chipStyles.row}>
      {options.map((option) => {
        const active = option === value;
        return (
          <TouchableOpacity
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: radii.pill,
              borderWidth: 1,
              backgroundColor: active ? colors.primary : colors.surface,
              borderColor: active ? colors.primary : colors.border,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: active ? '700' : '500', color: active ? colors.onPrimary : colors.textSecondary }}>
              {option}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={{ fontSize: 10.5, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.textSecondary, marginBottom: 8 }}>
        {label}{required ? ' *' : ''}
      </Text>
      {children}
    </View>
  );
}

export default function LocationSelectScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const toast = useToast();
  const { session } = useAuthSession();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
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
      } catch {
        // Ignore malformed cache
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const styles = useMemo(() => StyleSheet.create({
    page: { paddingHorizontal: 16, paddingBottom: 16 },
    headerTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    stepPill: {
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radii.pill,
      backgroundColor: colors.primaryLight,
    },
    stepText: { fontSize: 11, fontWeight: '700', color: colors.primary },
    gpsBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: radii.md,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.primary,
      marginBottom: 16,
    },
    gpsBtnText: { fontSize: 13, fontWeight: '700', color: colors.primary },
    path: {
      marginTop: 4,
      padding: 12,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceMuted ?? colors.surface,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
    },
    pathText: { flex: 1, fontSize: 12, lineHeight: 17, color: colors.textSecondary },
    footer: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  }), [colors]);

  const districts = pick.province ? districtsOf(pick.province).map((d) => d.name) : [];
  const municipalities =
    pick.province && pick.district
      ? localLevelsOf(pick.province, pick.district).map((l) => l.name)
      : [];
  const wards =
    pick.province && pick.district && pick.municipality
      ? wardsOf(pick.province, pick.district, pick.municipality).map(
          (n) => `Ward ${String(n).padStart(2, '0')}`,
        )
      : [];

  const pathParts = [pick.province, pick.district, pick.municipality, pick.ward].filter(Boolean);
  const canSave = Boolean((pick.province && pick.district) || pick.coords);

  const handleDetectGps = async () => {
    setLocating(true);
    const res = await getCurrentPositionOnce();
    setLocating(false);
    if (res.ok) {
      setPick((prev) => ({ ...prev, coords: res.location }));
      toast.success(
        `GPS locked (${formatCoordinates(res.location.latitude, res.location.longitude, 4)})`,
      );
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
    try {
      await AsyncStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(pick));
      if (isSupabaseConfigured && session?.user) {
        const label =
          [pick.municipality || pick.district, pick.ward].filter(Boolean).join(', ') ||
          (pick.coords ? `GPS ${formatCoordinates(pick.coords.latitude, pick.coords.longitude, 3)}` : '');
        if (label.length >= 2) {
          const { error } = await supabase
            .from('profile_areas')
            .upsert({ user_id: session.user.id, area_label: label.slice(0, 60), show_area: true });
          if (error) throw error;
        }
      }
      toast.success('Playing location saved!');
    } catch (cause) {
      // The onboarding must not deadlock on a profile write — keep going locally.
      void writeDiagnosticLog('location.save', cause);
    } finally {
      setSaving(false);
      await finishSetup();
    }
  };

  return (
    <Screen
      header={
        <View style={styles.page}>
          <View style={styles.headerTop}>
            <View style={styles.stepPill}>
              <Text style={styles.stepText}>{tx('Step 3 of 4', 'चरण ४ मध्ये ३')}</Text>
            </View>
            {router.canGoBack() ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{tx('Where do you play?', 'तपाईं कहाँ खेल्नुहुन्छ?')}</Text>
          <Text style={{ fontSize: 13, marginTop: 4, color: colors.textSecondary }}>
            {tx('Province → District → Municipality → Ward, or detect via GPS.', 'प्रदेश → जिल्ला → नगरपालिका → वडा, वा GPS बाट पत्ता लगाउनुहोस्।')}
          </Text>
        </View>
      }
    >
      <Card style={{ marginHorizontal: 16 }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Detect my current GPS location"
          style={styles.gpsBtn}
          disabled={locating}
          onPress={() => void handleDetectGps()}
        >
          <Ionicons name="locate" size={16} color={colors.primary} />
          <Text style={styles.gpsBtnText}>
            {locating
              ? tx('Detecting Live GPS...', 'प्रत्यक्ष GPS पत्ता लगाउँदै...')
              : pick.coords
                ? `GPS Locked: ${formatCoordinates(pick.coords.latitude, pick.coords.longitude, 4)}`
                : tx('Use My Current GPS Location', 'मेरो वर्तमान GPS स्थान प्रयोग गर्नुहोस्')}
          </Text>
        </TouchableOpacity>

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
        <Button label={tx('Save & continue', 'सुरक्षित गर्नुहोस् र अगाडि बढ्नुहोस्')} variant="primary" size="lg" disabled={!canSave} loading={saving} onPress={() => void handleSave()} />
        <Button label={tx('Skip for now', 'अहिलेका लागि छोड्नुहोस्')} variant="ghost" size="sm" onPress={() => void finishSetup()} />
      </View>
    </Screen>
  );
}
