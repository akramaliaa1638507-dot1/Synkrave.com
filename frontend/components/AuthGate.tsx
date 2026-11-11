import React from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useSession } from '@/lib/session';
import { AuthScreen } from './AuthScreen';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { state } = useSession();

  if (state.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#00ffff" />
      </View>
    );
  }

  if (state.status !== 'signedIn' || state.user === null) {
    return <AuthScreen />;
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0a0e17' }
});
