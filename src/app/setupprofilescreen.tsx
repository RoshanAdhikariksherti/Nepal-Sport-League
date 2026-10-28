import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { ProfileSkeleton } from '@/components/shimmer';
import { ThemedBackground } from '@/components/ui';

export default function SetupProfileScreen() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/edituserprofilescreen');
  }, [router]);

  return (
    <ThemedBackground style={{ justifyContent: 'center', alignItems: 'center' }}>
      <ProfileSkeleton />
    </ThemedBackground>
  );
}
