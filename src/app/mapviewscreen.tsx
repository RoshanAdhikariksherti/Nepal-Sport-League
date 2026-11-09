import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLiveMapChallenges } from '@/hooks/use-live-map-challenges';
import { screenColumn } from '@/lib/responsive';
import LiveMap from '../components/live-map';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { Skeleton, SkeletonBlock } from '@/components/shimmer';
export default function MapViewScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, zIndex: 2 },
  backBtn: { width: 36, height: 40, justifyContent: 'center', alignItems: 'center' },
  locationBox: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18 },
  locationText: { flexShrink: 1, color: colors.text, fontSize: 12, fontWeight: '600' },
  listToggle: { backgroundColor: colors.accent, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 4 },
  listText: { color: colors.background, fontWeight: 'bold', fontSize: 12 },
  mapArea: { flex: 1, minHeight: 200, position: 'relative', overflow: 'hidden' },
  statusPill: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 18, backgroundColor: 'rgba(2, 24, 14, 0.92)' },
  statusLive: { borderWidth: 1, borderColor: colors.accent },
  statusDemo: { borderWidth: 1, borderColor: colors.borderMuted },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.textFaint },
  statusDotLive: { backgroundColor: colors.accent },
  statusText: { color: colors.text, fontSize: 11, fontWeight: '600' },
  emptyPill: { position: 'absolute', alignSelf: 'center', top: '45%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: 'rgba(2, 24, 14, 0.92)' },
  emptyText: { color: colors.text, fontSize: 12 },
  bottomCard: { backgroundColor: colors.surface, padding: 14, borderRadius: 14 },
  footer: { width: '100%', maxWidth: 584, alignSelf: 'center', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' },
  badgeText: commonStyles.avatarText,
  teamCopy: { flex: 1, minWidth: 0 },
  teamTitle: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
  teamSub: { color: colors.textSoft, fontSize: 11, marginTop: 3 },
  distText: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  timeText: { color: colors.textSecondary, fontSize: 12, marginVertical: 10, lineHeight: 17 },
  acceptBtn: { backgroundColor: colors.accent, paddingVertical: 12, borderRadius: 9, alignItems: 'center' },
  acceptText: { color: colors.background, fontWeight: 'bold', fontSize: 14 },
}), [colors]);

  const navigation = useAppNavigation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { challenges: liveChallenges, isLive, isLoading } = useLiveMapChallenges();
  const challenges = liveChallenges;
  const selectedChallenge = useMemo(
    () => challenges.find((challenge) => challenge.id === selectedId) ?? challenges[0] ?? null,
    [challenges, selectedId],
  );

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

        <View style={styles.locationBox}>
          <Ionicons name="location-sharp" size={14} color={colors.accent} />
          <Text style={styles.locationText} numberOfLines={1}>Challenge locations</Text>
        </View>

        <TouchableOpacity
          style={styles.listToggle}
          accessibilityRole="button"
          accessibilityLabel="Switch to List View"
          onPress={() => navigation.navigate('FindMatch')}
        >
          <Ionicons name="menu" size={16} color={colors.background} />
          <Text style={styles.listText}>List</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.mapArea}>
        <LiveMap challenges={challenges} selectedId={selectedChallenge?.id ?? null} onSelect={setSelectedId} />
        <View style={[styles.statusPill, isLive ? styles.statusLive : styles.statusDemo]}>
          {isLoading ? <Skeleton><SkeletonBlock width={10} height={10} radius={5} /></Skeleton> : <View style={[styles.statusDot, isLive && styles.statusDotLive]} />}
          <Text style={styles.statusText}>{isLoading ? 'Updating map' : isLive ? 'Live challenges' : 'Challenges are temporarily unavailable'}</Text>
        </View>
        {!isLoading && isLive && challenges.length === 0 && (
          <View style={styles.emptyPill}>
            <Text style={styles.emptyText}>No open challenges in the map yet.</Text>
          </View>
        )}
      </View>

      <View style={styles.footer}>
      {selectedChallenge ? (
        <View style={styles.bottomCard}>
          <View style={styles.cardHeader}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{selectedChallenge.initials}</Text>
            </View>
            <View style={styles.teamCopy}>
              <Text style={styles.teamTitle} numberOfLines={1}>{selectedChallenge.name}</Text>
              <Text style={styles.teamSub} numberOfLines={1}>{selectedChallenge.sport} · {selectedChallenge.format}</Text>
            </View>
          </View>
          <Text style={styles.timeText} numberOfLines={2}>{selectedChallenge.date} · {selectedChallenge.ground}</Text>
          <TouchableOpacity
            style={styles.acceptBtn}
            onPress={() => navigation.navigate('ChallengeDetail', { id: selectedChallenge.id })}
          >
            <Text style={styles.acceptText}>View challenge</Text>
          </TouchableOpacity>
        </View>
      ) : !isLoading && isLive ? <View style={styles.bottomCard}><Text style={styles.emptyText}>No open challenges with map locations yet.</Text></View> : null}
      </View>
    </SafeAreaView>
  );
}

