import { useEffect, useState, type PropsWithChildren, useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Network from 'expo-network';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { usePathname } from 'expo-router';

type ConnectionState = Awaited<ReturnType<typeof Network.getNetworkStateAsync>> | null;

// Screens that must work even when offline (auth callbacks, password reset)
const BYPASS_OFFLINE_PATHS = [
  '/auth/callback',
  '/setnewpasswordscreen',
  '/auth/reset-password',
];

function isOfflinePath(pathname: string | null) {
  if (!pathname) return false;
  return BYPASS_OFFLINE_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

function isOffline(state: ConnectionState) {
  // Only treat as offline if network explicitly reports disconnected
  // Don't block on "isInternetReachable = false" during initial load
  return state?.isConnected === false;
}

export function OfflineGate({ children }: PropsWithChildren) {
  const colors = useThemeColors();
  const pathname = usePathname();
  const styles = useMemo(() => StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: colors.background },
  icon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  message: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 8, maxWidth: 320 },
  button: { minWidth: 150, minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 24, paddingHorizontal: 18, borderRadius: 9, backgroundColor: colors.accent },
  buttonText: { color: colors.background, fontSize: 14, fontWeight: '700' },
}), [colors]);

  const [network, setNetwork] = useState<ConnectionState>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let active = true;
    void Network.getNetworkStateAsync().then((state) => {
      if (active) setNetwork(state);
    }).catch(() => {
      // Keep the app visible when the operating system cannot report status.
    });
    const subscription = Network.addNetworkStateListener((state) => setNetwork(state));
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const retry = async () => {
    setChecking(true);
    try {
      setNetwork(await Network.getNetworkStateAsync());
    } catch {
      // The next network event will update this gate if connectivity returns.
    } finally {
      setChecking(false);
    }
  };

  // Always allow auth callback screens through regardless of network state
  if (isOfflinePath(pathname)) return children;
  
  // Don't show offline gate while still checking network state initially
  if (network === null) return children;
  
  // Show offline gate only when truly offline
  if (isOffline(network)) {
    return (
      <View style={styles.container}>
        <View style={styles.icon}>
          <Ionicons name="cloud-offline-outline" size={34} color={colors.warning} />
        </View>
        <Text style={styles.title}>You&apos;re offline</Text>
        <Text style={styles.message}>Some features may not work without internet connection.</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={() => void retry()} disabled={checking}>
          {checking ? <ActivityIndicator color={colors.background} /> : <Text style={styles.buttonText}>Retry</Text>}
        </TouchableOpacity>
      </View>
    );
  }

  return children;
}
