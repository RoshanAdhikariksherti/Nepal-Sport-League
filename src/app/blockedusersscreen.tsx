import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

type BlockedUser = { user_id: string; display_name: string; blocked_at: string };

export default function BlockedUsersScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  header: commonStyles.header,
  headerTitle: commonStyles.headerTitle,
  loader: commonStyles.loader,
  content: commonStyles.content,
  emptyCard: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingTop: 60 },
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
  empty: { color: colors.textMuted, textAlign: 'center', fontSize: 14, lineHeight: 20 },
  userCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 10, gap: 12 },
  userAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  userAvatarText: commonStyles.avatarText,
  userInfo: { flex: 1 },
  userName: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
  userSub: { color: colors.textMuted, fontSize: 11, marginTop: 3 },
  unblockBtn: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  unblockText: { color: colors.accent, fontSize: 12, fontWeight: '600' },
}), [colors]);

  const navigation = useAppNavigation();
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true); setError('');
    if (!isSupabaseConfigured) {
      setBlocked([]); setError('This feature is temporarily unavailable.'); setLoading(false);
      return () => { active = false; };
    }
    void supabase.rpc('list_my_blocks').then(({ data, error: rpcError }) => {
      if (!active) return;
      if (rpcError) { setError(friendlyError(rpcError)); setLoading(false); return; }
      setBlocked((data ?? []) as BlockedUser[]);
      setLoading(false);
    });
    return () => { active = false; };
  }, []));

  const unblock = (userId: string, name: string) => {
    Alert.alert('Unblock user?', `Unblock ${name}? They will be able to see your profile and contact you again.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unblock', style: 'destructive', onPress: async () => {
          const { error: rpcError } = await supabase.rpc('unblock_user', { p_user_id: userId });
          if (rpcError) { Alert.alert('Could not unblock', friendlyError(rpcError)); return; }
          setBlocked((prev) => prev.filter((u) => u.user_id !== userId));
        },
      },
    ]);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Blocked users</Text>
        <View style={{ width: 24 }} />
      </View>
      {loading ? <ActivityIndicator color={colors.accent} style={styles.loader} /> : (
        <ScrollView contentContainerStyle={[styles.content, screenColumn]} showsVerticalScrollIndicator={false}>
          {error ? <Text style={styles.empty}>{error}</Text> : blocked.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="shield-checkmark-outline" size={48} color={colors.accent} style={styles.emptyIcon} />
              <Text style={styles.emptyTitle}>No blocked users</Text>
              <Text style={styles.empty}>You have not blocked anyone. Blocked users cannot see your profile or contact you.</Text>
            </View>
          ) : blocked.map((user) => (
            <View key={user.user_id} style={styles.userCard}>
              <View style={styles.userAvatar}>
                <Text style={styles.userAvatarText}>{user.display_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</Text>
              </View>
              <View style={styles.userInfo}>
                <Text style={styles.userName}>{user.display_name}</Text>
                <Text style={styles.userSub}>Blocked {new Date(user.blocked_at).toLocaleDateString()}</Text>
              </View>
              <TouchableOpacity style={styles.unblockBtn} onPress={() => unblock(user.user_id, user.display_name)}>
                <Text style={styles.unblockText}>Unblock</Text>
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

