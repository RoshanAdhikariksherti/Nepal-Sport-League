import React, { useEffect } from 'react';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { ProfileSkeleton } from '@/components/shimmer';
import { ThemedBackground } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { triggerWelcomeEmail } from '@/lib/edge-dispatch';

export default function SetupProfileScreen() {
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
    <ThemedBackground style={{ justifyContent: 'center', alignItems: 'center' }}>
      <ProfileSkeleton />
    </ThemedBackground>
  );
}
