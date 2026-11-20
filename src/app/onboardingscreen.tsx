import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { hasCompletedOnboarding, markOnboardingComplete } from '@/hooks/onboarding-state';
import { useAuthSession } from '@/lib/auth-session';
import React, { useEffect, useMemo, useState } from 'react';

import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions,
  TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formColumn } from '@/lib/responsive';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

const SLIDES = [
  {
    id: '1',
    title: 'Build your own team',
    description:
      'Create a team in a minute, invite your friends and play as captain. Anyone can start a team.',
    icon: 'people-outline' },
  {
    id: '2',
    title: 'Challenge teams nearby',
    description:
      'Post an open challenge, or accept one. Pick a ground close to you and play a real match.',
    icon: 'location-outline' },
  {
    id: '3',
    title: 'Rate players and teams',
    description:
      'Give stars after every match. Build your rating and see how your team ranks.',
    icon: 'star-outline' },
];

export default function OnboardingScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10 },
  skipText: {
    color: colors.textMuted,
    fontSize: 14 },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16 },
  graphicContainer: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20 },
  circleOuter: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    borderWidth: 1,
    borderColor: colors.accentEmerald },
  circleInner: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 1,
    borderColor: colors.accentGreen },
  logoText: {
    fontSize: 32,
    fontWeight: 'bold',
    color: colors.text },
  subLogoText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
    letterSpacing: 2,
    marginBottom: 4 },
  tagline: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 24 },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
    textAlign: 'center',
    marginBottom: 8 },
  description: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 12 },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 30 },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 20 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.trackNeutral,
    marginHorizontal: 4 },
  activeDot: {
    width: 20,
    backgroundColor: colors.accent },
  button: {
    backgroundColor: colors.accent,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center' },
  buttonText: {
    color: colors.background,
    fontSize: 16,
    fontWeight: 'bold' } }), [colors]);

  const navigation = useAppNavigation();
  const router = useRouter();
  const { session, isLoading } = useAuthSession();
  const [currentIndex, setCurrentIndex] = useState(0);
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    let active = true;
    if (isLoading) return () => { active = false; };
    void hasCompletedOnboarding().then((completed) => {
      if (!active || !completed) return;
      router.replace(session ? '/(tabs)/home' : '/auth/login');
    });
    return () => { active = false; };
  }, [isLoading, router, session]);
  const scale = Math.max(0.6, Math.min(1, width / 380, height / 700));

  const finishOnboarding = async () => {
    await markOnboardingComplete();

    // The login screen is not registered while a session exists, so navigating
    // to it would be dropped and leave the user stuck on the onboarding.
    if (!isLoading && session) {
      router.replace('/(tabs)/home');
      return;
    }

    navigation.navigate('Login');
  };

  const handleNext = () => {
    if (currentIndex < SLIDES.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      void finishOnboarding();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        {currentIndex > 0 ? (
          <TouchableOpacity onPress={() => setCurrentIndex(currentIndex - 1)}>
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 24 }} />
        )}
        <TouchableOpacity onPress={() => void finishOnboarding()}>
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.content, formColumn]}>
        <View style={[styles.graphicContainer, { width: 200 * scale, height: 200 * scale, borderRadius: 100 * scale, marginBottom: 20 * scale }]}>
          <View style={[styles.circleOuter, { width: 180 * scale, height: 180 * scale, borderRadius: 90 * scale }]} />
          <View style={[styles.circleInner, { width: 120 * scale, height: 120 * scale, borderRadius: 60 * scale }]} />
          <Ionicons
            name={SLIDES[currentIndex].icon as any}
            size={80 * scale}
            color={colors.accent}
          />
        </View>

        <Text style={[styles.logoText, { fontSize: 32 * scale, lineHeight: 38 * scale }]}>NSL</Text>
        <Text style={[styles.subLogoText, { fontSize: 12 * scale, letterSpacing: 2 * scale, marginBottom: 4 * scale }]}>NEPAL SPORT LEAGUE</Text>
        <Text style={[styles.tagline, { fontSize: 12 * scale, marginBottom: 24 * scale }]}>Find a team, Find a match.</Text>

        <Text style={[styles.title, { fontSize: 20 * scale, marginBottom: 8 * scale }]}>{SLIDES[currentIndex].title}</Text>
        <Text style={[styles.description, { fontSize: 14 * scale }]}>
          {SLIDES[currentIndex].description}
        </Text>
      </View>

      <View style={[styles.footer, formColumn]}>
        <View style={styles.pagination}>
          {SLIDES.map((_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                currentIndex === index && styles.activeDot,
              ]}
            />
          ))}
        </View>

        <TouchableOpacity style={styles.button} onPress={handleNext}>
          <Text style={styles.buttonText}>
            {currentIndex === SLIDES.length - 1 ? 'Get started' : 'Next'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}


