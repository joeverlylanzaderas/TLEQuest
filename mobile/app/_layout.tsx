// mobile/app/_layout.tsx
import React, { useEffect } from 'react';
import { Slot, useRouter, useSegments } from 'expo-router';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { View, Alert } from 'react-native';
import OfflineBanner from '../src/components/OfflineBanner';
import AnimatedSplash from '../src/components/AnimatedSplash';
import AlertHost from '../src/components/AlertHost';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';

// keep the (plain cream) native splash up until our animated one is on screen
SplashScreen.preventAutoHideAsync().catch(() => {});

function RootLayoutNav() {
  const { user, isLoading, signOut } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  // Fonts of the default theme (see FONT in src/theme/theme.ts). The files live in assets/fonts (open-source Google Fonts). If they fail to load the app still opens with the system font.
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_600SemiBold: require('../assets/fonts/Fraunces_600SemiBold.ttf'),
    Fraunces_800ExtraBold: require('../assets/fonts/Fraunces_800ExtraBold.ttf'),
    Nunito_600SemiBold: require('../assets/fonts/Nunito_600SemiBold.ttf'),
    Nunito_700Bold: require('../assets/fonts/Nunito_700Bold.ttf'),
    Nunito_800ExtraBold: require('../assets/fonts/Nunito_800ExtraBold.ttf'),
    CaveatBrush_400Regular: require('../assets/fonts/CaveatBrush_400Regular.ttf'),
  });
  const ready = !isLoading && (fontsLoaded || !!fontError);

  useEffect(() => {
    if (isLoading) return; // wait until we know if a session exists

    const inAuthGroup = segments[0] === '(auth)';

    if (!user && !inAuthGroup) {
      // Not logged in, trying to access a protected screen -> kick to login
      router.replace('/(auth)/login');
    } else if (user && inAuthGroup) {
      // Logged in but sitting on the login screen -> send to the right dashboard
      if (user.role === 'admin') {
        // Admins aren't meant to use the mobile app — block cleanly instead
        // of silently landing them on the student dashboard.
        Alert.alert(
          'Admin accounts use the web dashboard',
          'Please log in at the TLEQuest admin portal instead.'
        );
        signOut();
      } else if (user.role === 'teacher') {
        router.replace('/(teacher)/(tabs)/dashboard');
      } else {
        router.replace('/(student)/(tabs)/home');
      }
    }
  }, [user, isLoading, segments]);

  return (
    <View style={{ flex: 1, backgroundColor: !ready ? '#faf6e8' : undefined }}>
      {ready && (
        <View style={{ flex: 1 }}>
          <Slot />
          <OfflineBanner />
          <AlertHost />
        </View>
      )}
      {/* animated splash, drawn over everything until it has handed over to the login screen */}
      <AnimatedSplash appReady={ready} toLogo={!user} />
    </View>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}