import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '@/theme/theme-context';

export default function NotFoundScreen() {
  const tc = useThemeColors();

  return (
    <>
      <Stack.Screen options={{ title: 'Not Found' }} />
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <Text style={[styles.title, { color: tc.cardText }]}>This screen does not exist.</Text>
        <Text style={[styles.subtitle, { color: tc.mutedText }]}>
          The link you opened may be outdated or moved.
        </Text>
        <Link href="/" style={[styles.link, { backgroundColor: tc.primary }]}>
          <Text style={[styles.linkText, { color: tc.onPrimary }]}>Go to home screen</Text>
        </Link>
      </View>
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
