import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, getCategoryTag, getWaitTone } from '../theme';

/**
 * Memoized shop card component with wait-time tone badge, category monogram,
 * and favorite toggle so FlatList reconciliation skips unchanged rows.
 */
function ShopCard({ shop, isFavorite = false, onToggleFavorite, onPress }) {
  const tone = getWaitTone(shop.estimatedWaitMins);
  const tag = getCategoryTag(shop.category);

  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.86}
      onPress={() => onPress(shop)}
    >
      <View style={styles.topRow}>
        <View style={styles.catAvatar}>
          <Text style={styles.catAvatarText}>{tag}</Text>
        </View>
        <View style={styles.titleCol}>
          <Text style={styles.name} numberOfLines={1}>
            {shop.name}
          </Text>
          <Text style={styles.category}>
            {shop.category} · Avg {shop.avgServiceMins}m/slot
          </Text>
        </View>

        {onToggleFavorite ? (
          <TouchableOpacity
            style={styles.favBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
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

        <View
          style={[
            styles.statusBadge,
            shop.isOpen ? styles.openBadge : styles.closedBadge,
          ]}
        >
          <Text style={[styles.statusText, !shop.isOpen && styles.closedText]}>
            {shop.isOpen ? 'OPEN' : 'CLOSED'}
          </Text>
        </View>
      </View>

      <View style={styles.footerRow}>
        <View style={[styles.waitPill, { backgroundColor: tone.bg }]}>
          <Text style={[styles.waitPillText, { color: tone.fg }]}>
            ~{shop.estimatedWaitMins} min · {tone.label}
          </Text>
        </View>

        <View style={styles.metaRight}>
          <Text style={styles.metaItem}>{shop.waitingCount} in line</Text>
          <Text style={styles.dotSep}>·</Text>
          <Text style={styles.depositItem}>₹{shop.depositAmount} hold</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default React.memo(ShopCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 15,
    marginBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  catAvatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catAvatarText: {
    color: colors.vermilion,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  titleCol: {
    flex: 1,
  },
  name: {
    color: colors.text,
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  category: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  favBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  favGlyph: {
    fontSize: 18,
    color: colors.muted,
  },
  favActive: {
    color: colors.vermilion,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  openBadge: {
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.emeraldBorder,
  },
  closedBadge: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  statusText: {
    color: colors.emerald,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  closedText: {
    color: colors.danger,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  waitPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  waitPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  metaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaItem: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  dotSep: {
    color: colors.muted,
    fontSize: 12,
  },
  depositItem: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
});
