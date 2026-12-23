import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { IconButton, type IconButtonSize, type IconButtonVariant } from './IconButton';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';
import type { BackTarget } from '@/lib/navigation-back';

type BackButtonProps = {
  /**
   * Where to land when there is no navigation history (cold deep link, push
   * notification, web URL, app restart). Screens that belong to a nested flow
   * should name their parent screen; everything else can rely on the default
   * resolved by `@/lib/navigation-back`.
   */
  fallback?: BackTarget;
  /** Overrides the localised accessibility label. */
  label?: string;
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  style?: StyleProp<ViewStyle>;
};

/**
 * The app-wide back affordance: one icon, one touch target, one behaviour.
 *
 * Delegates to `useAppNavigation().goBack`, which pops when the navigator has
 * history and otherwise replaces to a route that is guaranteed to be
 * registered, so the button never strands the user on a dead screen.
 */
export function BackButton({
  fallback,
  label,
  size = 'md',
  variant = 'ghost',
  style,
}: BackButtonProps) {
  const { goBack } = useAppNavigation();
  const { language } = useLanguage();

  return (
    <IconButton
      icon="chevron-back"
      size={size}
      variant={variant}
      hitSlop={10}
      accessibilityLabel={label ?? (language === 'ne' ? 'पछाडि जानुहोस्' : 'Go back')}
      onPress={() => goBack(fallback)}
      style={[styles.button, style]}
    />
  );
}

const styles = StyleSheet.create({
  // Keeps the 44pt target from shifting the header row on any platform.
  button: { marginStart: -4 },
});
