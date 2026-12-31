import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';

/**
 * Smooth pulsing shimmer block that adapts to Light & Dark themes.
 */
export function SkeletonBlock({ width = '100%', height = 14, radius = 8, style }) {
  const { palette } = useAppTheme();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.95,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 650,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: palette.surface2,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

/**
 * Skeleton placeholder rows for Shop list, My Tokens, or Activity feeds.
 */
export function SkeletonList({ count = 4, showThumb = true }) {
  const { palette } = useAppTheme();
  return (
    <View style={styles.wrap}>
      {Array.from({ length: count }).map((_, idx) => (
        <View
          key={idx}
          style={[
            styles.row,
            { borderBottomColor: palette.border },
            idx === count - 1 && { borderBottomWidth: 0 },
          ]}
        >
          {showThumb ? <SkeletonBlock width={68} height={64} radius={12} /> : null}
          <View style={styles.body}>
            <SkeletonBlock width="38%" height={10} radius={5} />
            <SkeletonBlock width="76%" height={16} radius={6} />
            <SkeletonBlock width="54%" height={12} radius={5} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  body: { flex: 1, gap: 8 },
});
