import { useCallback } from 'react';
import { Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';

/**
 * Web-only mitigation for the React Native Web / react-navigation warning:
 *
 *   "Blocked aria-hidden on an element because its descendant retained focus."
 *
 * When you navigate away from a screen, react-navigation marks the outgoing
 * screen container `aria-hidden="true"` (and `display:none`). If a focusable
 * element on that screen — typically the `<button>` the user just tapped —
 * still holds DOM focus at that moment, the browser logs the warning above.
 *
 * This hook blurs whatever element currently has focus the instant the screen
 * loses focus, so no descendant is left focused inside the now-hidden container.
 * It is a no-op on native platforms.
 */
export function useBlurOnDeactivate(): void {
  useFocusEffect(
    useCallback(() => {
      return () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const active = document.activeElement as HTMLElement | null;
        if (active && typeof active.blur === 'function') {
          active.blur();
        }
      };
    }, []),
  );
}
