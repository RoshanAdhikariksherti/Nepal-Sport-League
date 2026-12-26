import Ionicons from '@expo/vector-icons/Ionicons';
import { forwardRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';

export type ButtonVariant =
  | 'primary'
  | 'soft'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'warn';
export type ButtonSize = 'sm' | 'md' | 'lg';

type ButtonProps = {
  label?: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: keyof typeof Ionicons.glyphMap;
  iconRight?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  block?: boolean;
  iconOnly?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  children?: React.ReactNode;
};

const SIZE_TOKENS: Record<
  ButtonSize,
  { padV: number; padH: number; font: number; radius: number; icon: number }
> = {
  sm: { padV: 8, padH: 12, font: 11.5, radius: 9, icon: 14 },
  md: { padV: 11, padH: 15, font: 12.5, radius: 12, icon: 16 },
  lg: { padV: 14, padH: 20, font: 14, radius: 16, icon: 18 },
};

/**
 * Single button primitive for the whole app, mirroring the demo's `.btn`
 * variants. Colour always comes from the active theme so light/dark switching
 * needs no per-screen work.
 */
export const Button = forwardRef<View, ButtonProps>(function Button(
  {
    label,
    onPress,
    variant = 'primary',
    size = 'md',
    icon,
    iconRight,
    loading = false,
    disabled = false,
    block = false,
    iconOnly = false,
    style,
    accessibilityLabel,
    children,
  },
  ref,
) {
  const { colors, isDark, radii, shadows } = useTheme();
  const token = SIZE_TOKENS[size];
  const inactive = disabled || loading || !onPress;

  const palette = (() => {
    switch (variant) {
      case 'primary':
        return { bg: colors.primary, fg: colors.onPrimary, border: colors.primary };
      case 'soft':
        return {
          bg: colors.primarySoft,
          fg: isDark ? colors.textAccent : colors.primary,
          border: colors.borderHairline,
        };
      case 'outline':
        return { bg: colors.surface, fg: colors.text, border: colors.border };
      case 'ghost':
        return { bg: 'transparent', fg: colors.textSecondary, border: 'transparent' };
      case 'danger':
        return { bg: colors.dangerSoft, fg: colors.dangerText ?? colors.danger, border: colors.dangerBorder };
      case 'warn':
        return { bg: colors.warningSoft, fg: colors.warning, border: colors.warningSoft };
    }
  })();

  const square = iconOnly
    ? {
        width: Math.max(control.touchTargetMin, token.padV * 2 + token.icon + 8),
        height: Math.max(control.touchTargetMin, token.padV * 2 + token.icon + 8),
      }
    : {};

  const minHeight =
    size === 'sm' || iconOnly
      ? Math.max(control.touchTargetMin, token.padV * 2 + token.font + 8)
      : token.padV * 2 + token.font + 8;

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: radii.md,
          paddingVertical: iconOnly ? 0 : token.padV,
          paddingHorizontal: iconOnly ? 0 : token.padH,
          minHeight,
          ...(variant !== 'ghost' ? shadows.sm : null),
        },
        square,
        block && styles.block,
        pressed && !inactive && { opacity: 0.86, transform: [{ scale: 0.985 }] },
        inactive && styles.inactive,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={token.icon} color={palette.fg} /> : null}
          {label ? (
            <Text
              numberOfLines={1}
              style={{ color: palette.fg, fontSize: token.font, fontWeight: '700' }}
            >
              {label}
            </Text>
          ) : null}
          {children}
          {iconRight ? (
            <Ionicons name={iconRight} size={token.icon} color={palette.fg} />
          ) : null}
        </>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
  },
  block: { alignSelf: 'stretch', width: '100%' },
  inactive: { opacity: 0.55 },
});
