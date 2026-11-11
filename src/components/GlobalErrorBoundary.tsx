import React from 'react';
import { View, Text, Pressable, StyleSheet, SafeAreaView, Platform } from 'react-native';

import { colors } from '@/theme/colors';
import { reportError } from '@/lib/reporting';

type Props = React.PropsWithChildren<{
  onReset?: () => void;
}>;

type State = {
  hasError: boolean;
  error: Error | null;
};

/**
 * Top-level application error boundary that wraps the entire component tree.
 * Prevents white-screen or black-screen of death, logs crashes to Sentry/reporting service,
 * and allows users to restart or reload the app safely.
 */
export class GlobalErrorBoundary extends React.Component<Props, State> {
  state: State = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    reportError(error, {
      level: 'fatal',
      tags: {
        boundary: 'GlobalErrorBoundary',
        componentStack: errorInfo.componentStack?.slice(0, 1000) ?? '',
      },
    });
  }

  private handleReload = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Nepal Sports League</Text>
          </View>
          <Text style={styles.headline}>App encountered an issue</Text>
          <Text style={styles.subtext}>
            We have logged this issue automatically and our team is looking into it. Please restart or reload the app to resume.
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reload application"
            onPress={this.handleReload}
            style={styles.actionBtn}
          >
            <Text style={styles.actionBtnText}>Reload App</Text>
          </Pressable>

          {__DEV__ && this.state.error && (
            <View style={styles.devCard}>
              <Text style={styles.devLabel}>Developer Trace:</Text>
              <Text style={styles.devMsg}>{this.state.error.message}</Text>
            </View>
          )}
        </View>
      </SafeAreaView>
    );
  }
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0a0d14',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    maxWidth: 480,
    alignSelf: 'center',
    width: '100%',
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#162235',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#243b5e',
  },
  badgeText: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  headline: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 12,
    textAlign: 'center',
  },
  subtext: {
    color: '#94a3b8',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 28,
  },
  actionBtn: {
    backgroundColor: '#38bdf8',
    paddingHorizontal: 32,
    height: 48,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 4,
  },
  actionBtnText: {
    color: '#0f172a',
    fontSize: 16,
    fontWeight: '700',
  },
  devCard: {
    marginTop: 32,
    padding: 12,
    backgroundColor: '#1e293b',
    borderRadius: 8,
    width: '100%',
  },
  devLabel: {
    color: '#f87171',
    fontWeight: 'bold',
    fontSize: 12,
    marginBottom: 4,
  },
  devMsg: {
    color: '#e2e8f0',
    fontSize: 11,
    fontFamily: 'monospace',
  },
});
