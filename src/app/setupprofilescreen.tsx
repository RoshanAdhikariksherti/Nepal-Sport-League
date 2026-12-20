import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Screen } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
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
  const tc = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = StyleSheet.create({
    wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
    ring: {
      width: 64,
      height: 64,
      borderRadius: 32,
      borderWidth: 2,
      borderColor: tc.border,
      backgroundColor: tc.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontSize: 18, fontWeight: '800', color: tc.text, textAlign: 'center' },
    sub: { fontSize: 13, color: tc.textSecondary, textAlign: 'center', maxWidth: 320, lineHeight: 19 },
  });

  const navigation = useAppNavigation();

  useEffect(() => {
    let active = true;
    const routeAppropriately = async () => {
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
      } catch {
        if (active) navigation.navigate('EditUserProfile');
      }
    };

    void routeAppropriately();
    return () => {
      active = false;
    };
  }, [navigation]);

  return (
    <Screen scroll={false}>
      <View style={styles.wrap}>
        <View style={styles.ring}>
          <Ionicons name="person-add-outline" size={28} color={tc.primary} />
        </View>
        <Text style={styles.title}>{tx('Setting up your profile…', 'तपाईंको प्रोफाइल सेट गर्दै…')}</Text>
        <Text style={styles.sub}>{tx('Getting your player profile ready. This only takes a moment.', 'खेलाडी प्रोफाइल तयार गर्दै। यसमा थोरै समय लाग्छ।')}</Text>
      </View>
    </Screen>
  );
}
