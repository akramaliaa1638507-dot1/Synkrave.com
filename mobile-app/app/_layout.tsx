import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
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
import { installCrashReporting, reportCrash } from '@/lib/crashReport';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

installCrashReporting();

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

// Web only: a build opened on its own vercel.app address is sent to https://www.synkrave.com before
// anything renders, so sign-in and the API always run from the one registered origin.
const redirectingToCanonicalOrigin = redirectToCanonicalOrigin();

const queryClient = new QueryClient();

// Web only: Google sign-in opens a small window (a new tab on phones) that lands back on this app
// with the result in the address (#id_token=...). That window used to boot the whole app, so the
// person saw the login page flash by before the window closed and the real tab moved on to the
// dashboard. When this load is that landing, draw a plain "signing you in" screen instead. The
// hand-off itself (WebBrowser.maybeCompleteAuthSession in components/AuthScreen.tsx) runs when
// that module loads, so the window still closes by itself.
function isGoogleReturnWindow(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return /[#&?]id_token=/.test(window.location.hash + window.location.search);
}

const googleReturnWindow = isGoogleReturnWindow();

function GoogleReturnScreen() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0a0e17', gap: 16, padding: 24 }}>
      <ActivityIndicator size="large" color="#6ce6f7" />
      <Text style={{ color: '#94a3b8', fontSize: 15, textAlign: 'center' }}>
        Signing you in. This window will close by itself.
      </Text>
    </View>
  );
}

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

  if (redirectingToCanonicalOrigin) return null;
  if (googleReturnWindow) return <GoogleReturnScreen />;
  if (!fontsLoaded && !fontError) return null;

  // Order matters:
  // - SafeAreaProvider is outermost because toasts position themselves below the status bar.
  // - ToastProvider sits above AuthProvider because sign-in and sign-out show toasts.
  // - AuthGate decides whether the app or the sign-in screen is drawn. Nothing inside it
  //   (including every route) renders until the server has confirmed a valid session.
  return (
    <SafeAreaProvider>
      <ErrorBoundary onError={(error) => reportCrash(error, 'render')}>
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
