import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useTheme, type ThemePreference } from '@/theme/theme-context';

const THEMES: { id: ThemePreference; name: string; color: string; icon: string }[] = [
  { id: 'white', name: 'White', color: '#2563EB', icon: 'sunny-outline' },
  { id: 'black', name: 'Black', color: '#0F172A', icon: 'moon-outline' },
  { id: 'system', name: 'System', color: '#475569', icon: 'phone-portrait-outline' },
];

export default function ThemeSelector() {
  const { colors, preference, setPreference } = useTheme();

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
          const selected = preference === theme.id;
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
    width: '31.5%', minWidth: 100, minHeight: 54, borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row',
    alignItems: 'center', gap: 6,
  },
  swatch: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  themeName: { flex: 1, fontSize: 12, fontWeight: '600' },
});
