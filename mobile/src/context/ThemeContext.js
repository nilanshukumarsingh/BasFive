import React, { createContext, useContext, useEffect, useState } from 'react';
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
    AsyncStorage.getItem(THEME_KEY).then((saved) => {
      if (saved === 'light' || saved === 'dark') {
        applyThemePalette(saved);
        setMode(saved);
      }
    });
  }, []);

  useEffect(() => {
    applyThemePalette(mode);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const bg = mode === 'light' ? lightColors.backdrop : darkColors.backdrop;
      document.documentElement.style.backgroundColor = bg;
      document.body.style.backgroundColor = bg;
    }
  }, [mode]);

  const toggleTheme = () => {
    setMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      applyThemePalette(next);
      AsyncStorage.setItem(THEME_KEY, next).catch(() => {});
      return next;
    });
  };

  const palette = mode === 'light' ? lightColors : darkColors;

  return (
    <ThemeContext.Provider value={{ mode, palette, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
