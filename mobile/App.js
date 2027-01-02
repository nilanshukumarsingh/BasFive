import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './src/api';
import { ThemeProvider, useAppTheme } from './src/context/ThemeContext';
import BottomTabBar from './src/components/BottomTabBar';
import FloatingTokenPill from './src/components/FloatingTokenPill';
import WelcomeScreen from './src/screens/WelcomeScreen';
import LoginScreen from './src/screens/LoginScreen';
import ShopListScreen from './src/screens/ShopListScreen';
import MyTokensScreen from './src/screens/MyTokensScreen';
import ActivityScreen from './src/screens/ActivityScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import SupportScreen from './src/screens/SupportScreen';
import LegalScreen from './src/screens/LegalScreen';
import VendorMobileScreen from './src/screens/VendorMobileScreen';
import QueueScreen from './src/screens/QueueScreen';

function AppContent() {
  const { mode, palette } = useAppTheme();
  const [booting, setBooting] = useState(true);
  const [showWelcome, setShowWelcome] = useState(true);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('discover'); // 'discover' | 'tokens' | 'activity' | 'profile'
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [selectedShop, setSelectedShop] = useState(null);
  const [activeTokens, setActiveTokens] = useState([]);
  const { width } = useWindowDimensions();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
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

  // Android hardware/gesture back button: navigate back in-app instead of closing the app
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (legalOpen) {
        setLegalOpen(false);
        return true;
      }
      if (supportOpen) {
        setSupportOpen(false);
        return true;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (selectedShop) {
        setSelectedShop(null);
        return true;
      }
      if (user && user.role !== 'VENDOR' && activeTab !== 'discover') {
        setActiveTab('discover');
        return true;
      }
      if (!user && !showWelcome) {
        setShowWelcome(true);
        return true;
      }
      return false; // Already on root Discover/Welcome screen — allow OS exit
    });
    return () => sub.remove();
  }, [legalOpen, supportOpen, settingsOpen, selectedShop, user, activeTab, showWelcome]);

  const handleUserUpdate = useCallback(async (updated) => {
    setUser(updated);
    await AsyncStorage.setItem('basfive_user', JSON.stringify(updated));
  }, []);

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Clear local session even if offline
    }
    await AsyncStorage.multiRemove([
      'basfive_access_token',
      'basfive_refresh_token',
      'basfive_user',
    ]);
    setUser(null);
    setSelectedShop(null);
    setSettingsOpen(false);
    setSupportOpen(false);
    setLegalOpen(false);
    setActiveTab('discover');
    setShowWelcome(true);
  };

  let body;
  if (booting) {
    body = (
      <View style={[styles.loader, { backgroundColor: palette.bg }]}>
        <ActivityIndicator color={palette.vermilion} size="large" />
      </View>
    );
  } else if (!user) {
    body = showWelcome ? (
      <WelcomeScreen onContinue={() => setShowWelcome(false)} />
    ) : (
      <LoginScreen onLoggedIn={setUser} onBack={() => setShowWelcome(true)} />
    );
  } else if (legalOpen) {
    body = <LegalScreen onBack={() => setLegalOpen(false)} />;
  } else if (supportOpen) {
    body = (
      <SupportScreen
        user={user}
        onBack={() => setSupportOpen(false)}
      />
    );
  } else if (settingsOpen) {
    body = (
      <SettingsScreen
        user={user}
        onUserUpdate={handleUserUpdate}
        onOpenSupport={() => {
          setSettingsOpen(false);
          setSupportOpen(true);
        }}
        onOpenLegal={() => {
          setSettingsOpen(false);
          setLegalOpen(true);
        }}
        onBack={() => setSettingsOpen(false)}
        onLogout={handleLogout}
      />
    );
  } else if (user.role === 'VENDOR') {
    body = (
      <VendorMobileScreen
        user={user}
        onOpenSettings={() => setSettingsOpen(true)}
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
      <View style={[styles.tabbedRoot, { backgroundColor: palette.bg }]}>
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
              onOpenSupport={() => setSupportOpen(true)}
              onLogout={handleLogout}
            />
          )}
        </View>
        {activeTokens[0] ? (
          <FloatingTokenPill
            token={activeTokens[0]}
            onPress={(tok) =>
              setSelectedShop({
                id: tok.shopId,
                name: tok.shopName,
                category: 'Shop',
                avgServiceMins: tok.avgServiceMins || 10,
                depositAmount: tok.depositAmount || 20,
              })
            }
          />
        ) : null}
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
    <View style={[styles.nativeRoot, { backgroundColor: palette.bg }]}>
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
  },
  tabbedRoot: {
    flex: 1,
  },
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  webBackdrop: {
    flex: 1,
    minHeight: '100vh',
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
    boxShadow: '0 24px 48px rgba(0, 0, 0, 0.35)',
  },
});
