import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Avatar, EmptyState } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { ListSkeleton } from '@/components/shimmer';

type Profile = {
  id: string;
  display_name: string;
  role: string;
  district?: string;
  preferred_sport_id?: number | null;
  rating_avg?: number;
  photo_url?: string;
};

export default function FindPlayerScreen() {
  const router = useRouter();
  const tc = useThemeColors();
  const [players, setPlayers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchPlayers = useCallback(async () => {
    setLoading(true);
    let query = supabase.from('profiles').select('*').eq('role', 'player').order('rating_avg', { ascending: false, nullsFirst: false });
    
    if (searchQuery) {
      query = query.ilike('display_name', `%${searchQuery}%`);
    }
    
    const { data, error } = await query.limit(20);
    if (!error && data) setPlayers(data as Profile[]);
    setLoading(false);
  }, [searchQuery]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void fetchPlayers(); }, [fetchPlayers]);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: tc.cardText }]}>Find Players</Text>
      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={tc.mutedText} />
        <TextInput 
          placeholder="Search by name..." 
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={[styles.input, { color: tc.cardText }]}
          placeholderTextColor={tc.mutedText}
        />
      </View>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : players.length > 0 ? (
          players.map((player) => (
            <TouchableOpacity
              key={player.id}
              style={styles.playerCard}
              onPress={() => router.navigate({ pathname: '/singleplayerprofilescreen', params: { id: player.id } })}
            >
              <Avatar name={player.display_name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: tc.cardText }]}>{player.display_name}</Text>
                <Text style={[styles.district, { color: tc.mutedText }]}>{player.district || 'Nepal'}</Text>
                {player.rating_avg ? (
                  <Text style={[styles.rating, { color: tc.textAccent }]}>⭐ {player.rating_avg.toFixed(1)}</Text>
                ) : null}
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="👤" title="No players found" subtitle="Try adjusting your search." />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  input: { flex: 1, fontSize: 13 },
  container: { flex: 1, paddingHorizontal: 16 },
  playerCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', marginBottom: 10 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  district: { fontSize: 11, marginTop: 2 },
  rating: { fontSize: 11, marginTop: 2 },
});
