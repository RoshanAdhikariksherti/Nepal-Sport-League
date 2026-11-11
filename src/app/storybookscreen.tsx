import React from 'react';
import { SafeAreaView, StyleSheet, View, Text } from 'react-native';
import { useTheme } from '@/theme/theme-context';
import { withLazy } from '@/components/ui';

const LazyStorybookViewer = withLazy(
  () => import('@/components/storybook/StorybookViewer').then((mod) => ({ default: mod.StorybookViewer })),
  undefined,
  'StorybookViewer'
);

export default function StorybookScreen() {
  const { colors } = useTheme();

  if (!__DEV__) {
    // StorybookViewer must never be reachable in a production build.
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.notAvailable}>
          <Text style={{ color: colors.textMuted }}>Not available</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <LazyStorybookViewer />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  notAvailable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
