import { friendlyError } from '@/lib/errors';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet } from 'react-native';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useBlurOnDeactivate } from '@/hooks/use-blur-on-deactivate';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { listPerfProps } from '@/lib/list-perf';
import { useThemeColors } from '@/theme/theme-context';
import { Avatar, Button, EmptyState, ErrorState, ListRow, Screen, ScreenHeader, showConfirm, useToast } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';

type BlockedUser = { user_id: string; display_name: string; blocked_at: string };

export default function BlockedUsersScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = StyleSheet.create({
    content: { padding: 16, paddingBottom: 24, flexGrow: 1 },
  });

  const navigation = useAppNavigation();
  const toast = useToast();

  useBlurOnDeactivate();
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
      setError(tx('This feature is temporarily unavailable.', 'यो सुविधा अस्थायी रूपमा अनुपलब्ध छ।'));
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

  const unblock = async (userId: string, name: string) => {
    const ok = await showConfirm({
      title: tx('Unblock user?', 'प्रयोगकर्ता ब्लक हटाउने?'),
      message: `${tx('Unblock', 'ब्लक हटाउनुहोस्')} ${name}? ${tx('They will be able to see your profile and contact you again.', 'तपाईंको प्रोफाइल हेर्न र सम्पर्क गर्न उनीहरू फेरि सक्षम हुनेछन्।')}`,
      cancelText: tx('Cancel', 'रद्द गर्नुहोस्'),
      confirmText: tx('Unblock', 'ब्लक हटाउनुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    try {
      const { error: rpcError } = await supabase.rpc('unblock_user', { p_user_id: userId });
      if (rpcError) {
        toast.error(friendlyError(rpcError), tx('Could not unblock', 'ब्लक हटाउन सकिएन'));
        return;
      }
      setBlocked((prev) => prev.filter((u) => u.user_id !== userId));
      toast.success(`${name} ${tx('has been unblocked.', 'ब्लक हटाइयो।')}`);
    } catch (err) {
      toast.error(friendlyError(err), tx('Could not unblock', 'ब्लक हटाउन सकिएन'));
    }
  };

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Blocked Users', 'ब्लक गरिएका प्रयोगकर्ता')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel="Go back"
              onPress={navigation.goBack}
            />
          }
        />
      }
    >
      {loading ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <ErrorState title={tx("Couldn't load blocked users", 'ब्लक गरिएका प्रयोगकर्ता लोड गर्न सकिएन')} message={error} retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')} onRetry={() => void loadBlocked()} />
      ) : (
        <FlatList
          data={blocked}
          keyExtractor={(user) => user.user_id}
          contentContainerStyle={[styles.content, screenColumn]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
          {...listPerfProps}
          ListEmptyComponent={
            <EmptyState
              emoji="🛡️"
              title={tx('No blocked users', 'कुनै ब्लक गरिएको छैन')}
              subtitle={tx('You have not blocked anyone. Blocked users cannot see your profile or contact you.', 'तपाईंले कसैलाई पनि ब्लक गर्नुभएको छैन। ब्लक गरिएका प्रयोगकर्ताले तपाईंको प्रोफाइल हेर्न वा सम्पर्क गर्न सक्दैनन्।')}
            />
          }
          renderItem={({ item: user }) => (
            <ListRow
              avatar={<Avatar name={user.display_name} size="md" />}
              title={user.display_name}
              subtitle={`${tx('Blocked', 'ब्लक गरिएको')} ${new Date(user.blocked_at).toLocaleDateString()}`}
              actions={
                <Button
                  size="sm"
                  variant="outline"
                  label={tx('Unblock', 'ब्लक हटाउनुहोस्')}
                  accessibilityLabel={`Unblock ${user.display_name}`}
                  onPress={() => unblock(user.user_id, user.display_name)}
                />
              }
            />
          )}
        />
      )}
    </Screen>
  );
}
