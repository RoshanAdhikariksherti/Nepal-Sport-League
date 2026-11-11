import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';

import { colors } from '@/theme/colors';
import { reportError } from '@/lib/reporting';

type Props = React.PropsWithChildren<{
  name?: string;
  onError?: (e: Error) => void;
  fallback?: React.ReactNode;
}>;

type State = {
  failed: boolean;
  error: Error | null;
  showDetails: boolean;
};

/**
 * Catches render errors so one bad screen or widget never crashes the app.
 * Automatically reports errors to the reporting service and provides a friendly recovery button.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { failed: false, error: null, showDetails: false };

  static getDerivedStateFromError(error: Error): State {
    return { failed: true, error, showDetails: false };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    try {
      this.props.onError?.(error);
      reportError(error, {
        tags: {
          boundary: this.props.name ?? 'ErrorBoundary',
          componentStack: errorInfo.componentStack?.slice(0, 500) ?? '',
        },
      });
    } catch {
      /* Reporting must never throw */
    }
  }

  private handleReset = () => {
    this.setState({ failed: false, error: null, showDetails: false });
  };

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.subtitle}>
            An unexpected error occurred in this section. Your data is safe.
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={this.handleReset}
            style={styles.retryButton}
          >
            <Text style={styles.retryButtonText}>Try again</Text>
          </Pressable>

          {__DEV__ && this.state.error && (
            <View style={styles.devContainer}>
              <Pressable
                onPress={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                style={styles.toggleDev}
              >
                <Text style={styles.toggleDevText}>
                  {this.state.showDetails ? 'Hide Error Details' : 'Show Error Details (Dev Only)'}
                </Text>
              </Pressable>
              {this.state.showDetails && (
                <ScrollView style={styles.devScroll}>
                  <Text style={styles.devErrorName}>{this.state.error.name}: {this.state.error.message}</Text>
                  <Text style={styles.devStackTrace}>{this.state.error.stack}</Text>
                </ScrollView>
              )}
            </View>
          )}
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: {
    color: colors.mapInk,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    color: colors.mapSurface,
    textAlign: 'center',
    marginBottom: 20,
    fontSize: 14,
    lineHeight: 20,
  },
  retryButton: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 28,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryButtonText: {
    color: colors.backgroundDeep,
    fontWeight: '600',
    fontSize: 15,
  },
  devContainer: {
    marginTop: 20,
    width: '100%',
  },
  toggleDev: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  toggleDevText: {
    color: colors.accent,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  devScroll: {
    maxHeight: 180,
    backgroundColor: colors.black,
    padding: 10,
    borderRadius: 8,
    marginTop: 8,
  },
  devErrorName: {
    color: '#ff6b6b',
    fontSize: 12,
    fontWeight: 'bold',
  },
  devStackTrace: {
    color: '#aaa',
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 4,
  },
});
