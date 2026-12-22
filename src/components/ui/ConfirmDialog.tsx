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
 * Shared, theme-aware confirmation dialog — the design-system replacement for
 * raw `Alert.alert`. Mirrors the imperative `Toast` pattern: mount
 * `<ConfirmProvider>` once at the app root, then call `showConfirm({...})`
 * (or `useConfirm().confirm({...})`) anywhere and `await` a boolean result.
 *
 * Presentation-only: it never changes what a confirm/cancel action does, only
 * how the prompt looks (brand-consistent, correct in light + dark).
 */

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  /** Render the confirm action in danger (red) styling. */
  destructive?: boolean;
  /** Allow dismissing via backdrop / hardware back. Defaults to true. */
  cancelable?: boolean;
};

export type ConfirmContextValue = {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

let globalConfirmInstance: ConfirmContextValue | null = null;

/** Imperative helper — usable outside React components (e.g. in handlers). */
export const showConfirm = (options: ConfirmOptions): Promise<boolean> =>
  globalConfirmInstance?.confirm(options) ?? Promise.resolve(false);

type Pending = { options: ConfirmOptions; resolve: (value: boolean) => void };

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({ options, resolve });
      }),
    [],
  );

  const value = useMemo<ConfirmContextValue>(() => ({ confirm }), [confirm]);

  useEffect(() => {
    globalConfirmInstance = value;
    return () => {
      if (globalConfirmInstance === value) globalConfirmInstance = null;
    };
  }, [value]);

  const settle = useCallback(
    (result: boolean) => {
      setPending((current) => {
        current?.resolve(result);
        return null;
      });
    },
    [],
  );

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {pending ? (
        <ConfirmDialogView options={pending.options} onResult={settle} />
      ) : null}
    </ConfirmContext.Provider>
  );
}

function ConfirmDialogView({
  options,
  onResult,
}: {
  options: ConfirmOptions;
  onResult: (result: boolean) => void;
}) {
  const { colors, radii, shadows } = useTheme();
  const cancelable = options.cancelable !== false;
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
    progress.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.ease) });
  }, [reduceMotion, progress]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.94 + progress.value * 0.06 }],
  }));

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={() => cancelable && onResult(false)}
    >
      <Animated.View style={[StyleSheet.absoluteFill, overlayStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          onPress={() => cancelable && onResult(false)}
          style={[styles.backdrop, { backgroundColor: colors.scrim }]}
        />
      </Animated.View>

      <View style={styles.center} pointerEvents="box-none">
        <Animated.View
          style={[
            styles.card,
            cardStyle,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.lg,
              ...shadows.xl,
            },
          ]}
          accessibilityViewIsModal
        >
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {options.title}
          </Text>
          {options.message ? (
            <Text style={[styles.message, { color: colors.textSecondary }]}>
              {options.message}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Button
              label={options.cancelText ?? 'Cancel'}
              variant="outline"
              size="md"
              style={styles.action}
              onPress={() => onResult(false)}
            />
            <Button
              label={options.confirmText ?? 'Confirm'}
              variant={options.destructive ? 'danger' : 'primary'}
              size="md"
              style={[
                styles.action,
                options.destructive ? null : { backgroundColor: colors.primary, borderColor: colors.primary },
              ]}
              onPress={() => onResult(true)}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

export function useConfirm(): ConfirmContextValue {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within a ConfirmProvider');
  return ctx;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
  },
  message: {
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  action: {
    flex: 1,
  },
});
