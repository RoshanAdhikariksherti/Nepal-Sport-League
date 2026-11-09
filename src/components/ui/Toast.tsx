import React, { useEffect, useContext } from 'react';
import { StyleSheet, Text, View, Platform, Alert } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
} from 'react-native-reanimated';

import { useTheme } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';

export type ToastType = 'success' | 'error' | 'warn' | 'info';

export type ToastMessage = {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration?: number;
};

export type ToastContextValue = {
  show: (msg: Omit<ToastMessage, 'id'>) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warn: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
};

const ToastContext = React.createContext<ToastContextValue | null>(null);

let globalToastInstance: ToastContextValue | null = null;

export const showToast = {
  show: (msg: Omit<ToastMessage, 'id'>) => globalToastInstance?.show(msg),
  success: (message: string, title?: string) => globalToastInstance?.success(message, title),
  error: (message: string, title?: string) => globalToastInstance?.error(message, title),
  warn: (message: string, title?: string) => globalToastInstance?.warn(message, title),
  info: (message: string, title?: string) => globalToastInstance?.info(message, title),
};

// Polyfill Alert.alert for React Native Web where it is otherwise a no-op
if (Platform.OS === 'web') {
  Alert.alert = (
    title?: string,
    message?: string,
    buttons?: Array<{ text?: string; onPress?: () => void; style?: string }>
  ) => {
    const titleStr = title || '';
    const messageStr = message || '';
    const isError = /error|failed|could not|invalid|denied|conflict/i.test(titleStr) || /error|failed|could not/i.test(messageStr);
    const isSuccess = /success|ready|saved|confirmed|updated|created|accepted|completed|thank you/i.test(titleStr);
    const isWarn = /warning|required|caution|check/i.test(titleStr);

    if (isSuccess) {
      showToast.success(messageStr || titleStr, titleStr || 'Success');
    } else if (isError) {
      showToast.error(messageStr || titleStr, titleStr || 'Error');
    } else if (isWarn) {
      showToast.warn(messageStr || titleStr, titleStr || 'Notice');
    } else {
      showToast.info(messageStr || titleStr, titleStr || undefined);
    }

    if (buttons && buttons.length > 0) {
      const confirmButton = buttons.find((b) => b.style !== 'cancel' && b.onPress);
      const cancelButton = buttons.find((b) => b.style === 'cancel');

      if (confirmButton && cancelButton) {
        if (typeof window !== 'undefined') {
          const ok = window.confirm(`${titleStr ? titleStr + '\n\n' : ''}${messageStr}`);
          if (ok && confirmButton.onPress) {
            confirmButton.onPress();
          } else if (!ok && cancelButton.onPress) {
            cancelButton.onPress();
          }
        }
      } else {
        const actionBtn = buttons.find((b) => b.onPress);
        if (actionBtn?.onPress) {
          setTimeout(() => {
            actionBtn.onPress?.();
          }, 250);
        }
      }
    }
  };
}

/**
 * Toast provider + stack matching the demo's `.toast-stack`. Use `useToast()`
 * anywhere in the app to show toasts.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastMessage[]>([]);

  const show = React.useCallback((msg: Omit<ToastMessage, 'id'>) => {
    // Suppress internal developer/Metro/Expo CLI connection warnings from toast UI
    if (
      msg.message?.includes('Cannot connect to Expo CLI') ||
      msg.message?.includes('Expo CLI') ||
      msg.message?.includes('Metro') ||
      msg.title?.includes('Expo CLI')
    ) {
      return;
    }
    const sanitizedMessage = msg.type === 'error' ? friendlyError(msg.message) : msg.message;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const toast: ToastMessage = { id, duration: 3800, ...msg, message: sanitizedMessage };
    setToasts((prev) => [...prev, toast]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.duration);
  }, []);

  const value = React.useMemo<ToastContextValue>(
    () => ({
      show,
      success: (message, title) => show({ type: 'success', message, title }),
      error: (message, title) => show({ type: 'error', message, title }),
      warn: (message, title) => show({ type: 'warn', message, title }),
      info: (message, title) => show({ type: 'info', message, title }),
    }),
    [show],
  );

  useEffect(() => {
    globalToastInstance = value;
    return () => {
      if (globalToastInstance === value) globalToastInstance = null;
    };
  }, [value]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <View style={styles.stack} pointerEvents="box-none">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} />
        ))}
      </View>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast }: { toast: ToastMessage }) {
  const { colors, radii } = useTheme();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, { duration: toast.duration ?? 3800, easing: Easing.linear });
  }, [toast, progress]);

  const barStyle = useAnimatedStyle(() => ({
    width: `${(progress.value / (toast.duration ?? 3800)) * 100}%`,
  }));

  const palette = (() => {
    switch (toast.type) {
      case 'success':
        return { border: colors.success, bg: colors.backgroundDeep };
      case 'error':
        return { border: colors.danger, bg: colors.backgroundDeep };
      case 'warn':
        return { border: colors.warning, bg: colors.backgroundDeep };
      case 'info':
        return { border: colors.info, bg: colors.backgroundDeep };
    }
  })();

  const icon = toast.type === 'success' ? '✅' : toast.type === 'error' ? '⚠️' : toast.type === 'warn' ? '⚠️' : 'ℹ️';

  return (
    <View
      style={[
        styles.toast,
        {
          backgroundColor: palette.bg,
          borderRadius: radii.md,
          borderLeftWidth: 3,
          borderLeftColor: palette.border,
        },
      ]}
    >
      <Text style={{ fontSize: 15, lineHeight: 20 }}>{icon}</Text>
      <View style={{ flex: 1, marginLeft: 10 }}>
        {toast.title ? (
          <Text style={{ color: colors.cardText, fontSize: 12, fontWeight: '700', marginBottom: 2 }}>
            {toast.title}
          </Text>
        ) : null}
        <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>{toast.message}</Text>
      </View>
      <View style={[styles.progressBase, { backgroundColor: colors.surface3 ?? colors.surfaceMuted }]}>
        <Animated.View style={[styles.progressFill, { backgroundColor: palette.border }, barStyle]} />
      </View>
    </View>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}

const styles = StyleSheet.create({
  stack: {
    position: 'absolute',
    top: 54,
    left: 16,
    right: 16,
    maxWidth: 420,
    alignSelf: 'center',
    zIndex: 9999,
    gap: 9,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    shadowColor: 'rgba(0,0,0,0.25)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 10,
  },
  progressBase: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 3 },
  progressFill: { height: '100%' },
});
