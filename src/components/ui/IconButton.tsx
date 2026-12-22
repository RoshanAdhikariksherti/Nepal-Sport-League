import { forwardRef } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';

export type IconButtonSize = 'sm' | 'md' | 'lg';
export type IconButtonVariant = 'ghost' | 'soft' | 'outline';

type IconButtonProps = {
  icon: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  accessibilityLabel: string;
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  hitSlop?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

const ICON_SIZE: Record<IconButtonSize, number> = {
  sm: control.iconSm,
  md: control.iconMd,
  lg: control.iconLg,
};

/**
 * Accessible icon-only button. Always renders at least a `control.touchTargetMin`
 * (44) square touch target and requires an `accessibilityLabel` so screen
 * readers announce the action. Colour comes from the active theme.
 */
export const IconButton = forwardRef<View, IconButtonProps>(function IconButton(
  {
    icon,
    onPress,
    accessibilityLabel,
    size = 'md',
    variant = 'ghost',
    hitSlop = 8,
    disabled = false,
    style,
  },
  ref,
) {
  const { colors, radii } = useTheme();
  const inactive = disabled || !onPress;
  const iconColor = variant === 'ghost' ? colors.textSecondary : colors.primary;

  const surface = (() => {
    switch (variant) {
      case 'ghost':
        return { backgroundColor: 'transparent', borderWidth: 0, borderColor: 'transparent' };
      case 'soft':
        return { backgroundColor: colors.primaryLight, borderWidth: 0, borderColor: 'transparent' };
      case 'outline':
        return { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border };
    }
  })();

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={hitSlop}
      style={({ pressed }) => [
        styles.base,
        {
          width: control.touchTargetMin,
          height: control.touchTargetMin,
          borderRadius: radii.md,
          ...surface,
        },
        pressed && !inactive && { opacity: 0.8 },
        inactive && styles.inactive,
        style,
      ]}
    >
      <Ionicons name={icon} size={ICON_SIZE[size]} color={iconColor} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inactive: { opacity: 0.5 },
});
