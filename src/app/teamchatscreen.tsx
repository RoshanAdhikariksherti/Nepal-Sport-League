import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

/**
 * Team chat entry point.
 *
 * The old screen read and wrote a `chat_messages` table that does not exist, so the
 * team chat could never load or send anything. Team conversations are created with
 * the team (`create_team` inserts `conversations(kind = 'team', team_id)`) and are
 * realtime-enabled through `messages`, which `matchchatscreen` already renders.
 * This resolver finds the team's conversation and hands off to that screen so there
 * is a single chat implementation.
 */
export default function TeamChatScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
    message: { color: colors.textMuted, textAlign: 'center', fontSize: 13, lineHeight: 19 },
    retry: { marginTop: 8, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, backgroundColor: colors.accent },
    retryText: { color: colors.background, fontWeight: 'bold', fontSize: 13 },
  }), [colors]);

  const params = useLocalSearchParams<{ team_id?: string; teamId?: string; id?: string }>();
  const teamId = params.team_id ?? params.teamId ?? params.id ?? '';
  const [conversationId, setConversationId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reloadKey; // nonce: incrementing forces this effect to re-run on retry
    setErrorMsg('');
    setConversationId('');
    if (!teamId || !isSupabaseConfigured) {
      setErrorMsg(teamId ? 'Messaging is temporarily unavailable. Please try again later.' : 'Open the team chat from one of your teams.');
      setLoading(false);
      return () => { active = false; };
    }
    void (async () => {
      const [conversation, team] = await Promise.all([
        supabase.from('conversations').select('id').eq('kind', 'team').eq('team_id', teamId).maybeSingle(),
        supabase.from('teams').select('name').eq('id', teamId).maybeSingle(),
      ]);
      if (conversation.error) throw conversation.error;
      if (!active) return;
      setTeamName(team.data?.name ?? 'Team chat');
      if (conversation.data?.id) setConversationId(conversation.data.id);
      else setErrorMsg('This team does not have a chat yet.');
    })().catch((error: unknown) => {
      if (active) setErrorMsg(friendlyError(error));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [teamId, reloadKey]));

  if (conversationId) {
    return <Redirect href={{ pathname: '/matchchatscreen', params: { conversationId, title: teamName } } as any} />;
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Team chat</Text>
        <View style={{ width: 24 }} />
      </View>
      {loading ? <ListSkeleton rows={4} /> : (
        <View style={styles.body}>
          <Ionicons name="chatbubbles-outline" size={40} color={colors.textMuted} />
          <Text style={styles.message}>{errorMsg || 'The team chat is not available.'}</Text>
          {teamId ? (
            <TouchableOpacity style={styles.retry} onPress={() => setReloadKey((value) => value + 1)}>
              <Text style={styles.retryText}>Try Again</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}
