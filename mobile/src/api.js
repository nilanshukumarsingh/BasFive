import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';

/**
 * Resolves the backend API URL cleanly with zero hardcoded machine IPs:
 * 1. Explicit env override via EXPO_PUBLIC_API_URL (put in mobile/.env — gitignored)
 * 2. Auto-detect dev server host when running via Expo Go on a physical phone
 * 3. Android emulator (10.0.2.2) or localhost fallback
 */
function resolveApiBase() {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }

  if (Platform.OS === 'web') {
    return 'http://localhost:5000';
  }

  const scriptURL = NativeModules?.SourceCode?.scriptURL;
  if (scriptURL) {
    const match = scriptURL.match(/^https?:\/\/([^/:]+)/i);
    const host = match && match[1];
    // Skip localhost and Expo tunnel domains (*.exp.direct only forward Metro 8081, not API 5000)
    if (
      host &&
      host !== 'localhost' &&
      host !== '127.0.0.1' &&
      !host.endsWith('.exp.direct')
    ) {
      return `http://${host}:5000`;
    }
  }

  return Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000';
}

export const API_BASE = resolveApiBase();

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 10000,
});

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem('basfive_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      error.response?.data?.code === 'TOKEN_EXPIRED' &&
      !original._retry
    ) {
      original._retry = true;
      const refreshToken = await AsyncStorage.getItem('basfive_refresh_token');
      if (refreshToken) {
        try {
          const { data } = await axios.post(`${API_BASE}/api/auth/refresh`, { refreshToken });
          await AsyncStorage.setItem('basfive_access_token', data.accessToken);
          await AsyncStorage.setItem('basfive_refresh_token', data.refreshToken);
          original.headers.Authorization = `Bearer ${data.accessToken}`;
          return api(original);
        } catch {
          await AsyncStorage.multiRemove([
            'basfive_access_token',
            'basfive_refresh_token',
            'basfive_user',
          ]);
        }
      }
    }
    return Promise.reject(error);
  }
);

export function generateIdempotencyKey(shopId) {
  const rand = Math.random().toString(36).slice(2, 10);
  return `book-${shopId.slice(0, 8)}-${Date.now()}-${rand}`;
}
