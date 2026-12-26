import { forwardRef } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';

type CardProps = {
  children: React.ReactNode;
  variant?: 'default' | 'flush' | 'accent';
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
};

/**
 * Card primitive matching the demo's `.card`. Use `variant="flush"` for
 * p=0 cards with overflow:hidden, or `variant="accent"` for a stronger border.
 */
export const Card = forwardRef<View, CardProps>(function Card(
  { children, variant = 'default', style, onPress },
  ref,
) {
  const { colors, radii, shadows } = useTheme();

  const cardBaseStyle = [
    styles.card,
    {
      backgroundColor: colors.surface,
      borderColor: variant === 'accent' ? colors.borderStrong : colors.border,
      borderRadius: radii.lg,
      ...shadows.md,
    },
    variant === 'flush' && styles.flush,
    style,
  ];

  if (!onPress) {
    return (
      <View ref={ref} style={cardBaseStyle}>
        {children}
      </View>
    );
  }

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      style={({ pressed }) => [
        ...cardBaseStyle,
        pressed ? { opacity: 0.93, transform: [{ scale: 0.994 }] } : undefined,
      ]}
      onPress={onPress}
    >
      {children}
    </Pressable>
  );
});

type CardHeadProps = {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Card header row matching the demo's `.card-head`. Pass actions (buttons,
 * pills, etc.) to be rendered on the right.
 */
export function CardHead({ title, subtitle, actions, style }: CardHeadProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.head, style]}>
      <View style={styles.headCopy}>
        {title ? (
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{title}</Text>
        ) : null}
        {subtitle ? (
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actions ? <View style={styles.headActions}>{actions}</View> : null}
    </View>
  );
}

type SectionTitleProps = {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Overrides the heading text color (e.g. to follow the active theme accent). */
  titleColor?: string;
};

/** Section heading matching the demo's `.section-title`. */
export function SectionTitle({ title, subtitle, actions, style, titleColor }: SectionTitleProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.section, style]}>
      <View>
        {title ? (
          <Text style={{ color: titleColor ?? colors.text, fontSize: 16, fontWeight: '800', letterSpacing: -0.3 }}>
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actions ? <View style={styles.sectionActions}>{actions}</View> : null}
    </View>
  );
}

type DividerProps = {
  style?: StyleProp<ViewStyle>;
  inset?: boolean;
};

/** Horizontal rule matching the demo's `.divider`. */
export function Divider({ style, inset }: DividerProps) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.divider,
        inset && styles.dividerInset,
        { backgroundColor: colors.divider },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderWidth: 1 },
  flush: { padding: 0, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 },
  headCopy: { flex: 1 },
  headActions: { flexDirection: 'row', gap: 8 },
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 24, marginBottom: 8 },
  sectionActions: { flexDirection: 'row', gap: 8 },
  divider: { height: 1, marginVertical: 12 },
  dividerInset: { marginHorizontal: 16 },
});
