import React, { useEffect, useMemo, useState } from 'react';

import { useRouter } from 'expo-router';
import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions,
  ActivityIndicator,
  AccessibilityInfo,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { hasCompletedOnboarding } from '@/hooks/onboarding-state';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useAuthSession } from '@/lib/auth-session';
import StadiumFloodlights from '@/components/stadium-floodlights';
import { BrandLogo } from '@/components/brand-logo';
import { ThemedBackground } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';

export default function SplashScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(() => StyleSheet.create({
  container: {
    flex: 1,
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
    backgroundColor: colors.glow,
    opacity: 0.1,
    transform: [{ rotate: '-15deg' }],
    left: -20,
    top: -50,
  },
  rightBeam: {
    backgroundColor: colors.glow,
    opacity: 0.1,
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
  tagline: {
    fontSize: 14,
    color: colors.textMuted,
    fontWeight: '400',
    textAlign: 'center',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 28,
  },
  loadingLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textMuted,
    letterSpacing: 0.3,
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
    backgroundColor: colors.divider,
  },
  centerCircle: {
    position: 'absolute',
    top: 10,
    borderWidth: 1,
    borderColor: colors.divider,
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

  // Respect the platform reduce-motion setting for the entrance animation.
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const appear = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      appear.value = 1;
      return;
    }
    appear.value = 0;
    appear.value = withDelay(80, withTiming(1, { duration: 320, easing: Easing.out(Easing.ease) }));
  }, [reduceMotion, appear]);
  const cardStyle = useAnimatedStyle(() => ({
    opacity: appear.value,
    transform: [
      { scale: 0.94 + appear.value * 0.06 },
      { translateY: (1 - appear.value) * 12 },
    ],
  }));

  useEffect(() => {
    // Wait for the session-ready signal instead of a fixed artificial delay.
    if (isLoading) return;
    let isActive = true;
    let floorTimer: ReturnType<typeof setTimeout> | undefined;

    const decide = (hasCompleted: boolean) => {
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
    };

    // Small floor keeps the entrance animation from being cut short. It is
    // skipped entirely under reduce-motion. Navigation waits for BOTH the
    // onboarding check to resolve AND the floor to elapse, so the splash
    // never flashes the wrong screen.
    const floorMs = reduceMotion ? 0 : 240;
    const onboardingCheck = hasCompletedOnboarding();

    if (floorMs === 0) {
      onboardingCheck
        .then(decide)
        .catch(() => {
          // Onboarding state could not be read; fall back to the first-run
          // path so a rejected check never leaves the user stuck on the splash.
          if (isActive) decide(false);
        });
    } else {
      const floor = new Promise<void>((resolve) => {
        floorTimer = setTimeout(resolve, floorMs);
      });
      Promise.all([onboardingCheck, floor])
        .then(([hasCompleted]) => decide(hasCompleted))
        .catch(() => {
          if (isActive) decide(false);
        });
    }

    return () => {
      isActive = false;
      if (floorTimer !== undefined) clearTimeout(floorTimer);
    };
  }, [isLoading, reduceMotion, router, session]);

  return (
    <ThemedBackground>
      <SafeAreaView style={styles.container}>
        {/* Background Spotlight Beams */}
        <View style={styles.beamContainer}>
          <View style={[styles.leftBeam, { width: beamWidth, height: beamHeight }]} />
          <View style={[styles.rightBeam, { width: beamWidth, height: beamHeight }]} />
        </View>

        <StadiumFloodlights />

        {/* Main Content */}
        <View style={styles.content}>
          <Animated.View style={[styles.glassCard, cardStyle]}>
            {/* Brand Logo */}
            <BrandLogo size={160 * scale} marginBottom={16 * scale} caption="Nepal Sport League" />
            <Text
              style={[styles.tagline, { fontSize: 14 * scale }]}
              accessibilityRole="text"
              accessibilityLabel={tx('Find a team, Find a match.', 'टिम खोज्नुहोस्, म्याच खोज्नुहोस्.')}
            >
              {tx('Find a team, Find a match.', 'टिम खोज्नुहोस्, म्याच खोज्नुहोस्.')}
            </Text>
          </Animated.View>

          {/* Honest loading cue while auth settles */}
          <View
            style={styles.loadingRow}
            accessibilityRole="progressbar"
            accessibilityLabel={tx('Loading', 'लोड हुँदैछ')}
          >
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={styles.loadingLabel}>{tx('Loading', 'लोड हुँदैछ')}</Text>
          </View>
        </View>

        {/* Ground Field Lines */}
        <View style={[styles.fieldContainer, { height: fieldHeight }]}>
          <View style={styles.centerLine} />
          <View style={[styles.centerCircle, { width: centerCircleWidth, height: fieldHeight, borderRadius: centerCircleWidth / 2 }]} />
        </View>
      </SafeAreaView>
    </ThemedBackground>
  );
}
