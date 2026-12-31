import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const STORE_KEY = 'basfive_byo_gemini_key';

// In-memory session storage — wiped automatically when the app closes or user taps Terminate
let memoryGeminiKey = '';

export async function getGeminiKey() {
  if (memoryGeminiKey) {
    return { key: memoryGeminiKey, mode: 'session' };
  }
  if (Platform.OS === 'web') {
    return { key: '', mode: 'session' };
  }
  try {
    const saved = await SecureStore.getItemAsync(STORE_KEY);
    if (saved) {
      return { key: saved, mode: 'device' };
    }
  } catch {
    // Fallback cleanly if SecureStore is unavailable
  }
  return { key: '', mode: 'session' };
}

export async function saveGeminiKey(key, mode = 'session') {
  const trimmed = String(key || '').trim();
  if (!trimmed) {
    return clearGeminiKey();
  }

  if (mode === 'device' && Platform.OS !== 'web') {
    memoryGeminiKey = '';
    await SecureStore.setItemAsync(STORE_KEY, trimmed);
    return { key: trimmed, mode: 'device' };
  }

  // Session-only (RAM) — never written to disk
  memoryGeminiKey = trimmed;
  if (Platform.OS !== 'web') {
    await SecureStore.deleteItemAsync(STORE_KEY).catch(() => {});
  }
  return { key: trimmed, mode: 'session' };
}

export async function clearGeminiKey() {
  memoryGeminiKey = '';
  if (Platform.OS !== 'web') {
    await SecureStore.deleteItemAsync(STORE_KEY).catch(() => {});
  }
  return { key: '', mode: 'session' };
}
