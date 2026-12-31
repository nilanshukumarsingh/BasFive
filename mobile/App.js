import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './src/api';
import { ThemeProvider, useAppTheme } from './src/context/ThemeContext';
import { colors } from './src/theme';
import BottomTabBar from './src/components/BottomTabBar';
import WelcomeScreen from './src/screens/WelcomeScreen';
import LoginScreen from './src/screens/LoginScreen';
import ShopListScreen from './src/screens/ShopListScreen';
import MyTokensScreen from './src/screens/MyTokensScreen';
import ActivityScreen from './src/screens/ActivityScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import QueueScreen from './src/screens/QueueScreen';

function AppContent() {
  const { mode, palette } = useAppTheme();
  const [booting, setBooting] = useState(true);
  const [showWelcome, setShowWelcome] = useState(true);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('discover'); // 'discover' | 'tokens' | 'profile'
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedShop, setSelectedShop] = useState(null);
  const [activeTokens, setActiveTokens] = useState([]);
  const { width } = useWindowDimensions();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.style.backgroundColor = colors.backdrop;
      document.body.style.backgroundColor = colors.backdrop;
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

  const syncActiveTokens = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get('/api/tokens/mine');
      const live = (data.tokens || []).filter((t) =>
        ['WAITING', 'CALLED'].includes(t.status)
      );
      setActiveTokens(live);
    } catch {
      // Ignore transient poll errors
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setActiveTokens([]);
      return;
    }
    syncActiveTokens();
    const poll = setInterval(syncActiveTokens, 8000);
    return () => clearInterval(poll);
  }, [user, syncActiveTokens]);

  const handleUserUpdate = useCallback(async (updated) => {
    setUser(updated);
    await AsyncStorage.setItem('basfive_user', JSON.stringify(updated));
  }, []);

  const handleLogout = async () => {
    await AsyncStorage.multiRemove([
      'basfive_access_token',
      'basfive_refresh_token',
      'basfive_user',
    ]);
    setUser(null);
    setSelectedShop(null);
    setSettingsOpen(false);
    setActiveTab('discover');
    setShowWelcome(true);
  };

  let body;
  if (booting) {
    body = (
      <View style={styles.loader}>
        <ActivityIndicator color={colors.vermilion} size="large" />
      </View>
    );
  } else if (!user) {
    body = showWelcome ? (
      <WelcomeScreen onContinue={() => setShowWelcome(false)} />
    ) : (
      <LoginScreen onLoggedIn={setUser} onBack={() => setShowWelcome(true)} />
    );
  } else if (settingsOpen) {
    body = (
      <SettingsScreen
        user={user}
        onUserUpdate={handleUserUpdate}
        onBack={() => setSettingsOpen(false)}
        onLogout={handleLogout}
      />
    );
  } else if (selectedShop) {
    body = (
      <QueueScreen
        shop={selectedShop}
        user={user}
        onUserUpdate={handleUserUpdate}
        onTokensChanged={syncActiveTokens}
        onBack={() => setSelectedShop(null)}
      />
    );
  } else {
    body = (
      <View style={styles.tabbedRoot}>
        <View style={{ flex: 1 }}>
          {activeTab === 'discover' ? (
            <ShopListScreen
              user={user}
              activeTokens={activeTokens}
              onSelectShop={setSelectedShop}
            />
          ) : activeTab === 'tokens' ? (
            <MyTokensScreen onOpenShop={setSelectedShop} />
          ) : activeTab === 'activity' ? (
            <ActivityScreen activeTokens={activeTokens} />
          ) : (
            <ProfileScreen
              user={user}
              onUserUpdate={handleUserUpdate}
              onOpenSettings={() => setSettingsOpen(true)}
              onLogout={handleLogout}
            />
          )}
        </View>
        <BottomTabBar
          activeTab={activeTab}
          activeCount={activeTokens.length}
          onChange={setActiveTab}
        />
      </View>
    );
  }

  if (Platform.OS === 'web' && width > 500) {
    return (
      <View style={[styles.webBackdrop, { backgroundColor: palette.backdrop }]}>
        <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
        <View
          key={mode}
          style={[
            styles.webPhoneFrame,
            {
              backgroundColor: palette.bg,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          {body}
        </View>
      </View>
    );
  }

  return (
    <View key={mode} style={[styles.nativeRoot, { backgroundColor: palette.bg }]}>
      <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
      {body}
    </View>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  nativeRoot: {
    flex: 1,
    minHeight: Platform.OS === 'web' ? '100vh' : undefined,
    backgroundColor: colors.bg,
  },
  tabbedRoot: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  loader: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  webBackdrop: {
    flex: 1,
    minHeight: '100vh',
    backgroundColor: colors.backdrop,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  webPhoneFrame: {
    width: '100%',
    maxWidth: 420,
    height: 780,
    maxHeight: '92vh',
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: colors.bg,
    boxShadow: '0 24px 48px rgba(0, 0, 0, 0.65)',
  },
});
