import { Link, Stack } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from '@/lib/i18n';
import { useThemeColors } from '@/theme/theme-context';

export default function NotFoundScreen() {
  const tc = useThemeColors();
  const { t } = useLanguage();

  return (
    <>
      <Stack.Screen options={{ title: t('common.notFoundHeader') }} />
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.container, { backgroundColor: tc.background }]}
      >
        <Text style={[styles.title, { color: tc.cardText }]}>
          {t('common.notFoundTitle')}
        </Text>
        <Text style={[styles.subtitle, { color: tc.mutedText }]}>
          {t('common.notFoundSubtitle')}
        </Text>
        <Link
          href="/"
          accessibilityRole="link"
          accessibilityLabel={t('common.goHome')}
          style={[styles.link, { backgroundColor: tc.primary }]}
        >
          <Text style={[styles.linkText, { color: tc.onPrimary }]}>
            {t('common.goHome')}
          </Text>
        </Link>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 8,
  },
  link: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
