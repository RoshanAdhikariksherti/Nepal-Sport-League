import React, { forwardRef } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';
import { BackButton } from './BackButton';

type PageHeadProps = {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Page header matching the demo's `.page-head` with eyebrow, title, subtitle
 * and actions slot.
 */
export function PageHead({ title, subtitle, eyebrow, actions, style }: PageHeadProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.pageHead, style]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {eyebrow ? (
          <Text style={{ color: colors.primary, fontSize: 10.5, fontWeight: '800', letterSpacing: 1.4, textTransform: 'uppercase', marginBottom: 6 }}>
            {eyebrow}
          </Text>
        ) : null}
        {title ? (
          <Text style={{ color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.4, marginBottom: 6 }}>
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13, maxWidth: 700, lineHeight: 21 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actions ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{actions}</View> : null}
    </View>
  );
}

type ScreenHeaderProps = {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  /**
   * Renders the shared back affordance in the leading slot. Ignored when `left`
   * is supplied, so a screen can never end up with two back buttons. Pass an
   * object to name the fallback route for cold deep links.
   */
  back?: boolean | { fallback?: string; label?: string; size?: 'sm' | 'md' | 'lg' };
  style?: StyleProp<ViewStyle>;
};

/**
 * Screen header for tab/drawer screens with left/right action slots.
 */
export function ScreenHeader({ title, subtitle, left, right, back, style }: ScreenHeaderProps) {
  const { colors } = useTheme();
  const leading = left ?? (back ? <BackButton fallback={typeof back === 'object' ? back.fallback : undefined} label={typeof back === 'object' ? back.label : undefined} size={typeof back === 'object' && back.size ? back.size : 'md'} /> : null);

  return (
    <View style={[styles.screenHeader, { borderBottomColor: colors.borderHairline }, style]}>
      {leading ? <View style={styles.headerLeftSlot}>{leading}</View> : null}
      <View style={styles.headerCopy}>
        <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
        {subtitle ? (
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>{subtitle}</Text>
        ) : null}
      </View>
      {right ? <View style={styles.headerRightSlot}>{right}</View> : null}
    </View>
  );
}

type ListRowProps = {
  title: string;
  subtitle?: string;
  meta?: string;
  avatar?: React.ReactNode;
  actions?: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * List row matching the demo's `.list-row`. Use for directories and lists.
 */
export const ListRow = forwardRef<View, ListRowProps>(function ListRow({ title, subtitle, meta, avatar, actions, onPress, style }, ref) {
  const { colors, radii } = useTheme();

  return (
    <Pressable
      ref={ref}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.listRow,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.md,
        },
        style,
        onPress && pressed ? { opacity: 0.92, transform: [{ scale: 0.994 }] } : {},
      ]}
      onPress={onPress}
    >
      {avatar ? <View>{avatar}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '700' }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
        {meta ? (
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>{meta}</Text>
        ) : null}
      </View>
      {actions ? <View style={{ flexDirection: 'row', gap: 6 }}>{actions}</View> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  pageHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, marginBottom: 24, flexWrap: 'wrap' },
  screenHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  headerLeftSlot: { minWidth: 36, alignItems: 'center', justifyContent: 'center' },
  headerRightSlot: { minWidth: 36, alignItems: 'flex-end', justifyContent: 'center' },
  headerCopy: { flex: 1, minWidth: 0 },
  listRow: { flexDirection: 'row', alignItems: 'center', padding: 13, borderWidth: 1, gap: 12 },
  clickable: { cursor: 'pointer' },
});
