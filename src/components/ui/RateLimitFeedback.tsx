import React from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';

export interface RateLimitFeedbackProps {
  isRateLimited: boolean;
  remainingSeconds: number;
  message?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Visual feedback banner displayed in UI when an action is temporarily blocked by rate limiting.
 * Shows remaining cooldown countdown with clear guidance for the user.
 */
export function RateLimitFeedback({
  isRateLimited,
  remainingSeconds,
  message,
  style,
}: RateLimitFeedbackProps) {
  const { colors } = useTheme();
  const { t } = useLanguage();

  if (!isRateLimited || remainingSeconds <= 0) {
    return null;
  }

  const formatTime = () => {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    if (mins > 0) return t('auth.rateLimit.minutesSeconds', { mins, secs });
    return t('auth.rateLimit.seconds', { secs });
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.warningSoft ?? '#3a2800', borderColor: colors.warning ?? '#eab308' }, style]}>
      <Ionicons name="time-outline" size={18} color={colors.warning ?? '#eab308'} style={styles.icon} />
      <View style={styles.textContainer}>
        <Text style={[styles.title, { color: colors.text }]}>{t('auth.rateLimit.title')}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          {message ?? t('auth.rateLimit.body')}
          <Text style={[styles.timer, { color: colors.warning ?? '#eab308' }]}>{formatTime()}</Text>
          {t('auth.rateLimit.bodyAfter')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginVertical: 10,
    width: '100%',
  },
  icon: {
    marginRight: 10,
    marginTop: 2,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  body: {
    fontSize: 12,
    lineHeight: 16,
  },
  timer: {
    fontWeight: 'bold',
  },
});
