import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, EmptyState } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { usePlatformAdmin } from '@/hooks/use-platform-admin';
import { useAppNavigation } from '@/hooks/use-app-navigation';

type Challenge = { id: string; title: string; created_by: string; status: string };

export default function ManageChallengesScreen() {
  const router = useRouter();
  const navigation = useAppNavigation();
  const colors = useThemeColors();
  const adminState = usePlatformAdmin();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('challenges').select('*').order('created_at', { ascending: false }).limit(50);
      if (data) setChallenges(data as Challenge[]);
      setLoading(false);
    })();
  }, []);

  const handleDelete = async (id: string) => {
    await supabase.from('challenges').delete().eq('id', id);
    setChallenges(prev => prev.filter(c => c.id !== id));
  };

  const header = (
    <View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Challenges</Text>
    </View>
  );

  if (adminState === 'no') {
    return (
      <Screen header={header}>
        <View style={styles.blocked}>
          <Ionicons name="lock-closed-outline" size={44} color={colors.textMuted} />
          <Text style={[styles.blockedTitle, { color: colors.text }]}>Platform admins only</Text>
          <Text style={[styles.blockedText, { color: colors.textMuted }]}>
            Managing challenges across the platform requires administrator privileges.
          </Text>
          <Button label="Go Back" variant="outline" size="sm" onPress={() => navigation.goBack()} style={{ marginTop: 8 }} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={3} />
        ) : challenges.length > 0 ? (
          challenges.map((c) => (
            <Card key={c.id} style={styles.card}>
              <Text style={[styles.title, { color: colors.text, fontWeight: 'bold' }]}>{c.title}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>By: {c.created_by}</Text>
              <Text style={[styles.status, { color: c.status === 'open' ? colors.success : colors.textMuted }]}>{c.status}</Text>
              <View style={styles.actions}>
                <Button label="Edit" variant="soft" size="sm" onPress={() => router.navigate({ pathname: '/challengedetailscreen', params: { id: c.id } })} />
                <Button label="Delete" variant="danger" size="sm" onPress={() => handleDelete(c.id)} />
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="⚔️" title="No challenges" subtitle="Add challenges to get started." />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  card: { padding: 12, marginBottom: 10 },
  meta: { fontSize: 11, marginTop: 4 },
  status: { fontSize: 10, fontWeight: 'bold', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 6, marginTop: 8 },
  blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, marginTop: 40 },
  blockedTitle: { fontSize: 16, fontWeight: 'bold' },
  blockedText: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
});
