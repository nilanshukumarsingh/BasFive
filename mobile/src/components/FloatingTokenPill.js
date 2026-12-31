import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { tapLight } from '../utils/haptics';

/**
 * Floating live-token bar pinned cleanly above the bottom tab bar
 * whenever the user holds an active WAITING or CALLED token.
 */
export default function FloatingTokenPill({ token, onPress }) {
  const { palette } = useAppTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!token) return;
    const isCalled = token.status === 'CALLED';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: isCalled ? 0.35 : 0.6,
          duration: isCalled ? 420 : 900,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: isCalled ? 420 : 900,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [token, pulse]);

  if (!token) return null;
  const isCalled = token.status === 'CALLED';

  return (
    <View style={styles.outer} pointerEvents="box-none">
      <TouchableOpacity
        style={[
          styles.pill,
          isCalled && { backgroundColor: palette.vermilion, borderColor: palette.vermilion },
        ]}
        activeOpacity={0.9}
        onPress={() => {
          tapLight();
          onPress(token);
        }}
      >
        <Animated.View
          style={[
            styles.dot,
            { opacity: pulse },
            isCalled && { backgroundColor: '#fff' },
          ]}
        />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, isCalled && { color: '#fff' }]} numberOfLines={1}>
            Token #{token.tokenNumber} · {isCalled ? 'CALLED NOW' : `Pos #${token.position}`}
          </Text>
          <Text
            style={[styles.sub, isCalled && { color: 'rgba(255,255,255,0.88)' }]}
            numberOfLines={1}
          >
            {token.shopName}
            {isCalled ? ' · Walk in now' : ` · ~${token.estimatedWaitMins}m wait`}
          </Text>
        </View>
        <Text style={[styles.arrow, isCalled && { color: '#fff' }]}>Pass →</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (p) =>
  StyleSheet.create({
    outer: {
      paddingHorizontal: 14,
      paddingBottom: 8,
      backgroundColor: 'transparent',
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.vermilionBorder,
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 11,
      shadowColor: '#000',
      shadowOpacity: 0.16,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    dot: {
      width: 9,
      height: 9,
      borderRadius: 99,
      backgroundColor: p.vermilion,
    },
    title: { color: p.text, fontSize: 13.5, fontWeight: '800' },
    sub: { color: p.muted, fontSize: 11.5, marginTop: 1 },
    arrow: { color: p.vermilion, fontSize: 12.5, fontWeight: '900' },
  });
