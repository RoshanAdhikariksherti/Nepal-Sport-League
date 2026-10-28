import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { Screen, Card, Button, EmptyState } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Application = { id: string; user_id: string; display_name: string; status?: string; applied_at: string };

export default function RecruitmentScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  appCard: { padding: 12, marginBottom: 10 },
  appHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 9, backgroundColor: colors.primaryLight, justifyContent: 'center', alignItems: 'center' },
  initials: { fontSize: 13, fontWeight: 'bold' },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  date: { fontSize: 10, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 6 },
}), [colors]);

  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('recruitments')
        .select('*')
        .eq('status', 'pending')
        .order('applied_at', { ascending: false });
      if (data) setApplications(data as Application[]);
      setLoading(false);
    })();
  }, []);

  const handleAccept = async (id: string) => {
    await supabase.from('recruitments').update({ status: 'accepted' }).eq('id', id);
    setApplications(prev => prev.filter(a => a.id !== id));
  };

  const handleReject = async (id: string) => {
    await supabase.from('recruitments').update({ status: 'rejected' }).eq('id', id);
    setApplications(prev => prev.filter(a => a.id !== id));
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Recruitment</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={3} />
        ) : applications.length > 0 ? (
          applications.map((app) => (
            <Card key={app.id} style={styles.appCard}>
              <View style={styles.appHeader}>
                <View style={styles.avatar}>
                  <Text style={[styles.initials, { color: colors.primary }]}>{app.display_name[0]}</Text>
                </View>
                <View style={styles.info}>
                  <Text style={[styles.name, { color: colors.text }]}>{app.display_name}</Text>
                  <Text style={[styles.date, { color: colors.textMuted }]}>{new Date(app.applied_at).toLocaleDateString()}</Text>
                </View>
                <View style={styles.actions}>
                  <Button label="✓" variant="primary" size="sm" onPress={() => handleAccept(app.id)} />
                  <Button label="✕" variant="danger" size="sm" onPress={() => handleReject(app.id)} />
                </View>
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="↗" title="No applications" subtitle="Share your recruitment link to attract players." />
        )}
      </ScrollView>
    </Screen>
  );
}

