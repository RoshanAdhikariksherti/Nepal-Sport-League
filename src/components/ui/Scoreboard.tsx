import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';

type ScoreboardProps = {
  teamA: string;
  teamB: string;
  scoreA: number;
  scoreB: number;
  status?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Scoreboard matching the demo's `.scoreboard` — a dark gradient card with
 * large scores and team names.
 */
export function Scoreboard({ teamA, teamB, scoreA, scoreB, status, style }: ScoreboardProps) {
  const { colors, radii } = useTheme();

  return (
    <View
      style={[
        styles.scoreboard,
        {
          backgroundColor: colors.backgroundDeep,
          borderRadius: radii.lg,
        },
        style,
      ]}
    >
      <View style={styles.teamBox}>
        <Text style={{ color: colors.textSecondary, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase' }}>
          {teamA}
        </Text>
        <Text style={{ color: colors.cardText, fontSize: 48, fontWeight: '800', lineHeight: 1, marginTop: 8 }}>
          {scoreA}
        </Text>
      </View>
      <View style={styles.vsBox}>
        <Text style={{ color: colors.textMuted, fontSize: 24, fontWeight: '700' }}>VS</Text>
        {status ? (
          <Text style={{ color: colors.textSecondary, fontSize: 10, marginTop: 4, textTransform: 'uppercase' }}>
            {status}
          </Text>
        ) : null}
      </View>
      <View style={styles.teamBox}>
        <Text style={{ color: colors.textSecondary, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase' }}>
          {teamB}
        </Text>
        <Text style={{ color: colors.cardText, fontSize: 48, fontWeight: '800', lineHeight: 1, marginTop: 8 }}>
          {scoreB}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scoreboard: {
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  teamBox: { flex: 1, alignItems: 'center' },
  vsBox: { paddingHorizontal: 16, alignItems: 'center' },
});
