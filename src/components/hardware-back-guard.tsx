import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';
import { usePathname } from 'expo-router';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { isRootRoute } from '@/lib/navigation-back';

/**
 * Android hardware-back behaviour for the whole app.
 *
 * React Navigation pops the stack for free, but when a screen was opened cold
 * (deep link, push notification, web URL, app restart) there is nothing to pop
 * and the default handler exits the app from a nested screen. This guard keeps
 * the hardware button identical to the visible back button in that case, and
 * deliberately leaves the default behaviour alone on root screens so the app
 * still exits/minimises from a tab.
 *
 * Renders nothing and registers no listener on iOS/web, so it cannot conflict
 * with modal or drawer dismissal handled by the navigator.
 */
export function HardwareBackGuard() {
  const pathname = usePathname();
  const { goBack } = useAppNavigation();

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      // Root screens (tabs, splash, login, signup, callback) own their own
      // back semantics: let the system exit/minimise.
      if (isRootRoute(pathname)) return false;

      const result = goBack();
      return result !== 'noop';
    });

    return () => subscription.remove();
  }, [goBack, pathname]);

  return null;
}
