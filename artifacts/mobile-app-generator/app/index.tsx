import React, { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Button } from 'react-native';

export default function AppIndex() {
  const [isReady, setIsReady] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    async function initializeApp() {
      try {
        const connectionString = process.env.EXPO_PUBLIC_DOMAIN || "";
        
        if (connectionString) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
        
        setIsReady(true);
      } catch (error) {
        console.error("Runtime initialization failed:", error);
        setHasError(true);
      }
    }

    initializeApp();
  }, []);

  if (hasError) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>Something went wrong</Text>
        <Text style={styles.subText}>Please reload the app to continue.</Text>
        <Button title="Try Again" onPress={() => setHasError(false)} color="#4cd964" />
      </View>
    );
  }

  if (!isReady) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#00ffff" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.welcomeText}>App initialized successfully!</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0e17',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  errorText: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  subText: {
    color: '#8a99ad',
    fontSize: 16,
    marginBottom: 20,
  },
  welcomeText: {
    color: '#ffffff',
    fontSize: 20,
  },
});
