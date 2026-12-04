import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useTheme } from '@/theme/theme-context';
import type { ThemeName } from '@/theme/colors';

const THEMES: { id: ThemeName; name: string; color: string; icon: string }[] = [
  { id: 'nsl', name: 'NSL', color: '#1D5FBF', icon: 'shield-checkmark-outline' },
  { id: 'purple', name: 'Purple', color: '#A855F7', icon: 'color-wand-outline' },
  { id: 'red', name: 'Red', color: '#EF4444', icon: 'flame-outline' },
  { id: 'blue', name: 'Blue', color: '#06B6D4', icon: 'water-outline' },
  { id: 'white', name: 'White', color: '#2563EB', icon: 'sunny-outline' },
  { id: 'orange', name: 'Orange', color: '#F97316', icon: 'sunny-outline' },
  { id: 'black', name: 'Black', color: '#64748B', icon: 'moon-outline' },
];

export default function ThemeSelector() {
  const { colors, name, setPreference } = useTheme();

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <View style={[styles.headingIcon, { backgroundColor: colors.glassSubtle }]}>
          <Ionicons name="color-palette-outline" size={18} color={colors.primary} />
        </View>
        <View style={styles.headingCopy}>
          <Text style={[styles.title, { color: colors.cardText }]}>Appearance</Text>
          <Text style={[styles.subtitle, { color: colors.mutedText }]}>Choose a theme for the app</Text>
        </View>
      </View>

      <View style={styles.grid}>
        {THEMES.map((theme) => {
          const selected = name === theme.id;
          return (
            <TouchableOpacity
              key={theme.id}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setPreference(theme.id)}
              activeOpacity={0.8}
              style={[
                styles.themeOption,
                {
                  backgroundColor: selected ? colors.glassSubtle : colors.glassBg,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <View style={[styles.swatch, { backgroundColor: theme.color }]}>
                <Ionicons name={theme.icon as never} size={17} color="#FFFFFF" />
              </View>
              <Text style={[styles.themeName, { color: colors.cardText }]}>{theme.name}</Text>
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
    width: '48%', minHeight: 54, borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row',
    alignItems: 'center', gap: 8,
  },
  swatch: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  themeName: { flex: 1, fontSize: 13, fontWeight: '600' },
});
