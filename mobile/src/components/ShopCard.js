import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { getShopImage } from '../utils/shopImages';
import { getWaitTone } from '../theme';

/**
 * Visual editorial shop row with real category photography, full untruncated
 * shop title, wait-time badge, live GPS distance, and favorite toggle.
 */
function ShopCard({ shop, distanceKm, walkMins, isFavorite = false, onToggleFavorite, onPress }) {
  const { palette } = useAppTheme();
  const tone = getWaitTone(shop.estimatedWaitMins, palette);
  const imgSource = getShopImage(shop.category);

  return (
    <TouchableOpacity
      style={[
        styles.row,
        { borderBottomColor: palette.border },
      ]}
      activeOpacity={0.78}
      onPress={() => onPress(shop)}
    >
      {/* Real Editorial Thumbnail */}
      <View style={styles.thumbWrap}>
        <Image source={imgSource} style={styles.thumb} resizeMode="cover" />
        <View
          style={[
            styles.thumbBadge,
            { backgroundColor: shop.isOpen ? palette.emerald : palette.danger },
          ]}
        >
          <Text style={styles.thumbBadgeText}>{shop.isOpen ? 'OPEN' : 'OFF'}</Text>
        </View>
      </View>

      {/* Main Info */}
      <View style={styles.main}>
        <View style={styles.topLine}>
          <Text style={[styles.kicker, { color: palette.muted }]}>
            {shop.category.toUpperCase()}
            {shop.avgRating ? ` · ★ ${shop.avgRating} (${shop.reviewCount || 1})` : ''}
            {distanceKm !== null && distanceKm !== undefined
              ? ` · ${distanceKm < 1 ? `${Math.round(distanceKm * 1000)}m` : `${distanceKm.toFixed(1)} km`}`
              : ''}
          </Text>
          {onToggleFavorite ? (
            <TouchableOpacity
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={(e) => {
                e?.stopPropagation?.();
                onToggleFavorite(shop.id);
              }}
            >
              <Text style={[styles.favGlyph, { color: isFavorite ? palette.vermilion : palette.muted }]}>
                {isFavorite ? '♥' : '♡'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <Text style={[styles.name, { color: palette.text }]}>{shop.name}</Text>

        <View style={styles.bottomLine}>
          <View style={[styles.waitChip, { backgroundColor: tone.bg }]}>
            <Text style={[styles.waitText, { color: tone.fg }]}>
              ~{shop.estimatedWaitMins}m wait
            </Text>
          </View>
          <Text style={[styles.meta, { color: palette.muted }]}>
            {shop.waitingCount} in line · ₹{shop.depositAmount}
            {walkMins ? ` · ${walkMins}m walk` : ''}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default React.memo(ShopCard);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  thumbWrap: {
    width: 92,
    height: 82,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  thumbBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  thumbBadgeText: {
    color: '#fff',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  main: {
    flex: 1,
    gap: 4,
  },
  topLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kicker: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  favGlyph: {
    fontSize: 17,
  },
  name: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
    lineHeight: 20,
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
    flexWrap: 'wrap',
  },
  waitChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  waitText: {
    fontSize: 11,
    fontWeight: '800',
  },
  meta: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
