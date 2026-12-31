import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LoginScreen from './src/screens/LoginScreen';
import ShopListScreen from './src/screens/ShopListScreen';
import QueueScreen from './src/screens/QueueScreen';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState(null);
  const [selectedShop, setSelectedShop] = useState(null);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.style.backgroundColor = '#060709';
      document.body.style.backgroundColor = '#060709';
      document.body.style.margin = '0';
    }
    AsyncStorage.getItem('basfive_user')
      .then((raw) => {
        if (raw) setUser(JSON.parse(raw));
      })
      .finally(() => setBooting(false));
  }, []);

  const handleLogout = async () => {
    await AsyncStorage.multiRemove([
      'basfive_access_token',
      'basfive_refresh_token',
      'basfive_user',
    ]);
    setUser(null);
    setSelectedShop(null);
  };

  const content = booting ? (
    <View style={styles.loader}>
      <ActivityIndicator color="#f2652b" size="large" />
    </View>
  ) : !user ? (
    <LoginScreen onLoggedIn={setUser} />
  ) : selectedShop ? (
    <QueueScreen
      shop={selectedShop}
      user={user}
      onUserUpdate={async (updated) => {
        setUser(updated);
        await AsyncStorage.setItem('basfive_user', JSON.stringify(updated));
      }}
      onBack={() => setSelectedShop(null)}
    />
  ) : (
    <ShopListScreen
      user={user}
      onSelectShop={setSelectedShop}
      onLogout={handleLogout}
    />
  );

  // On desktop browsers, render inside a centered phone-width frame so it
  // never stretches edge-to-edge. On real phones, render native full screen.
  if (Platform.OS === 'web') {
    return (
      <View style={styles.webBackdrop}>
        <StatusBar style="light" />
        <View style={styles.webPhoneFrame}>{content}</View>
      </View>
    );
  }

  return (
    <View style={styles.nativeRoot}>
      <StatusBar style="light" />
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  nativeRoot: {
    flex: 1,
    backgroundColor: '#0c0d10',
  },
  loader: {
    flex: 1,
    backgroundColor: '#0c0d10',
    justifyContent: 'center',
    alignItems: 'center',
  },
  webBackdrop: {
    flex: 1,
    minHeight: '100vh',
    backgroundColor: '#060709',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  webPhoneFrame: {
    width: '100%',
    maxWidth: 420,
    minHeight: 740,
    maxHeight: '92vh',
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: '#0c0d10',
    boxShadow: '0 24px 48px rgba(0, 0, 0, 0.65)',
  },
});
