import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Android emulator maps localhost -> 10.0.2.2; iOS simulator & web use localhost.
// Replace with your LAN IP (e.g. http://192.168.1.10:5000) when testing on a physical phone.
export const API_BASE =
  Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000';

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
