import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme-context';
import { layout } from '@/lib/responsive';

type ScreenProps = {
  children: React.ReactNode;
  header?: React.ReactNode;
  contentStyle?: ViewStyle;
  scrollViewProps?: Partial<React.ComponentProps<typeof ScrollView>>;
};

/**
 * Screen shell for full-screen pages. Provides safe-area padding, a sticky
 * header slot and a scrollable content area constrained to a max-width for
 * tablet/desktop readability.
 */
export function Screen({ children, header, contentStyle, scrollViewProps }: ScreenProps) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const contentPad = useMemo(
    () => ({
      paddingTop: header ? 0 : Math.max(insets.top, 12),
      paddingBottom: Math.max(insets.bottom, 24) + 12,
      paddingHorizontal: 16,
    }),
    [insets, header],
  );

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {header}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, contentPad, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          {...scrollViewProps}
        >
          <View style={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }}>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
});
