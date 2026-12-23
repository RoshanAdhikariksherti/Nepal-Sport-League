import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';

export function ConfigNotice({ feature = 'Authentication' }: { feature?: string }) {
  const tc = useThemeColors();
  if (isSupabaseConfigured) return null;

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: tc.warningSoft, borderColor: tc.warning },
      ]}
      accessibilityRole="alert"
    >
      <Ionicons name="warning-outline" size={16} color={tc.warning} />
      <Text style={[styles.text, { color: tc.cardText }]}>
        {feature} requires backend environment variables (EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY).
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  text: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
});
