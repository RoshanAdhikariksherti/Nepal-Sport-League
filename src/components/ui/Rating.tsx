import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';

type StarRatingProps = {
  value: number;
  onChange?: (value: number) => void;
  readOnly?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Star rating input/display matching the demo's `.stars`. Interactive when
 * onChange is provided.
 */
export function StarRating({ value, onChange, readOnly = !onChange, size = 20, style }: StarRatingProps) {
  const { colors } = useTheme();
  const [hover, setHover] = useState<number | null>(null);

  const displayValue = hover ?? value;

  return (
    <View style={[styles.stars, style]}>
      {Array.from({ length: 5 }).map((_, i) => {
        const starValue = i + 1;
        const active = starValue <= displayValue;
        return (
          <Pressable
            key={i}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            disabled={readOnly}
            onPress={() => onChange?.(starValue)}
            onHoverIn={() => !readOnly && setHover(starValue)}
            onHoverOut={() => !readOnly && setHover(null)}
            style={({ pressed }) => [
              styles.starBtn,
              { transform: pressed ? [{ scale: 0.95 }] : undefined },
            ]}
          >
            <Text
              style={{
                fontSize: size,
                color: active ? colors.accent : colors.border,
                lineHeight: size,
              }}
            >
              ★
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type ProgressProps = {
  value: number; // 0-100
  label?: string;
  showValue?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Progress bar matching the demo's `.progress`.
 */
export function Progress({ value, label, showValue, style }: ProgressProps) {
  const { colors, radii } = useTheme();
  const clamped = Math.min(100, Math.max(0, value));

  return (
    <View style={[styles.progressWrap, style]}>
      {label ? (
        <View style={styles.progressLabelRow}>
          <Text style={{ color: colors.textMuted, fontSize: 10.5 }}>{label}</Text>
          {showValue ? (
            <Text style={{ color: colors.textMuted, fontSize: 10.5 }}>{clamped}%</Text>
          ) : null}
        </View>
      ) : null}
      <View
        style={[
          styles.progressTrack,
          { backgroundColor: colors.surface3 ?? colors.surfaceMuted, borderRadius: radii.pill },
        ]}
      >
        <View
          style={[
            styles.progressFill,
            {
              width: `${clamped}%`,
              backgroundColor: colors.primary,
              borderRadius: radii.pill,
            },
          ]}
        />
      </View>
    </View>
  );
}

type BarLineProps = {
  label: string;
  value: number; // 0-100
  valueLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Bar line matching the demo's `.barline` — a labelled progress row.
 */
export function BarLine({ label, value, valueLabel, style }: BarLineProps) {
  const { colors } = useTheme();
  const clamped = Math.min(100, Math.max(0, value));

  return (
    <View style={[styles.barline, style]}>
      <Text style={{ color: colors.textSecondary, fontSize: 11.5, width: 120 }}>{label}</Text>
      <View
        style={[
          styles.barlineTrack,
          { backgroundColor: colors.surface3 ?? colors.surfaceMuted },
        ]}
      >
        <View
          style={[
            styles.barlineFill,
            { width: `${clamped}%`, backgroundColor: colors.primary },
          ]}
        />
      </View>
      <Text style={{ color: colors.textMuted, fontSize: 10.5, width: 42, textAlign: 'right' }}>
        {valueLabel ?? `${clamped}%`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', gap: 2 },
  starBtn: { padding: 0 },
  progressWrap: { gap: 6 },
  progressLabelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  progressTrack: { height: 7 },
  progressFill: { height: '100%' },
  barline: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 6 },
  barlineTrack: { flex: 1, height: 7, borderRadius: 4 },
  barlineFill: { height: '100%', borderRadius: 4 },
});
