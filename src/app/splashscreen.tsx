import React, { useEffect, useMemo } from 'react';

import { useRouter } from 'expo-router';
import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { hasCompletedOnboarding } from '@/hooks/onboarding-state';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useAuthSession } from '@/lib/auth-session';
import StadiumFloodlights from '@/components/stadium-floodlights';
import { useThemeColors } from '@/theme/theme-context';

export default function SplashScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.gradientStart,
  },
  gradient: {
    ...StyleSheet.absoluteFill,
  },
  glassCard: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
    shadowColor: colors.gradientEnd,
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 8,
  },
  beamContainer: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  leftBeam: {
    backgroundColor: 'rgba(128, 222, 234, 0.10)',
    transform: [{ rotate: '-15deg' }],
    left: -20,
    top: -50,
  },
  rightBeam: {
    backgroundColor: 'rgba(128, 222, 234, 0.10)',
    transform: [{ rotate: '15deg' }],
    right: -20,
    top: -50,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    zIndex: 2,
  },
  shieldOuter: {
    width: 100,
    height: 120,
    borderWidth: 3,
    borderColor: colors.accent,
    borderBottomLeftRadius: 50,
    borderBottomRightRadius: 50,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginBottom: 24,
  },
  shieldInner: {
    width: 84,
    height: 104,
    borderWidth: 1.5,
    borderColor: colors.accentEmerald,
    borderBottomLeftRadius: 42,
    borderBottomRightRadius: 42,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  logoTitle: {
    fontSize: 56,
    fontWeight: '900',
    color: colors.text,
    letterSpacing: 2,
    lineHeight: 60,
  },
  logoSubtitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.accent,
    letterSpacing: 3,
    marginTop: 4,
    marginBottom: 12,
  },
  tagline: {
    fontSize: 14,
    color: colors.textMuted,
    fontWeight: '400',
  },
  fieldContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 36,
    overflow: 'hidden',
  },
  centerLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  centerCircle: {
    position: 'absolute',
    top: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
    zIndex: 3,
  },
  activeDot: {
    width: 24,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  inactiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.trackNeutral,
  },
}), [colors]);

  const router = useRouter();
  const { session, isLoading } = useAuthSession();
  const { width, height } = useWindowDimensions();
  const scale = Math.max(0.7, Math.min(1, width / 380, height / 760));
  const beamWidth = Math.min(width * 0.45, 480);
  const beamHeight = Math.min(height * 0.5, 480);
  const fieldHeight = Math.max(90, Math.min(180, height * 0.26));
  const centerCircleWidth = Math.min(width * 0.9, 640);

  useEffect(() => {
    let isActive = true;
    if (isLoading) return () => { isActive = false; };
    const timer = setTimeout(() => {
      void hasCompletedOnboarding().then((hasCompleted) => {
        if (!isActive) return;
        // An authenticated user always goes to the app. Sending them to the
        // onboarding first would strand them there, because the onboarding
        // exit points at the login screen, which is not registered while a
        // session exists.
        if (!isSupabaseConfigured || !session) {
          if (!hasCompleted) router.replace('/onboardingscreen');
          else router.replace('/auth/login');
          return;
        }
        router.replace('/(tabs)/home');
      });
    }, 900);

    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, [isLoading, router, session]);

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient
        colors={[colors.gradientStart, colors.gradientMid, colors.gradientEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}
      />
      {/* Background Spotlight Beams */}
      <View style={styles.beamContainer}>
        <View style={[styles.leftBeam, { width: beamWidth, height: beamHeight }]} />
        <View style={[styles.rightBeam, { width: beamWidth, height: beamHeight }]} />
      </View>

      <StadiumFloodlights />

      {/* Main Content */}
      <View style={styles.content}>
        <View style={styles.glassCard}>
        {/* Shield Logo */}
        <View style={[styles.shieldOuter, { width: 100 * scale, height: 120 * scale, borderBottomLeftRadius: 50 * scale, borderBottomRightRadius: 50 * scale, marginBottom: 24 * scale }]}>
          <View style={[styles.shieldInner, { width: 84 * scale, height: 104 * scale, borderBottomLeftRadius: 42 * scale, borderBottomRightRadius: 42 * scale }]}>
            <Ionicons name="football" size={54 * scale} color={colors.accent} />
          </View>
        </View>

        {/* Branding Text */}
        <Text style={[styles.logoTitle, { fontSize: 56 * scale, lineHeight: 60 * scale }]}>NSL</Text>
        <Text style={[styles.logoSubtitle, { fontSize: 16 * scale, letterSpacing: 3 * scale, marginBottom: 12 * scale }]}>NEPAL SPORT LEAGUE</Text>
        <Text style={[styles.tagline, { fontSize: 14 * scale }]}>Find a team, Find a match.</Text>
        </View>
      </View>

      {/* Ground Field Lines */}
      <View style={[styles.fieldContainer, { height: fieldHeight }]}>
        <View style={styles.centerLine} />
        <View style={[styles.centerCircle, { width: centerCircleWidth, height: fieldHeight, borderRadius: centerCircleWidth / 2 }]} />

        {/* Pagination Dots */}
        <View style={styles.paginationRow}>
          <View style={styles.activeDot} />
          <View style={styles.inactiveDot} />
          <View style={styles.inactiveDot} />
        </View>

      </View>
    </SafeAreaView>
  );
}


