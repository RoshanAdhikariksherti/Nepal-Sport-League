import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { listPerfProps } from '@/lib/list-perf';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { useToast } from '@/components/ui';

type BlockedUser = { user_id: string; display_name: string; blocked_at: string };

export default function BlockedUsersScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  header: commonStyles.header,
  headerTitle: commonStyles.headerTitle,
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
  loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 60 },
  loadingText: { color: colors.textMuted, fontSize: 14, marginTop: 12 },
  errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
  errorText: { color: colors.danger, fontSize: 14, textAlign: 'center' },
  retryBtn: { backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, marginTop: 8 },
  retryBtnText: { color: colors.background, fontWeight: 'bold', fontSize: 14 },
}), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadBlocked = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    
    if (!isSupabaseConfigured) {
      setBlocked([]);
      setError('This feature is temporarily unavailable.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const { data, error: rpcError } = await supabase.rpc('list_my_blocks');
      if (rpcError) {
        setError(friendlyError(rpcError));
      } else {
        setBlocked((data ?? []) as BlockedUser[]);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void loadBlocked();
  }, [loadBlocked]));

  const onRefresh = useCallback(() => {
    void loadBlocked(true);
  }, [loadBlocked]);

  const unblock = (userId: string, name: string) => {
    Alert.alert('Unblock user?', `Unblock ${name}? They will be able to see your profile and contact you again.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unblock', 
        style: 'destructive', 
        onPress: async () => {
          try {
            const { error: rpcError } = await supabase.rpc('unblock_user', { p_user_id: userId });
            if (rpcError) {
              Alert.alert('Could not unblock', friendlyError(rpcError));
              return;
            }
            setBlocked((prev) => prev.filter((u) => u.user_id !== userId));
            toast.success(`${name} has been unblocked.`);
          } catch (err) {
            Alert.alert('Could not unblock', friendlyError(err));
          }
        },
      },
    ]);
  };

  const renderContent = () => {
    if (loading) {
      return (
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingText}>Loading blocked users...</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.errorState}>
          <Ionicons name="alert-circle-outline" size={56} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity 
            style={styles.retryBtn} 
            onPress={() => void loadBlocked()}
            accessibilityRole="button"
            accessibilityLabel="Retry loading"
          >
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <FlatList
        data={blocked}
        keyExtractor={(user) => user.user_id}
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        {...listPerfProps}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Ionicons name="shield-checkmark-outline" size={48} color={colors.accent} style={styles.emptyIcon} />
            <Text style={styles.emptyTitle}>No blocked users</Text>
            <Text style={styles.empty}>You have not blocked anyone. Blocked users cannot see your profile or contact you.</Text>
          </View>
        }
        renderItem={({ item: user }) => (
          <View style={styles.userCard}>
            <View style={styles.userAvatar}>
              <Text style={styles.userAvatarText}>
                {user.display_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}
              </Text>
            </View>
            <View style={styles.userInfo}>
              <Text style={styles.userName}>{user.display_name}</Text>
              <Text style={styles.userSub}>Blocked {new Date(user.blocked_at).toLocaleDateString()}</Text>
            </View>
            <TouchableOpacity 
              style={styles.unblockBtn} 
              onPress={() => unblock(user.user_id, user.display_name)}
              accessibilityRole="button"
              accessibilityLabel={`Unblock ${user.display_name}`}
            >
              <Text style={styles.unblockText}>Unblock</Text>
            </TouchableOpacity>
          </View>
        )}
      />
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity 
          accessibilityRole="button" 
          accessibilityLabel="Go back" 
          onPress={navigation.goBack}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Blocked users</Text>
        <View style={{ width: 24 }} />
      </View>
      {renderContent()}
    </SafeAreaView>
  );
}
