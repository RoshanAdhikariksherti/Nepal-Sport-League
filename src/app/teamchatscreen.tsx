import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Message = { id: string; sender_id: string; content: string; created_at: string };

export default function TeamChatScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  scroll: { flex: 1, paddingHorizontal: 16, paddingVertical: 12 },
  bubble: { padding: 10, borderRadius: 12, marginBottom: 8, maxWidth: '80%' },
  content: { fontSize: 13 },
  time: { fontSize: 10, marginTop: 4, textAlign: 'right' },
  inputRow: { flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border },
  input: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radii.sm, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
  sendBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryLight, justifyContent: 'center', alignItems: 'center' },
}), [colors]);

  const params = useLocalSearchParams();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [teamId] = useState(params.team_id || params.id || '');

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('team_id', teamId)
        .order('created_at', { ascending: true });
      if (data) setMessages(data as Message[]);
      setLoading(false);
    })();
    
    const channel = supabase.channel('team-chat').on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `team_id=eq.${teamId}` },
      (payload) => setMessages((prev) => [...prev, payload.new as Message])
    ).subscribe();
    
    return () => { supabase.removeChannel(channel); };
  }, [teamId]);

  const sendMessage = async () => {
    if (!input.trim() || !teamId) return;
    const { data: authData } = await supabase.auth.getUser();
    await supabase.from('chat_messages').insert({ team_id: teamId, sender_id: authData.user?.id, content: input.trim() });
    setInput('');
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Team Chat</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
        {loading ? (
          <ListSkeleton rows={6} />
        ) : messages.length > 0 ? (
          messages.map((msg) => (
            <View key={msg.id} style={[styles.bubble, { backgroundColor: colors.surface }]}>
              <Text style={[styles.content, { color: colors.text }]}>{msg.content}</Text>
              <Text style={[styles.time, { color: colors.textMuted }]}>{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
            </View>
          ))
        ) : (
          <Text style={{ color: colors.textMuted }}>No messages yet.</Text>
        )}
      </ScrollView>
      <View style={styles.inputRow}>
        <TextInput 
          placeholder="Type a message..." 
          value={input}
          onChangeText={setInput}
          style={[styles.input, { flex: 1, color: colors.text }]}
          placeholderTextColor={colors.textMuted}
        />
        <TouchableOpacity style={styles.sendBtn} onPress={sendMessage}>
          <Ionicons name="send" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>
    </Screen>
  );
}

