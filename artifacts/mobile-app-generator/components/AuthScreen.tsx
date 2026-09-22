import React, { useState } from 'react';
import { View, TextInput, Button, StyleSheet, Text } from 'react-native';
import { useSession } from '../lib/session';

export function AuthScreen() {
  const { login, register } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

  const handleSubmit = async () => {
    try {
      if (isRegistering) {
        await register({ email, password });
      } else {
        await login({ email, password });
      }
    } catch (err) {
      console.error('Authentication error:', err);
    }
  };

  return (
    <View style={styles.container}>
      <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" />
      <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />
      <Button title={isRegistering ? "Sign Up" : "Sign In"} onPress={handleSubmit} />
      <Text style={styles.toggle} onPress={() => setIsRegistering(!isRegistering)}>
        {isRegistering ? "Already have an account? Sign In" : "Don't have an account? Sign Up"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#0a0e17' },
  input: { backgroundColor: '#1a1f2c', color: '#fff', padding: 15, marginBottom: 15, borderRadius: 8 },
  toggle: { color: '#00ffff', textAlign: 'center', marginTop: 15 }
});
