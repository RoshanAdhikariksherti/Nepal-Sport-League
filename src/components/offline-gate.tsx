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
    root: { flex: 1 },
    offlineBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceAlt,
      borderBottomWidth: 1,
      borderBottomColor: colors.warning,
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 8,
      zIndex: 9999,
    },
    bannerContent: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    bannerText: {
      flex: 1,
      color: colors.text,
      fontSize: 12,
      fontWeight: '600',
    },
    retryBtn: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    retryText: {
      color: colors.background,
      fontSize: 11,
      fontWeight: '700',
    },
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
    const subscription = Network.addNetworkStateListener((state) => {
      if (active) setNetwork(state);
    });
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

  const showBanner = !isOfflinePath(pathname) && network !== null && isOffline(network);

  return (
    <View style={styles.root}>
      {showBanner ? (
        <View style={styles.offlineBanner}>
          <View style={styles.bannerContent}>
            <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
            <Text style={styles.bannerText} numberOfLines={1}>
              Offline mode &bull; Showing cached content
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Retry connection"
            style={styles.retryBtn}
            onPress={() => void retry()}
            disabled={checking}
          >
            {checking ? (
              <ActivityIndicator size="small" color={colors.background} />
            ) : (
              <Text style={styles.retryText}>Retry</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : null}
      {children}
    </View>
  );
}
