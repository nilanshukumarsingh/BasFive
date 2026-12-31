import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, SAFE_BOTTOM } from '../theme';

const TABS = [
  { key: 'discover', label: 'Discover', glyph: '◎' },
  { key: 'tokens', label: 'My Tokens', glyph: '▤' },
  { key: 'profile', label: 'Profile', glyph: '◉' },
];

export default function BottomTabBar({ activeTab, onChange, activeCount = 0 }) {
  return (
    <View style={styles.bar}>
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
              <Text style={[styles.glyph, focused && styles.glyphActive]}>
                {tab.glyph}
              </Text>
              {tab.key === 'tokens' && activeCount > 0 ? (
                <View style={styles.countDot}>
                  <Text style={styles.countText}>{activeCount}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, focused && styles.labelActive]}>
              {tab.label}
            </Text>
            {focused ? <View style={styles.indicator} /> : <View style={styles.indicatorSpacer} />}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    paddingBottom: SAFE_BOTTOM,
    paddingHorizontal: 10,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  glyphWrap: {
    position: 'relative',
  },
  glyph: {
    fontSize: 18,
    color: colors.muted,
  },
  glyphActive: {
    color: colors.vermilion,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
  },
  labelActive: {
    color: colors.text,
    fontWeight: '800',
  },
  indicator: {
    width: 18,
    height: 2.5,
    borderRadius: 999,
    backgroundColor: colors.vermilion,
    marginTop: 3,
  },
  indicatorSpacer: {
    height: 2.5,
    marginTop: 3,
  },
  countDot: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 999,
    backgroundColor: colors.vermilion,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  countText: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '800',
  },
});
