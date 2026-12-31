import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, API_BASE } from '../api';
import { useAppTheme } from '../context/ThemeContext';
import { SAFE_TOP } from '../theme';

export default function LoginScreen({ onLoggedIn, onBack }) {
  const { palette } = useAppTheme();
  const colors = palette;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('customer@basfive.app');
  const [password, setPassword] = useState('demo1234');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const switchMode = (next) => {
    setMode(next);
    setError('');
    if (next === 'login') {
      setEmail('customer@basfive.app');
      setPassword('demo1234');
    } else {
      setEmail('');
      setPassword('');
    }
  };

  const persistAndEnter = async (data) => {
    await AsyncStorage.setItem('basfive_access_token', data.accessToken);
    await AsyncStorage.setItem('basfive_refresh_token', data.refreshToken);
    await AsyncStorage.setItem('basfive_user', JSON.stringify(data.user));
    onLoggedIn(data.user);
  };

  const signIn = async (loginEmail, loginPassword) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/api/auth/login', {
        email: loginEmail.trim(),
        password: loginPassword,
      });
      await persistAndEnter(data);
    } catch (err) {
      setError(
        err.response?.data?.error ||
          `Cannot reach API at ${API_BASE}. Check Docker & Wi-Fi firewall (port 5000).`
      );
    } finally {
      setLoading(false);
    }
  };

  const signUp = async () => {
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/api/auth/register', {
        name: name.trim(),
        email: email.trim(),
        password,
        role: 'CUSTOMER',
      });
      await persistAndEnter(data);
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Could not create account. Check that the API is running.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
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

        {/* Segmented Tabs */}
        <View style={styles.tabs}>
          <TouchableOpacity
            style={[styles.tab, mode === 'login' && styles.tabActive]}
            onPress={() => switchMode('login')}
          >
            <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>
              Sign In
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, mode === 'signup' && styles.tabActive]}
            onPress={() => switchMode('signup')}
          >
            <Text style={[styles.tabText, mode === 'signup' && styles.tabTextActive]}>
              Create Account
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.title}>
          {mode === 'login' ? 'Welcome back' : 'Join BasFive'}
        </Text>
        <Text style={styles.subtitle}>
          {mode === 'login'
            ? 'Sign in to check live queues and manage your tokens.'
            : 'Create a customer account with a ₹500 demo wallet.'}
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {mode === 'signup' ? (
          <>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="e.g. Nilanshu Singh"
              placeholderTextColor="#64748b"
            />
          </>
        ) : null}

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
        <View style={styles.pwWrap}>
          <TextInput
            style={[styles.input, { paddingRight: 58, marginBottom: 0 }]}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            placeholder={mode === 'signup' ? 'Minimum 6 characters' : '••••••••'}
            placeholderTextColor="#64748b"
          />
          <TouchableOpacity
            style={styles.pwToggle}
            onPress={() => setShowPassword((prev) => !prev)}
          >
            <Text style={styles.pwToggleText}>{showPassword ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.btn, styles.primaryBtn]}
          disabled={loading}
          onPress={() => (mode === 'login' ? signIn(email, password) : signUp())}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>
              {mode === 'login' ? 'Sign In' : 'Create Customer Account'}
            </Text>
          )}
        </TouchableOpacity>

        {mode === 'login' ? (
          <>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity
                style={[styles.btn, styles.demoBtn, { flex: 1, marginTop: 0 }]}
                disabled={loading}
                onPress={() => signIn('customer@basfive.app', 'demo1234')}
              >
                <Text style={styles.demoBtnText}>Demo Customer</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.demoBtn, { flex: 1, marginTop: 0 }]}
                disabled={loading}
                onPress={() => signIn('vendor@basfive.app', 'demo1234')}
              >
                <Text style={styles.demoBtnText}>Demo Vendor</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.hint}>
              customer@basfive.app or vendor@basfive.app · demo1234
            </Text>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const createStyles = (colors) => StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.bg },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    paddingTop: 54,
    paddingBottom: 28,
  },
  backBtn: { position: 'absolute', top: SAFE_TOP, left: 20, paddingVertical: 6, paddingHorizontal: 4, zIndex: 5 },
  backText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 22,
    padding: 22,
  },
  logoImage: {
    width: 52,
    height: 52,
    borderRadius: 14,
    marginBottom: 16,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderRadius: 11,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 18,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: colors.surface2,
  },
  tabText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  tabTextActive: {
    color: colors.text,
  },
  title: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 13.5, marginTop: 4, marginBottom: 18, lineHeight: 19 },
  label: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    backgroundColor: colors.bg,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 11,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
    marginBottom: 14,
  },
  pwWrap: { position: 'relative', marginBottom: 16 },
  pwToggle: { position: 'absolute', right: 12, top: 12 },
  pwToggleText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  btn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  primaryBtn: { backgroundColor: colors.vermilion },
  demoBtn: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    marginTop: 10,
  },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  demoBtnText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  error: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    color: '#fca5a5',
    padding: 10,
    borderRadius: 9,
    marginBottom: 12,
    fontSize: 12.5,
  },
  hint: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 12 },
});
