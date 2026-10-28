import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Avatar, Button, EmptyState } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { ListSkeleton } from '@/components/shimmer';

type Player = { id: string; display_name: string; email?: string; role: string; district?: string };

export default function ManagePlayersScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('status', 'active')
          .order('display_name')
          .limit(50);
        if (!active) return;
        if (data) setPlayers(data as Player[]);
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
      'Remove Player',
      `Are you sure you want to suspend or remove player "${name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await supabase
                .from('profiles')
                .update({ status: 'suspended' })
                .eq('id', id);
              if (error) throw error;
              setPlayers(prev => prev.filter(p => p.id !== id));
            } catch (err) {
              Alert.alert('Could not update player', friendlyError(err));
            }
          },
        },
      ]
    );
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Players</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : players.length > 0 ? (
          players.map((p) => (
            <Card key={p.id} style={styles.playerCard}>
              <Avatar name={p.display_name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{p.display_name}</Text>
                <Text style={[styles.email, { color: colors.textSecondary }]}>{p.email || 'No email'}</Text>
              </View>
              <View style={styles.actions}>
                <Button label="Edit" variant="soft" size="sm" onPress={() => router.navigate({ pathname: '/edituserprofilescreen', params: { id: p.id } })} />
                <Button label="Delete" variant="danger" size="sm" onPress={() => handleDelete(p.id, p.display_name)} />
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="🏃" title="No players" subtitle="Add players to get started." />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  playerCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 10 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  email: { fontSize: 11, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 6 },
});
