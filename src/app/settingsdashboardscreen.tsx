import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Switch } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Button } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import ThemeSelector from '@/components/ThemeSelector';

const SETTINGS_SECTIONS = [
  { id: 'profile', label: 'Edit Profile', icon: 'person-outline', route: 'EditUserProfile' },
  { id: 'notification', label: 'Notifications', icon: 'notifications-outline', route: 'AppNotifications' },
  { id: 'location', label: 'Location', icon: 'location-outline', route: 'EditUserProfile' },
  { id: 'language', label: 'Language', icon: 'language-outline', route: 'EditUserProfile' },
  { id: 'privacy', label: 'Privacy & Security', icon: 'lock-closed-outline', route: 'EditUserProfile' },
  { id: 'blocked', label: 'Blocked users', icon: 'remove-circle-outline', route: 'BlockedUsers' },
  { id: 'help', label: 'Help & Support', icon: 'help-circle-outline', route: 'EditUserProfile' },
  { id: 'about', label: 'About', icon: 'information-circle-outline', route: 'EditUserProfile' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const [darkMode, setDarkMode] = React.useState(true);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace('/');
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.cardText }]}>Settings</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={[styles.container, { backgroundColor: colors.glassBg }]}>
        <ThemeSelector />

        {SETTINGS_SECTIONS.map((item) => (
          <TouchableOpacity key={item.id} style={[styles.settingRow, { backgroundColor: colors.glassSubtle, borderColor: colors.border }]} onPress={() => router.navigate(item.route as any)}>
            <Ionicons name={item.icon as any} size={20} color={colors.primary} />
            <Text style={[styles.settingLabel, { color: colors.cardText }]}>{item.label}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.mutedText} />
          </TouchableOpacity>
        ))}

        <View style={[styles.toggleRow, { backgroundColor: colors.glassSubtle, borderColor: colors.border }]}>
          <Ionicons name="moon-outline" size={20} color={colors.primary} />
          <Text style={[styles.settingLabel, { color: colors.cardText }]}>Dark Mode</Text>
          <Switch value={darkMode} onValueChange={setDarkMode} trackColor={{ true: colors.primary, false: colors.glassSubtle }} />
        </View>

        <View style={styles.signOutSection}>
          <Button label="Sign Out" variant="danger" size="sm" onPress={handleSignOut} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, marginBottom: 8, borderWidth: 1 },
  settingLabel: { flex: 1, fontSize: 14, fontWeight: 'bold' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, marginBottom: 8, borderWidth: 1 },
  signOutSection: { paddingVertical: 20, alignItems: 'center' },
});
