import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme/theme-context';
import { Button } from './Button';

/**
 * Shared, theme-aware action sheet — the design-system replacement for
 * `Alert.alert(title, message, [ ...buttons ])` with MORE THAN two actions
 * (the binary `showConfirm` cannot represent those). Mirrors the imperative
 * `ConfirmDialog` pattern: mount `<ActionSheetProvider>` once at the app root,
 * then call `showActionSheet({...})` (or `useActionSheet().open({...})`)
 * anywhere and optionally `await` the chosen index.
 *
 * Presentation-only: each option may carry its own `onPress`, so the action a
 * button performs stays byte-identical to the original `Alert` button — only
 * how the prompt looks changes (brand-consistent, correct in light + dark,
 * cross-platform instead of the iOS/Android-native dialog).
 */

export type ActionSheetOption = {
  label: string;
  /** Render this action in danger (red) styling. */
  destructive?: boolean;
  /** Fired when the option is tapped, before the sheet resolves. */
  onPress?: () => void;
};

export type ActionSheetConfig = {
  title?: string;
  message?: string;
  options: ActionSheetOption[];
  /** Label for the dismiss row. Defaults to "Cancel". Pass "" to hide it. */
  cancelText?: string;
  /** Allow dismissing via backdrop / hardware back. Defaults to true. */
  cancelable?: boolean;
};

export type ActionSheetContextValue = {
  /** Resolves with the chosen option index, or `null` if dismissed. */
  open: (config: ActionSheetConfig) => Promise<number | null>;
};

const ActionSheetContext = createContext<ActionSheetContextValue | null>(null);

let globalActionSheetInstance: ActionSheetContextValue | null = null;

/** Imperative helper — usable outside React components (e.g. in handlers). */
export const showActionSheet = (config: ActionSheetConfig): Promise<number | null> =>
  globalActionSheetInstance?.open(config) ?? Promise.resolve(null);

type Pending = { config: ActionSheetConfig; resolve: (value: number | null) => void };

export function ActionSheetProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  const open = useCallback(
    (config: ActionSheetConfig) =>
      new Promise<number | null>((resolve) => {
        setPending({ config, resolve });
      }),
    [],
  );

  const value = useMemo<ActionSheetContextValue>(() => ({ open }), [open]);

  useEffect(() => {
    globalActionSheetInstance = value;
    return () => {
      if (globalActionSheetInstance === value) globalActionSheetInstance = null;
    };
  }, [value]);

  const settle = useCallback((result: number | null, option?: ActionSheetOption) => {
    setPending((current) => {
      option?.onPress?.();
      current?.resolve(result);
      return null;
    });
  }, []);

  return (
    <ActionSheetContext.Provider value={value}>
      {children}
      {pending ? (
        <ActionSheetView config={pending.config} onResult={settle} />
      ) : null}
    </ActionSheetContext.Provider>
  );
}

function ActionSheetView({
  config,
  onResult,
}: {
  config: ActionSheetConfig;
  onResult: (result: number | null, option?: ActionSheetOption) => void;
}) {
  const { colors, radii, shadows } = useTheme();
  const cancelable = config.cancelable !== false;
  const cancelText = config.cancelText === undefined ? 'Cancel' : config.cancelText;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const progress = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.ease) });
  }, [reduceMotion, progress]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * 320 }],
    opacity: progress.value,
  }));

  const dismiss = () => cancelable && onResult(null);

  return (
    <Modal visible transparent animationType="none" onRequestClose={dismiss}>
      <Animated.View style={[StyleSheet.absoluteFill, overlayStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          onPress={dismiss}
          style={[styles.backdrop, { backgroundColor: colors.scrim }]}
        />
      </Animated.View>

      <View style={styles.anchor} pointerEvents="box-none">
        <Animated.View
          style={[
            styles.sheet,
            sheetStyle,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderTopLeftRadius: radii.xl,
              borderTopRightRadius: radii.xl,
              ...shadows.xl,
            },
          ]}
          accessibilityViewIsModal
        >
          {config.title ? (
            <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
              {config.title}
            </Text>
          ) : null}
          {config.message ? (
            <Text style={[styles.message, { color: colors.textSecondary }]}>{config.message}</Text>
          ) : null}

          <View style={styles.options}>
            {config.options.map((option, index) => (
              <Button
                key={`${option.label}-${index}`}
                label={option.label}
                variant={option.destructive ? 'danger' : 'soft'}
                size="md"
                style={styles.option}
                onPress={() => onResult(index, option)}
              />
            ))}
          </View>

          {cancelText ? (
            <Button
              label={cancelText}
              variant="outline"
              size="md"
              style={styles.cancel}
              onPress={() => onResult(null)}
            />
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

export function useActionSheet(): ActionSheetContextValue {
  const ctx = useContext(ActionSheetContext);
  if (!ctx) throw new Error('useActionSheet must be used within an ActionSheetProvider');
  return ctx;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  anchor: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 28,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    marginTop: 6,
    textAlign: 'center',
  },
  options: {
    gap: 10,
    marginTop: 18,
  },
  option: {
    width: '100%',
  },
  cancel: {
    width: '100%',
    marginTop: 10,
  },
});
