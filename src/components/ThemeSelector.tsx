import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useLanguage } from '@/lib/i18n';
import { useTheme, type ThemePreference } from '@/theme/theme-context';

type ThemeOption = {
  id: ThemePreference;
  name: string;
  nameNe: string;
  tagline: string;
  taglineNe: string;
  icon: string;
  /** Representative preview bands, rendered left→right in the swatch. */
  preview: string[];
};

const THEMES: ThemeOption[] = [
  { id: 'white', name: 'Light', nameNe: 'हल्का', tagline: 'Royal navy', taglineNe: 'रोयल नेभी', icon: 'sunny-outline', preview: ['#0A3068', '#3678BD', '#FFFFFF'] },
  { id: 'black', name: 'Dark', nameNe: 'अँध्यारो', tagline: 'Monochrome', taglineNe: 'मोनोक्रोम', icon: 'moon-outline', preview: ['#000000', '#0A0A0A', '#FFFFFF'] },
  {
    id: 'purple',
    name: 'Purple',
    nameNe: 'बैजनी',
    tagline: 'Ultra Luxury Dark',
    taglineNe: 'अल्ट्रा लक्जरी डार्क',
    icon: 'sparkles-outline',
    preview: ['#09090D', '#713BEE', '#FFFFFF'],
  },
];

export default function ThemeSelector() {
  const { colors, preference, setPreference } = useTheme();
  const { language } = useLanguage();
  const tx = (en: string, ne: string) => (language === 'ne' ? ne : en);

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <View style={[styles.headingIcon, { backgroundColor: colors.cardSubtle }]}>
          <Ionicons name="color-palette-outline" size={18} color={colors.primary} />
        </View>
        <View style={styles.headingCopy}>
          <Text style={[styles.title, { color: colors.cardText }]}>{tx('Appearance', 'रूपरंग')}</Text>
          <Text style={[styles.subtitle, { color: colors.mutedText }]}>{tx('Choose a theme for the app', 'एपको लागि थिम छान्नुहोस्')}</Text>
        </View>
      </View>

      <View style={styles.grid}>
        {THEMES.map((theme) => {
          const selected = preference === theme.id;
          const label = tx(theme.name, theme.nameNe);
          const tagline = tx(theme.tagline, theme.taglineNe);
          return (
            <TouchableOpacity
              key={theme.id}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label} — ${tagline}`}
              onPress={() => setPreference(theme.id)}
              activeOpacity={0.8}
              style={[
                styles.themeOption,
                {
                  backgroundColor: selected ? colors.cardSubtle : colors.cardBg,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <View style={[styles.swatch, { borderColor: colors.border }]}>
                {theme.preview.map((band) => (
                  <View key={band} style={[styles.swatchBand, { backgroundColor: band }]} />
                ))}
              </View>
              <View style={styles.themeCopy}>
                <Text style={[styles.themeName, { color: colors.cardText }]} numberOfLines={1}>
                  {label}
                </Text>
                <Text style={[styles.themeTagline, { color: colors.mutedText }]} numberOfLines={1}>
                  {tagline}
                </Text>
              </View>
              {selected ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} /> : null}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, marginBottom: 18 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headingIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  headingCopy: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  themeOption: {
    width: '48%', minWidth: 120, minHeight: 60, borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row',
    alignItems: 'center', gap: 10,
  },
  swatch: {
    width: 34, height: 34, borderRadius: 10, overflow: 'hidden',
    flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth,
  },
  swatchBand: { flex: 1, height: '100%' },
  themeCopy: { flex: 1 },
  themeName: { fontSize: 13, fontWeight: '700' },
  themeTagline: { fontSize: 11, marginTop: 1 },
});
