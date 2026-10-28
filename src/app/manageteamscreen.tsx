import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Avatar, Button, EmptyState } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';

type Team = { id: string; name: string; district?: string; sport_id?: number; status?: string };

export default function ManageTeamsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('teams')
          .select('*')
          .neq('status', 'archived')
          .order('name')
          .limit(50);
        if (!active) return;
        if (data) setTeams(data as Team[]);
        if (error) Alert.alert('Error', friendlyError(error));
      } catch (err) {
        if (active) Alert.alert('Error', friendlyError(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleDelete = (id: string, name: string) => {
    Alert.alert(
      'Deactivate Team',
      `Are you sure you want to remove "${name}"? Active matches may be affected.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await supabase
                .from('teams')
                .update({ status: 'archived' })
                .eq('id', id);
              if (error) throw error;
              setTeams(prev => prev.filter(t => t.id !== id));
            } catch (err) {
              Alert.alert('Could not deactivate team', friendlyError(err));
            }
          },
        },
      ]
    );
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Teams</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : teams.length > 0 ? (
          teams.map((t) => (
            <Card key={t.id} style={styles.teamCard}>
              <Avatar name={t.name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{t.name}</Text>
                <Text style={[styles.district, { color: colors.textSecondary }]}>{t.district || 'Nepal'}</Text>
              </View>
              <View style={styles.actions}>
                <Button label="Edit" variant="soft" size="sm" onPress={() => router.navigate({ pathname: '/manageteamdetailsscreen', params: { id: t.id } })} />
                <Button label="Delete" variant="danger" size="sm" onPress={() => handleDelete(t.id, t.name)} />
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="🛡️" title="No teams" subtitle="Create teams to get started." />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  teamCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 10 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  district: { fontSize: 11, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 6 },
});
