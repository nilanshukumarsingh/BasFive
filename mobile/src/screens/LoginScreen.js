import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api';

export default function LoginScreen({ onLoggedIn, onBack }) {
  const [email, setEmail] = useState('customer@basfive.app');
  const [password, setPassword] = useState('demo1234');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const signIn = async (loginEmail, loginPassword) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/api/auth/login', {
        email: loginEmail,
        password: loginPassword,
      });
      await AsyncStorage.setItem('basfive_access_token', data.accessToken);
      await AsyncStorage.setItem('basfive_refresh_token', data.refreshToken);
      await AsyncStorage.setItem('basfive_user', JSON.stringify(data.user));
      onLoggedIn(data.user);
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Cannot connect to BasFive API. Start docker compose first.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {onBack ? (
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
      ) : null}
      <View style={styles.card}>
        <Image
          source={require('../../assets/icon.png')}
          style={styles.logoImage}
          resizeMode="cover"
        />
        <Text style={styles.title}>BasFive</Text>
        <Text style={styles.subtitle}>
          Skip the fake &ldquo;Bas 5 minute aur&rdquo; wait. Join live queues from anywhere.
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Text style={styles.label}>Email</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@example.com"
          placeholderTextColor="#64748b"
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••••"
          placeholderTextColor="#64748b"
        />

        <TouchableOpacity
          style={[styles.btn, styles.primaryBtn]}
          disabled={loading}
          onPress={() => signIn(email, password)}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>Sign In</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btn, styles.demoBtn]}
          disabled={loading}
          onPress={() => signIn('customer@basfive.app', 'demo1234')}
        >
          <Text style={styles.demoBtnText}>Demo Customer Login</Text>
        </TouchableOpacity>

        <Text style={styles.hint}>Demo: customer@basfive.app / demo1234</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0c0d10',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#14161b',
    borderColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
  },
  logoImage: {
    width: 60,
    height: 60,
    borderRadius: 16,
    marginBottom: 14,
  },
  title: { color: '#f8fafc', fontSize: 26, fontWeight: '800' },
  subtitle: { color: '#94a3b8', fontSize: 14, marginTop: 4, marginBottom: 20 },
  label: { color: '#cbd5e1', fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    backgroundColor: '#0f172a',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 10,
    color: '#f8fafc',
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    marginBottom: 14,
  },
  btn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtn: { backgroundColor: '#f2652b' },
  demoBtn: {
    backgroundColor: '#1c1f27',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    marginTop: 10,
  },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  demoBtnText: { color: '#e2e8f0', fontSize: 14, fontWeight: '600' },
  error: {
    backgroundColor: 'rgba(239,68,68,0.16)',
    color: '#fca5a5',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
    fontSize: 13,
  },
  hint: { color: '#64748b', fontSize: 12, textAlign: 'center', marginTop: 12 },
  backBtn: { position: 'absolute', top: 26, left: 22, paddingVertical: 6, paddingHorizontal: 4 },
  backText: { color: '#9ca3af', fontSize: 14, fontWeight: '600' },
});
