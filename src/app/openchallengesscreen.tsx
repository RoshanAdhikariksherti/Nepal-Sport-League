import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/tokens';
import { Screen, Button, EmptyState } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';

type Challenge = { id: string; title: string; created_by: string; sport: string; status: string; expires_at: string };

export default function OpenChallengesScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  challengeCard: { padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10 },
  challengeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  meta: { fontSize: 11, marginTop: 4, marginBottom: 8 },
  errorText: { color: colors.danger, textAlign: 'center', paddingVertical: 16 },
}), [colors]);

  const router = useRouter();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('challenges')
          .select('*')
          .eq('status', 'open')
          .order('created_at', { ascending: false })
          .limit(20);
        if (error) {
          setErrorMsg(friendlyError(error));
        } else if (data) {
          setChallenges(data as Challenge[]);
        }
      } catch (err) {
        setErrorMsg(friendlyError(err));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Open Challenges</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <Text style={{ color: colors.textMuted, textAlign: 'center', paddingVertical: 20 }}>Loading...</Text>
        ) : errorMsg ? (
          <Text style={styles.errorText}>{errorMsg}</Text>
        ) : challenges.length > 0 ? (
          challenges.map((c) => (
            <TouchableOpacity key={c.id} style={styles.challengeCard} onPress={() => router.navigate({ pathname: '/challengedetailscreen', params: { id: c.id } })}>
              <View style={styles.challengeHeader}>
                <Ionicons name="notifications" size={20} color={colors.primary} />
                <Text style={[styles.title, { color: colors.text, fontWeight: 'bold' }]}>{c.title}</Text>
              </View>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>Expires: {new Date(c.expires_at).toLocaleDateString()}</Text>
              <Button
                label="Accept Challenge"
                variant="primary"
                size="sm"
                onPress={() => router.navigate({ pathname: '/challengedetailscreen', params: { id: c.id } })}
              />
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="⚔️" title="No open challenges" subtitle="Be the first to issue a challenge!" />
        )}
      </ScrollView>
    </Screen>
  );
}

