import { useRouter } from 'expo-router';

/** Central navigation helper for Expo Router — casts strings to any to bypass strict route typing. */
export function useNav() {
  const router = useRouter();
  
  return (screen: string, params?: Record<string, any>) => {
    if (params) {
      router.push({ pathname: screen, params } as any);
    } else {
      router.push(screen as any);
    }
  };
}
