import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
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

  if (booting) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: '#0f172a',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ActivityIndicator color="#6366f1" size="large" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      {!user ? (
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
      )}
    </>
  );
}
