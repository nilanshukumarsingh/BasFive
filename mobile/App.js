import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import WelcomeScreen from './src/screens/WelcomeScreen';
import LoginScreen from './src/screens/LoginScreen';
import ShopListScreen from './src/screens/ShopListScreen';
import QueueScreen from './src/screens/QueueScreen';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [showWelcome, setShowWelcome] = useState(true);
  const [user, setUser] = useState(null);
  const [selectedShop, setSelectedShop] = useState(null);
  const { width } = useWindowDimensions();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.style.backgroundColor = '#060709';
      document.body.style.backgroundColor = '#060709';
      document.body.style.margin = '0';
    }
    AsyncStorage.getItem('basfive_user')
      .then((raw) => {
        if (raw) {
          setUser(JSON.parse(raw));
          setShowWelcome(false);
        }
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
    setShowWelcome(true);
  };

  const content = booting ? (
    <View style={styles.loader}>
      <ActivityIndicator color="#f2652b" size="large" />
    </View>
  ) : !user ? (
    showWelcome ? (
      <WelcomeScreen onContinue={() => setShowWelcome(false)} />
    ) : (
      <LoginScreen
        onLoggedIn={setUser}
        onBack={() => setShowWelcome(true)}
      />
    )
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

  // Only show the floating phone bezel on wide desktop web viewports.
  // On mobile emulation (<= 500px) or real iOS/Android devices, fill edge-to-edge cleanly.
  if (Platform.OS === 'web' && width > 500) {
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
    minHeight: Platform.OS === 'web' ? '100vh' : undefined,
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
    minHeight: 760,
    maxHeight: '92vh',
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: '#0c0d10',
    boxShadow: '0 24px 48px rgba(0, 0, 0, 0.65)',
  },
});
