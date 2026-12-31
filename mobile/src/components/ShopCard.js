import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, getWaitTone } from '../theme';

/**
 * Clean, open editorial shop row — zero heavy box borders, full untruncated
 * shop names, right-aligned wait metric, and optional live GPS distance.
 */
function ShopCard({ shop, distanceKm, walkMins, isFavorite = false, onToggleFavorite, onPress }) {
  const tone = getWaitTone(shop.estimatedWaitMins);

  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.72}
      onPress={() => onPress(shop)}
    >
      {/* Left main info — plenty of room so shop names never truncate awkwardly */}
      <View style={styles.main}>
        <View style={styles.kickerRow}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: shop.isOpen ? colors.emerald : colors.danger },
            ]}
          />
          <Text style={styles.kicker}>
            {shop.category.toUpperCase()}
            {!shop.isOpen ? ' · CLOSED' : ''}
            {distanceKm !== null && distanceKm !== undefined
              ? ` · ${distanceKm < 1 ? `${Math.round(distanceKm * 1000)}m` : `${distanceKm.toFixed(1)} km`}`
              : ''}
          </Text>
        </View>

        <Text style={styles.name}>{shop.name}</Text>

        <Text style={styles.meta}>
          {shop.waitingCount} waiting · Avg {shop.avgServiceMins}m/slot · ₹{shop.depositAmount} hold
          {walkMins ? ` · ~${walkMins}m walk` : ''}
        </Text>
      </View>

      {/* Right metric column + favorite heart */}
      <View style={styles.rightCol}>
        <View style={[styles.waitBox, { backgroundColor: tone.bg }]}>
          <Text style={[styles.waitNum, { color: tone.fg }]}>
            {shop.estimatedWaitMins}m
          </Text>
          <Text style={[styles.waitLbl, { color: tone.fg }]}>wait</Text>
        </View>

        {onToggleFavorite ? (
          <TouchableOpacity
            style={styles.favBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            onPress={(e) => {
              e?.stopPropagation?.();
              onToggleFavorite(shop.id);
            }}
          >
            <Text style={[styles.favGlyph, isFavorite && styles.favActive]}>
              {isFavorite ? '♥' : '♡'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export default React.memo(ShopCard);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.07)',
  },
  main: {
    flex: 1,
    gap: 4,
  },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  kicker: {
    color: colors.muted,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  name: {
    color: colors.text,
    fontSize: 17.5,
    fontWeight: '800',
    letterSpacing: -0.35,
    lineHeight: 22,
  },
  meta: {
    color: colors.textSecondary,
    fontSize: 12,
    opacity: 0.82,
    lineHeight: 17,
  },
  rightCol: {
    alignItems: 'center',
    gap: 8,
  },
  waitBox: {
    minWidth: 58,
    paddingVertical: 7,
    paddingHorizontal: 9,
    borderRadius: 11,
    alignItems: 'center',
  },
  waitNum: {
    fontSize: 15.5,
    fontWeight: '900',
    lineHeight: 17,
  },
  waitLbl: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    opacity: 0.9,
  },
  favBtn: {
    paddingHorizontal: 4,
  },
  favGlyph: {
    fontSize: 17,
    color: colors.muted,
  },
  favActive: {
    color: colors.vermilion,
  },
});
