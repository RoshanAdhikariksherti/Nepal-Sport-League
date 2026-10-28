import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useAuthSession } from '@/lib/auth-session';
import { radii } from '@/theme/colors';
import { Screen, Button, Avatar } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Sport = { id: number; name: string; icon?: string; player_count?: number };

export default function SportsSelectScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 20, fontWeight: 'bold' },
  subtitle: { fontSize: 12, marginTop: 4 },
  scroll: { flex: 1, paddingHorizontal: 16 },
  sportCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radii.md, borderWidth: 1, marginBottom: 10, backgroundColor: colors.surface },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  meta: { fontSize: 11, marginTop: 2 },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: colors.border },
}), [colors]);

  const router = useRouter();
  const { session } = useAuthSession();
  const [sports, setSports] = useState<Sport[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from('sports').select('*').order('name');
      if (!error && data) setSports(data as Sport[]);
      setLoading(false);
    })();
  }, []);

  const handleContinue = async () => {
    if (!session?.user || !selected) return;
    await supabase.from('profiles').update({ preferred_sport_id: selected }).eq('id', session.user.id);
    router.replace('/rolesselectscreen');
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Select Your Sport</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Choose what you play</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : (
          sports.map((sport) => (
            <TouchableOpacity
              key={sport.id}
              style={[styles.sportCard, { borderColor: selected === sport.id ? colors.primary : colors.border }]}
              onPress={() => setSelected(sport.id)}
            >
              <Avatar name={sport.name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{sport.name}</Text>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {sport.player_count ? `${sport.player_count} players` : ''}
                </Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button 
          label="Continue" 
          variant="primary" 
          size="sm" 
          disabled={!selected} 
          onPress={handleContinue} 
        />
      </View>
    </Screen>
  );
}

