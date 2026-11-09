import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn, screenColumn } from '@/lib/responsive';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

export default function EmptyStateScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  title: commonStyles.headerTitle,
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 },
  emptySub: { color: colors.textMuted, fontSize: 13, textAlign: 'center', marginBottom: 24, lineHeight: 18 },
  primaryBtn: { backgroundColor: colors.accent, width: '100%', paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginBottom: 10 },
  primaryText: { color: colors.background, fontWeight: 'bold', fontSize: 15 },
  secBtn: { backgroundColor: colors.surface, width: '100%', paddingVertical: 14, borderRadius: 8, alignItems: 'center' },
  secText: { color: colors.text, fontWeight: '600', fontSize: 14 },
}), [colors]);

  const navigation = useAppNavigation();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.title}>Find a match</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={[styles.content, formColumn]}>
        <Ionicons name="football-outline" size={72} color={colors.surface} style={{ marginBottom: 16 }} />
        <Text style={styles.emptyTitle}>No challenges available</Text>
        <Text style={styles.emptySub}>
          There are no upcoming challenges to show right now. Post one for your team or check again later.
        </Text>

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => navigation.navigate('NewChallenge')}
        >
          <Text style={styles.primaryText}>Post your own challenge</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secBtn}
          onPress={() => navigation.navigate('FindMatch')}
        >
          <Text style={styles.secText}>Browse challenges</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

