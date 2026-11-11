import React, { Suspense, ComponentType } from 'react';
import { View, StyleSheet, ActivityIndicator, StyleProp, ViewStyle } from 'react-native';
import { colors } from '@/theme/colors';
import { ErrorBoundary } from './ErrorBoundary';

interface LazyBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  boundaryName?: string;
}

/**
 * Wraps dynamic or code-split components in React.Suspense and an ErrorBoundary.
 * Ensures fast initial bundle load times and prevents chunk-load failures from crashing the app.
 */
export function LazyBoundary({
  children,
  fallback,
  style,
  boundaryName = 'LazyComponent',
}: LazyBoundaryProps) {
  const defaultFallback = (
    <View style={[styles.fallbackContainer, style]}>
      <ActivityIndicator size="small" color={colors.accent} />
    </View>
  );

  return (
    <ErrorBoundary name={boundaryName} fallback={defaultFallback}>
      <Suspense fallback={fallback ?? defaultFallback}>
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}

/**
 * Helper to dynamically create a lazy-loaded component with LazyBoundary.
 *
 * Use this to wrap any screen or heavy component that should be code-split to
 * reduce the initial JS bundle size. Example:
 *
 * ```ts
 * const HeavyChart = withLazy(() => import('@/components/HeavyChart'));
 * ```
 *
 * The component is loaded on first render and cached afterward. Errors during
 * loading are caught by the inner ErrorBoundary and reported to Sentry.
 */
export function withLazy<P extends object>(
  importer: () => Promise<{ default: ComponentType<P> }>,
  customFallback?: React.ReactNode,
  componentName?: string,
): React.FC<P> {
  const LazyComponent = React.lazy(importer);

  return function WithLazyComponent(props: P) {
    return (
      <LazyBoundary fallback={customFallback} boundaryName={componentName}>
        <LazyComponent {...props} />
      </LazyBoundary>
    );
  };
}

const styles = StyleSheet.create({
  fallbackContainer: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
