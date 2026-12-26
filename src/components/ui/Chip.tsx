import { forwardRef } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';

type ChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Chip matching the demo's `.chip`. Use in a flex-wrap row for a chip group.
 */
export const Chip = forwardRef<View, ChipProps>(function Chip(
  { label, selected, onPress, disabled, style },
  ref,
) {
  const { colors, radii } = useTheme();

  return (
    <Pressable
      ref={ref}
      accessibilityRole="checkbox"
      accessibilityState={{ selected }}
      disabled={disabled}
      onPress={onPress}
      // Chip stays visually compact; hitSlop grows the tappable area to the
      // control.touchTargetMin (44) guideline without altering chip-row layout.
      hitSlop={{ top: Math.round((control.touchTargetMin - 30) / 2), bottom: Math.round((control.touchTargetMin - 30) / 2), left: 4, right: 4 }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          borderRadius: radii.pill,
          paddingHorizontal: 13,
          paddingVertical: 7,
        },
        pressed && !disabled && { opacity: 0.85 },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text
        style={{
          color: selected ? colors.onPrimary : colors.textSecondary,
          fontSize: 11.5,
          fontWeight: '700',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
});

type ChipGroupProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Horizontal chip row with wrapping. */
export function ChipGroup({ children, style }: ChipGroupProps) {
  return <View style={[styles.group, style]}>{children}</View>;
}

type SegmentedProps = {
  options: { label: string; value: string }[];
  value: string;
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * Segmented control matching the demo's `.segmented`.
 */
export function Segmented({ options, value, onChange, style }: SegmentedProps) {
  const { colors, radii } = useTheme();

  return (
    <View
      style={[
        styles.segmented,
        { backgroundColor: colors.surface3 ?? colors.surfaceMuted, borderRadius: radii.md },
        style,
      ]}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            style={({ pressed }) => [
              styles.segment,
              active && {
                backgroundColor: colors.surface,
                shadowColor: colors.ink900,
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.08,
                shadowRadius: 2,
                elevation: 1,
              },
              pressed && active && { opacity: 0.9 },
            ]}
          >
            <Text
              style={{
                color: active ? colors.text : colors.textSecondary,
                fontSize: 11.5,
                fontWeight: '700',
              }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type TabsProps = {
  tabs: { label: string; value: string }[];
  value: string;
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * Tabs matching the demo's `.tabs` with an underline indicator.
 */
export function Tabs({ tabs, value, onChange, style }: TabsProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.tabs, { borderBottomColor: colors.divider }, style]}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <Pressable
            key={tab.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(tab.value)}
            style={[styles.tab, { borderBottomColor: active ? colors.primary : 'transparent' }]}
          >
            <Text
              style={{
                color: active ? colors.primary : colors.textSecondary,
                fontSize: 12.5,
                fontWeight: '700',
                paddingBottom: 10,
              }}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, minWidth: 56, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  segmented: { flexDirection: 'row', padding: 3, gap: 2 },
  // flexGrow (not flex:1) keeps segments usable inside a horizontal ScrollView
  // (teammanagementscreen) while still filling/equalizing width in bounded rows.
  segment: { paddingHorizontal: 13, paddingVertical: 6, borderRadius: 6, minHeight: control.touchTargetMin, flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, overflow: 'hidden' },
  tab: { borderBottomWidth: 2, paddingHorizontal: 14 },
});
