import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useLanguage } from '@/lib/i18n';
import { useThemeColors } from '@/theme/theme-context';

export function ConfigNotice({ feature }: { feature?: string }) {
  const tc = useThemeColors();
  const { t } = useLanguage();
  if (isSupabaseConfigured) return null;

  const featureLabel = feature ?? t('auth.config.defaultFeature');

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
        {t('auth.config.notice', { feature: featureLabel })}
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
