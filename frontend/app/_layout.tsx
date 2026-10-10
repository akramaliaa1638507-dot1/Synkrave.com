import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthGate } from '@/components/AuthGate';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ToastProvider } from '@/components/ui/Toast';
import { useColors } from '@/hooks/useColors';
import { AuthProvider } from '@/lib/session';
import { redirectToCanonicalOrigin } from '@/lib/webOrigin';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

// Web only: a build opened on its own vercel.app address is sent to https://www.synkrave.com before
// anything renders, so sign-in and the API always run from the one registered origin.
const redirectingToCanonicalOrigin = redirectToCanonicalOrigin();

const queryClient = new QueryClient();

function RootLayoutNav() {
  const colors = useColors();
  // contentStyle paints the container behind every screen in the stack, so the gap during a
  // route change (and any screen that doesn't set its own background) is dark, not white.
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        headerBackTitle: 'Back',
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="admin" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (redirectingToCanonicalOrigin || (!fontsLoaded && !fontError)) return null;

  // Order matters:
  // - SafeAreaProvider is outermost because toasts position themselves below the status bar.
  // - ToastProvider sits above AuthProvider because sign-in and sign-out show toasts.
  // - AuthGate decides whether the app or the sign-in screen is drawn. Nothing inside it
  //   (including every route) renders until the server has confirmed a valid session.
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <ToastProvider>
                <AuthProvider>
                  <AuthGate>
                    <RootLayoutNav />
                  </AuthGate>
                </AuthProvider>
              </ToastProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
