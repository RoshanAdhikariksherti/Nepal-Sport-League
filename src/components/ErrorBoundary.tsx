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
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>Something went wrong</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            An unexpected error occurred in this section. Your data is safe.
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={this.handleReset}
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.retryButtonText, { color: colors.onPrimary }]}>Try again</Text>
          </Pressable>

          {__DEV__ && this.state.error && (
            <View style={styles.devContainer}>
              <Pressable
                onPress={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                style={styles.toggleDev}
              >
                <Text style={[styles.toggleDevText, { color: colors.accent }]}>
                  {this.state.showDetails ? 'Hide Error Details' : 'Show Error Details (Dev Only)'}
                </Text>
              </Pressable>
              {this.state.showDetails && (
                <ScrollView style={[styles.devScroll, { backgroundColor: colors.backgroundDeep }]}>
                  <Text style={[styles.devErrorName, { color: colors.danger }]}>
                    {this.state.error.name}: {this.state.error.message}
                  </Text>
                  <Text style={[styles.devStackTrace, { color: colors.textMuted }]}>
                    {this.state.error.stack}
                  </Text>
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
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    textAlign: 'center',
    marginBottom: 20,
    fontSize: 14,
    lineHeight: 20,
  },
  retryButton: {
    paddingHorizontal: 28,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryButtonText: {
    fontWeight: '700',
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
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  devScroll: {
    maxHeight: 180,
    padding: 10,
    borderRadius: 8,
    marginTop: 8,
  },
  devErrorName: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  devStackTrace: {
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 4,
  },
});
