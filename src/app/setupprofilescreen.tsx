import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Screen, ScreenHeader } from '@/components/ui';
import { useTheme } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { triggerWelcomeEmail } from '@/lib/edge-dispatch';

/**
 * Routing screen: decides whether to open the player-profile create flow
 * (new user with no sports yet) or the existing profile, and fires the
 * welcome email for first-time players. No form lives here by design — it is
 * a fast redirect shown with a polished loading state.
 */
export default function SetupProfileScreen() {
  const { colors, spacing, radii, fontSize } = useTheme();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(() => StyleSheet.create({
    wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
    ring: {
      width: 64,
      height: 64,
      borderRadius: radii.pill,
      borderWidth: 2,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontSize: fontSize.h3, fontWeight: '800', color: colors.text, textAlign: 'center' },
    sub: { fontSize: fontSize.note, color: colors.textSecondary, textAlign: 'center', maxWidth: 320, lineHeight: 19 },
  }), [colors, spacing, radii, fontSize]);

  const navigation = useAppNavigation();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const routeAppropriately = async () => {
      setSubmitting(true);
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) {
          if (active) navigation.navigate('EditUserProfile');
          return;
        }
        const { data: sports } = await supabase
          .from('player_sports')
          .select('sport_id')
          .eq('user_id', auth.user.id)
          .limit(1);

        if (!active) return;
        if (!sports || sports.length === 0) {
          void triggerWelcomeEmail();
        }
        if (sports && sports.length > 0) {
          navigation.navigate('PlayerProfile');
        } else {
          navigation.navigate('PlayerProfile', { mode: 'create' });
        }
      } catch (error) {
        console.error('[setupprofile] routing check failed, falling back to profile editor', error);
        if (active) navigation.navigate('EditUserProfile');
      } finally {
        setSubmitting(false);
      }
    };

    void routeAppropriately();
    return () => {
      active = false;
    };
  }, [navigation]);

  return (
    <Screen scroll={false} header={<ScreenHeader title={tx('Set up profile', 'प्रोफाइल सेट गर्नुहोस्')} back />}>
      <View
        style={styles.wrap}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={tx('Setting up your profile', 'तपाईंको प्रोफाइल सेट गर्दै')}
        accessibilityLiveRegion="polite"
      >
        <View style={styles.ring} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {submitting ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="person-add-outline" size={28} color={colors.primary} />
          )}
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {tx('Setting up your profile…', 'तपाईंको प्रोफाइल सेट गर्दै…')}
        </Text>
        <Text style={styles.sub}>
          {tx('Getting your player profile ready. This only takes a moment.', 'खेलाडी प्रोफाइल तयार गर्दै। यसमा थोरै समय लाग्छ।')}
        </Text>
      </View>
    </Screen>
  );
}
