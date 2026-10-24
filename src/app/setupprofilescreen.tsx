import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';
import { useThemeColors } from '@/theme/theme-context';

export default function SetupProfileScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  useEffect(() => {
    router.replace('/edituserprofilescreen');
  }, [router]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }}>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}
