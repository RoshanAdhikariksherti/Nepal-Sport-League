import { useRouter } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { hasCompletedOnboarding, markOnboardingComplete } from '@/hooks/onboarding-state';
import { useAuthSession } from '@/lib/auth-session';
import { useLanguage } from '@/lib/i18n';
import React, { useEffect, useMemo, useState } from 'react';

import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions,
  Pressable,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Screen } from '@/components/ui';
import { BrandLogo } from '@/components/brand-logo';

const SLIDES = [
  {
    id: '1',
    title: 'Build your own team',
    titleNe: 'आफ्नो टिम बनाउनुहोस्',
    description:
      'Create a team in a minute, invite your friends and play as captain. Anyone can start a team.',
    descriptionNe:
      'एक मिनेटमै टिम बनाउनुहोस्, साथीहरूलाई निमन्त्रणा गर्नुहोस् र कप्तान भएर खेल्नुहोस्। जोसुकैले टिम सुरु गर्न सक्छन्।',
    icon: 'people-outline',
  },
  {
    id: '2',
    title: 'Challenge teams nearby',
    titleNe: 'नजिकैका टिमलाई चुनौती दिनुहोस्',
    description:
      'Post an open challenge, or accept one. Pick a ground close to you and play a real match.',
    descriptionNe:
      'खुला चुनौती पोस्ट गर्नुहोस् वा कुनै चुनौती स्वीकार गर्नुहोस्। आफ्नो नजिकको मैदान रोज्नुहोस् र असली खेल खेल्नुहोस्।',
    icon: 'location-outline',
  },
  {
    id: '3',
    title: 'Rate players and teams',
    titleNe: 'खेलाडी र टिमलाई मूल्याङ्कन गर्नुहोस्',
    description:
      'Give stars after every match. Build your rating and see how your team ranks.',
    descriptionNe:
      'हरेक खेलपछि तारा दिनुहोस्। आफ्नो रेटिङ बनाउनुहोस् र तपाईंको टिम कति स्थानमा छ हेर्नुहोस्।',
    icon: 'star-outline',
  },
] as const;

export default function OnboardingScreen() {
  const tc = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    root: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 44,
    },
    backBtn: {
      width: 44,
      height: 44,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },
    skip: {
      paddingHorizontal: 8,
      paddingVertical: 10,
    },
    skipText: {
      color: tc.mutedText,
      fontSize: 14,
      fontWeight: '600',
    },
    content: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    graphic: {
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 100,
      backgroundColor: tc.surface,
      borderWidth: 1,
      borderColor: tc.border,
      marginBottom: 24,
    },
    ringOuter: {
      position: 'absolute',
      borderRadius: 90,
      borderWidth: 1,
      borderColor: tc.accentEmerald,
      opacity: 0.5,
    },
    ringInner: {
      position: 'absolute',
      borderRadius: 60,
      borderWidth: 1,
      borderColor: tc.accentGreen,
      opacity: 0.6,
    },
    title: {
      fontSize: 22,
      fontWeight: '800',
      color: tc.text,
      textAlign: 'center',
      marginBottom: 10,
      letterSpacing: -0.3,
    },
    description: {
      fontSize: 14,
      color: tc.textSecondary,
      textAlign: 'center',
      paddingHorizontal: 12,
      lineHeight: 21,
      maxWidth: 360,
    },
    footer: {
      gap: 20,
    },
    pagination: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 8,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: tc.trackNeutral,
    },
    activeDot: {
      width: 22,
      backgroundColor: tc.primary,
    },
  }), [tc]);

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
  const isLast = currentIndex === SLIDES.length - 1;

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
    if (!isLast) {
      setCurrentIndex(currentIndex + 1);
    } else {
      void finishOnboarding();
    }
  };

  const slide = SLIDES[currentIndex];

  return (
    <Screen scroll={false}>
      <View style={styles.root}>
        <View style={styles.header}>
          {currentIndex > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tx('Previous slide', 'अघिल्लो स्लाइड')}
              hitSlop={8}
              style={styles.backBtn}
              onPress={() => setCurrentIndex(currentIndex - 1)}
            >
              <Ionicons name="chevron-back" size={26} color={tc.primary} />
            </Pressable>
          ) : (
            <View style={styles.backBtn} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx('Skip onboarding', 'अभिवादन छोल्नुहोस्')}
            style={styles.skip}
            onPress={() => void finishOnboarding()}
          >
            <Text style={styles.skipText}>{tx('Skip', 'छोल्नुहोस्')}</Text>
          </Pressable>
        </View>

        <View style={styles.content}>
          <View
            style={[
              styles.graphic,
              {
                width: 200 * scale,
                height: 200 * scale,
                borderRadius: 100 * scale,
              },
            ]}
          >
            <View
              style={[
                styles.ringOuter,
                { width: 180 * scale, height: 180 * scale, borderRadius: 90 * scale },
              ]}
            />
            <View
              style={[
                styles.ringInner,
                { width: 120 * scale, height: 120 * scale, borderRadius: 60 * scale },
              ]}
            />
            <Ionicons
              name={slide.icon as keyof typeof Ionicons.glyphMap}
              size={84 * scale}
              color={tc.primary}
            />
          </View>

          <BrandLogo size={64 * scale} caption="Nepal Sport League" />

          <Text style={[styles.title, { marginTop: 20 * scale }]}>{tx(slide.title, slide.titleNe)}</Text>
          <Text style={styles.description}>{tx(slide.description, slide.descriptionNe)}</Text>
        </View>

        <View style={styles.footer}>
          <View style={styles.pagination}>
            {SLIDES.map((_, index) => (
              <View
                key={index}
                style={[styles.dot, currentIndex === index && styles.activeDot]}
              />
            ))}
          </View>

          <Button
            label={isLast ? tx('Get started', 'सुरु गर्नुहोस्') : tx('Next', 'अर्को')}
            variant="primary"
            size="lg"
            block
            iconRight={isLast ? 'checkmark' : 'arrow-forward'}
            onPress={handleNext}
            accessibilityLabel={isLast ? tx('Finish onboarding and continue', 'अभिवादन सकेर अगाडि बढ्नुहोस्') : tx('Next slide', 'अर्को स्लाइड')}
          />
        </View>
      </View>
    </Screen>
  );
}
