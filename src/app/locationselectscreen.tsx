import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Screen, Button, Card } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { radii } from '@/theme/colors';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuthSession } from '@/lib/auth-session';
import { writeDiagnosticLog } from '@/lib/diagnostics';

const PROVINCES = ['Koshi', 'Madhesh', 'Bagmati', 'Gandaki', 'Lumbini', 'Karnali', 'Sudurpashchim'];

const GEO: Record<string, Record<string, string[]>> = {
  Bagmati: {
    Kathmandu: ['Kathmandu Metropolitan City', 'Tokha Municipality', 'Budhanilkantha Municipality', 'Chandragiri Municipality'],
    Lalitpur: ['Lalitpur Metropolitan City', 'Godawari Municipality', 'Budhanilkantha Municipality'],
    Bhaktapur: ['Bhaktapur Municipality', 'Suryabinayak Municipality'],
    Chitwan: ['Bharatpur Metropolitan City', 'Ratnanagar Municipality'],
  },
  Gandaki: {
    Kaski: ['Pokhara Metropolitan City', 'Annapurna Municipality'],
    Syangja: ['Putalibazar Municipality'],
    Tanahun: ['Dordi Municipality'],
  },
  Lumbini: {
    Rupandehi: ['Butwal Sub-Metropolitan City', 'Siddharthanagar Municipality'],
    Nawalparasi: ['Ramnagar Municipality'],
  },
  Koshi: {
    Morang: ['Biratnagar Metropolitan City', 'Urlabari Municipality'],
    Sunsari: ['Itahari Municipality'],
  },
  Madhesh: { Dhanusha: ['Janakpur Metropolitan City', 'Ganeshthari Municipality'] },
  Karnali: { Surkhet: ['Birendranagar Municipality'] },
  Sudurpashchim: { Kailali: ['Dhangadhi Sub-Metropolitan City'] },
};

const WARDS = Array.from({ length: 10 }, (_, i) => `Ward ${String(i + 1).padStart(2, '0')}`);

const LOCATION_STORAGE_KEY = 'nepal-sport-league:location';

type LocationPick = {
  province: string;
  district: string;
  municipality: string;
  ward: string;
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
  const { session } = useAuthSession();
  const [saving, setSaving] = useState(false);
  const [pick, setPick] = useState<LocationPick>({ province: '', district: '', municipality: '', ward: '' });

  const styles = useMemo(() => StyleSheet.create({
    page: { paddingHorizontal: 16, paddingBottom: 16 },
    stepPill: {
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radii.pill,
      backgroundColor: colors.primaryLight,
      marginBottom: 12,
    },
    stepText: { fontSize: 11, fontWeight: '700', color: colors.primary },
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

  const districts = pick.province ? Object.keys(GEO[pick.province] ?? {}) : [];
  const municipalities = pick.province && pick.district ? GEO[pick.province]?.[pick.district] ?? [] : [];

  const pathParts = [pick.province, pick.district, pick.municipality, pick.ward].filter(Boolean);
  const canSave = Boolean(pick.province && pick.district);

  const setProvince = (province: string) => setPick({ province, district: '', municipality: '', ward: '' });
  const setDistrict = (district: string) => setPick((prev) => ({ ...prev, district, municipality: '', ward: '' }));
  const setMunicipality = (municipality: string) => setPick((prev) => ({ ...prev, municipality, ward: '' }));
  const setWard = (ward: string) => setPick((prev) => ({ ...prev, ward }));

  const handleSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      await AsyncStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(pick));
      if (isSupabaseConfigured && session?.user) {
        const label = [pick.municipality || pick.district, pick.ward].filter(Boolean).join(', ');
        if (label.length >= 2) {
          const { error } = await supabase
            .from('profile_areas')
            .upsert({ user_id: session.user.id, area_label: label.slice(0, 60), show_area: true });
          if (error) throw error;
        }
      }
    } catch (cause) {
      // The onboarding must not deadlock on a profile write — keep going locally.
      void writeDiagnosticLog('location.save', cause);
    } finally {
      setSaving(false);
      router.replace('/(tabs)/home');
    }
  };

  return (
    <Screen
      header={
        <View style={styles.page}>
          <View style={styles.stepPill}>
            <Text style={styles.stepText}>Step 3 of 4</Text>
          </View>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>Where do you play?</Text>
          <Text style={{ fontSize: 13, marginTop: 4, color: colors.textSecondary }}>
            Province → District → Municipality → Ward → Venue.
          </Text>
        </View>
      }
    >
      <Card style={{ marginHorizontal: 16 }}>
        <Field label="Province" required>
          <ChipRow options={PROVINCES} value={pick.province || null} onChange={setProvince} />
        </Field>
        <Field label="District" required>
          <ChipRow
            options={districts}
            value={pick.district || null}
            onChange={setDistrict}
            disabled={!pick.province}
            disabledHint="Select a province first."
          />
        </Field>
        <Field label="Municipality">
          <ChipRow
            options={municipalities}
            value={pick.municipality || null}
            onChange={setMunicipality}
            disabled={!pick.district}
            disabledHint="Select a district first."
          />
        </Field>
        <Field label="Ward">
          <ChipRow
            options={WARDS}
            value={pick.ward || null}
            onChange={setWard}
            disabled={!pick.municipality}
            disabledHint="Select a municipality first."
          />
        </Field>
        <View style={styles.path}>
          <Ionicons name="location-outline" size={15} color={colors.primary} style={{ marginTop: 1 }} />
          <Text style={styles.pathText}>
            {pathParts.length ? pathParts.join('  ›  ') : 'Select a province to begin.'}
          </Text>
        </View>
      </Card>

      <View style={styles.footer}>
        <Button label="Save & continue" variant="primary" size="lg" disabled={!canSave} loading={saving} onPress={() => void handleSave()} />
        <Button label="Skip for now" variant="ghost" size="sm" onPress={() => router.replace('/(tabs)/home')} />
      </View>
    </Screen>
  );
}
