import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { SAFE_BOTTOM } from '../theme';

const TABS = [
  { key: 'discover', label: 'Discover', glyph: '◎' },
  { key: 'tokens', label: 'My Tokens', glyph: '▤' },
  { key: 'activity', label: 'Activity', glyph: '✦' },
  { key: 'profile', label: 'Profile', glyph: '◉' },
];

export default function BottomTabBar({ activeTab, onChange, activeCount = 0 }) {
  const { palette } = useAppTheme();

  return (
    <View style={[styles.bar, { backgroundColor: palette.surface, borderTopColor: palette.border }]}>
      {TABS.map((tab) => {
        const focused = activeTab === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.tab}
            activeOpacity={0.8}
            onPress={() => onChange(tab.key)}
          >
            <View style={styles.glyphWrap}>
              <Text style={[styles.glyph, { color: focused ? palette.vermilion : palette.muted }]}>
                {tab.glyph}
              </Text>
              {tab.key === 'tokens' && activeCount > 0 ? (
                <View style={[styles.countDot, { backgroundColor: palette.vermilion }]}>
                  <Text style={styles.countText}>{activeCount}</Text>
                </View>
              ) : null}
            </View>
            <Text
              style={[
                styles.label,
                { color: focused ? palette.text : palette.muted },
                focused && styles.labelActive,
              ]}
            >
              {tab.label}
            </Text>
            {focused ? (
              <View style={[styles.indicator, { backgroundColor: palette.vermilion }]} />
            ) : (
              <View style={styles.indicatorSpacer} />
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 10,
    paddingBottom: SAFE_BOTTOM,
    paddingHorizontal: 6,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  glyphWrap: { position: 'relative' },
  glyph: { fontSize: 18 },
  label: { fontSize: 11, fontWeight: '600' },
  labelActive: { fontWeight: '800' },
  indicator: { width: 18, height: 2.5, borderRadius: 999, marginTop: 3 },
  indicatorSpacer: { height: 2.5, marginTop: 3 },
  countDot: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  countText: { color: '#fff', fontSize: 9.5, fontWeight: '800' },
});
