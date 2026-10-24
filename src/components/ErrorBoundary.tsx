import React from 'react';
import { View, Text, Pressable } from 'react-native';

import { colors } from '@/theme/tokens';

type State = { failed: boolean };
/** Catches render errors so one bad screen never takes the whole app down. Never shows stack traces. */
export class ErrorBoundary extends React.Component<React.PropsWithChildren<{ onError?: (e: Error) => void }>, State> {
  state: State = { failed: false };
  static getDerivedStateFromError(): State { return { failed: true }; }
  componentDidCatch(error: Error) { try { this.props.onError?.(error); } catch { /* reporting must never throw */ } }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: colors.black, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: colors.mapInk, fontSize: 22, fontWeight: '700', marginBottom: 8 }}>Something went wrong</Text>
        <Text style={{ color: colors.mapSurface, textAlign: 'center', marginBottom: 20 }}>Your data is safe. Please try again.</Text>
        <Pressable accessibilityRole="button" onPress={() => this.setState({ failed: false })}
          style={{ backgroundColor: colors.accentSoft, paddingHorizontal: 24, height: 48, borderRadius: 12, justifyContent: 'center' }}>
          <Text style={{ color: colors.backgroundDeep, fontWeight: '600' }}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}
