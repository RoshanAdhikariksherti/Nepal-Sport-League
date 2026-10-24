import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useThemeColors } from '@/theme/theme-context';

const LIGHTS = [
  { x: '13%', y: '15%', width: 330, height: 390, delay: 0 },
  { x: '87%', y: '15%', width: 330, height: 390, delay: 700 },
  { x: '50%', y: '5%', width: 220, height: 300, delay: 1300 },
] as const;

const SKY_SPARKS = [
  { left: '24%', top: '13%', size: 2 }, { left: '37%', top: '9%', size: 2 },
  { left: '69%', top: '12%', size: 3 }, { left: '78%', top: '28%', size: 2 },
  { left: '29%', top: '32%', size: 2 }, { left: '60%', top: '24%', size: 2 },
  { left: '46%', top: '37%', size: 2 }, { left: '85%', top: '40%', size: 2 },
] as const;

function useFloodlightStyles() {
  const colors = useThemeColors();
  return useMemo(() => StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, overflow: 'hidden', zIndex: 0 },
  nightGlow: {
    position: 'absolute',
    top: -90,
    left: '15%',
    width: '70%',
    height: 280,
    borderRadius: 180,
    backgroundColor: 'rgba(20, 85, 150, 0.12)',
  },
  beam: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: 'rgba(120, 195, 255, 0.10)',
  },
  lightAura: {
    position: 'absolute',
    width: 54,
    height: 34,
    marginLeft: -27,
    marginTop: -11,
    borderRadius: 20,
    backgroundColor: 'rgba(185, 225, 255, 0.36)',
  },
  brightAura: { backgroundColor: 'rgba(185, 225, 255, 0.58)' },
  fixture: {
    position: 'absolute',
    width: 56,
    height: 13,
    marginLeft: -28,
    marginTop: -5,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 4,
    backgroundColor: colors.stadiumSky,
    borderWidth: 1,
    borderColor: colors.text,
    shadowColor: colors.stadiumGlow,
    shadowOpacity: 0.8,
    shadowRadius: 12,
    elevation: 6,
  },
  brightFixture: { shadowOpacity: 1, shadowRadius: 19, elevation: 10 },
  bulb: { width: 4, height: 5, borderRadius: 2, backgroundColor: colors.text },
  spark: { position: 'absolute', borderRadius: 3, backgroundColor: 'rgba(190, 225, 255, 0.6)' },
  }), [colors]);
}

function Floodlight({ light, prominent }: { light: (typeof LIGHTS)[number]; prominent: boolean }) {
  const styles = useFloodlightStyles();
  const glow = useSharedValue(0);

  useEffect(() => {
    glow.value = withDelay(
      light.delay,
      withRepeat(withTiming(1, { duration: 2800, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
  }, [glow, light.delay]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(glow.value, [0, 1], prominent ? [0.58, 0.96] : [0.42, 0.78]),
    transform: [{ scale: interpolate(glow.value, [0, 1], [0.96, 1.04]) }],
  }));

  return (
    <>
      <Animated.View
        style={[
          styles.beam,
          {
            left: light.x,
            top: light.y,
            borderLeftWidth: light.width / 2,
            borderRightWidth: light.width / 2,
            borderBottomWidth: light.height,
            borderBottomColor: prominent ? 'rgba(120, 195, 255, 0.18)' : 'rgba(120, 195, 255, 0.10)',
          },
          glowStyle,
        ]}
      />
      <Animated.View style={[styles.lightAura, prominent && styles.brightAura, { left: light.x, top: light.y }, glowStyle]} />
      <View style={[styles.fixture, prominent && styles.brightFixture, { left: light.x, top: light.y }]}>
        {Array.from({ length: 7 }, (_, index) => <View key={index} style={styles.bulb} />)}
      </View>
    </>
  );
}

export default function StadiumFloodlights({ prominent = false }: { prominent?: boolean }) {
  const styles = useFloodlightStyles();

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.layer}>
      <View style={styles.nightGlow} />
      {LIGHTS.map((light, index) => <Floodlight key={index} light={light} prominent={prominent} />)}
      {SKY_SPARKS.map((spark, index) => (
        <View key={index} style={[styles.spark, { left: spark.left, top: spark.top, width: spark.size, height: spark.size }]} />
      ))}
    </View>
  );
}

