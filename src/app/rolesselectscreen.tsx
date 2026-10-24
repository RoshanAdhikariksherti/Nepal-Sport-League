import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useAuthSession } from '@/lib/auth-session';
import { radii } from '@/theme/tokens';
import { Screen, Button } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';

const ROLES = [
  { id: 'player', label: 'Player', desc: 'Play matches, join teams', icon: '⚽' },
  { id: 'coach', label: 'Coach', desc: 'Train teams, analyze players', icon: '📋' },
  { id: 'referee', label: 'Referee', desc: 'Officiate matches', icon: '🟨' },
  { id: 'admin', label: 'Team Manager', desc: 'Manage team operations', icon: '🛡️' },
];

export default function RoleSelectScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 20, fontWeight: 'bold' },
  subtitle: { fontSize: 12, marginTop: 4 },
  scroll: { flex: 1, paddingHorizontal: 16 },
  roleCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radii.md, borderWidth: 1, marginBottom: 10, backgroundColor: colors.surface },
  icon: { fontSize: 28 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  desc: { fontSize: 11, marginTop: 2 },
  checkCircle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.border },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: colors.border },
}), [colors]);

  const router = useRouter();
  const { session } = useAuthSession();
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleContinue = async () => {
    if (!session?.user || !selected) return;
    setLoading(true);
    await supabase.from('profiles').update({ role: selected }).eq('id', session.user.id);
    setLoading(false);
    router.replace('/locationselectscreen');
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>What&apos;s your role?</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>We&apos;ll personalize your experience</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
        {ROLES.map((role) => (
          <TouchableOpacity
            key={role.id}
            style={[styles.roleCard, { borderColor: selected === role.id ? colors.primary : colors.border }]}
            onPress={() => setSelected(role.id)}
          >
            <Text style={styles.icon}>{role.icon}</Text>
            <View style={styles.info}>
              <Text style={[styles.name, { color: colors.text }]}>{role.label}</Text>
              <Text style={[styles.desc, { color: colors.textSecondary }]}>{role.desc}</Text>
            </View>
            <View style={[styles.checkCircle, { backgroundColor: selected === role.id ? colors.primary : colors.surface3 }]} />
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={styles.footer}>
        <Button 
          label="Continue" 
          variant="primary" 
          size="sm" 
          disabled={!selected} 
          loading={loading}
          onPress={handleContinue} 
        />
      </View>
    </Screen>
  );
}

