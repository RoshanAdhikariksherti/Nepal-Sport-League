import { forwardRef } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';

type MetricCardProps = {
  value: string | number;
  label: string;
  note?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Metric card matching the demo's `.metric` — a compact KPI tile with label,
 * large value and optional accent note.
 */
export const MetricCard = forwardRef<View, MetricCardProps>(function MetricCard(
  { value, label, note, style },
  ref,
) {
  const { colors, radii, shadows } = useTheme();

  return (
    <View
      ref={ref}
      style={[
        styles.metric,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.lg,
          ...shadows.sm,
        },
        style,
      ]}
    >
      <Text style={{ color: colors.textMuted, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9, textTransform: 'uppercase' }}>
        {label}
      </Text>
      <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.4, marginVertical: 7, fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
      {note ? (
        <Text style={{ color: colors.primary, fontSize: 10.5, fontWeight: '700' }}>{note}</Text>
      ) : null}
    </View>
  );
});

type StatInlineProps = {
  items: { label: string; value: string | number }[];
  style?: StyleProp<ViewStyle>;
};

/** Inline stats row matching the demo's `.stat-inline`. */
export function StatInline({ items, style }: StatInlineProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.statRow, style]}>
      {items.map((item) => (
        <View key={item.label} style={styles.statItem}>
          <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }}>
            {item.value}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 10.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 }}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

type KeyValueProps = {
  pairs: { key: string; value: string | React.ReactNode }[];
  style?: StyleProp<ViewStyle>;
};

/** Key-value list matching the demo's `.kv`. */
export function KeyValue({ pairs, style }: KeyValueProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.kv, style]}>
      {pairs.map((pair) => (
        <View key={pair.key} style={styles.kvRow}>
          <Text style={{ color: colors.textMuted, fontSize: 12.5, fontWeight: '700', minWidth: 90 }}>
            {pair.key}
          </Text>
          <View style={{ flex: 1 }}>
            {typeof pair.value === 'string' ? (
              <Text style={{ color: colors.text, fontSize: 12.5 }}>{pair.value}</Text>
            ) : (
              pair.value
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  metric: { padding: 15, minWidth: 0, borderWidth: 1 },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  statItem: { minWidth: 74 },
  kv: { gap: 8 },
  kvRow: { flexDirection: 'row', gap: 16 },
});
