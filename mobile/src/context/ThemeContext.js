import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyThemePalette, darkColors, lightColors } from '../theme';

const THEME_KEY = 'basfive_mobile_theme';

const ThemeContext = createContext({
  mode: 'dark',
  palette: darkColors,
  toggleTheme: () => {},
});

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState('dark');

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(THEME_KEY).then((saved) => {
      if (active && (saved === 'light' || saved === 'dark')) {
        applyThemePalette(saved);
        setMode(saved);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    applyThemePalette(mode);
    AsyncStorage.setItem(THEME_KEY, mode).catch(() => {});
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const bg = mode === 'light' ? lightColors.backdrop : darkColors.backdrop;
      document.documentElement.style.backgroundColor = bg;
      document.body.style.backgroundColor = bg;
    }
  }, [mode]);

  const toggleTheme = useCallback(() => {
    setMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const palette = mode === 'light' ? lightColors : darkColors;

  const value = useMemo(
    () => ({ mode, palette, toggleTheme }),
    [mode, palette, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
