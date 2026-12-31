import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

/**
 * Memoized shop card component so FlatList reconciliation skips re-rendering
 * unchanged cards while search queries or timers update.
 */
function ShopCard({ shop, onPress }) {
  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => onPress(shop)}>
      <View style={styles.rowBetween}>
        <View style={styles.flexOne}>
          <Text style={styles.name}>{shop.name}</Text>
          <Text style={styles.category}>{shop.category}</Text>
        </View>
        <View style={[styles.badge, shop.isOpen ? styles.openBadge : styles.closedBadge]}>
          <Text style={[styles.badgeText, !shop.isOpen && styles.closedBadgeText]}>
            {shop.isOpen ? 'OPEN' : 'CLOSED'}
          </Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        <View style={styles.metaBox}>
          <Text style={styles.metaLabel}>In Queue</Text>
          <Text style={styles.metaValue}>{shop.waitingCount} waiting</Text>
        </View>
        <View style={styles.metaBox}>
          <Text style={styles.metaLabel}>Est. Wait</Text>
          <Text style={styles.metaValue}>~{shop.estimatedWaitMins} mins</Text>
        </View>
        <View style={styles.metaBox}>
          <Text style={styles.metaLabel}>Deposit</Text>
          <Text style={styles.metaValue}>Rs {shop.depositAmount}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default React.memo(ShopCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  flexOne: { flex: 1 },
  name: { color: '#f8fafc', fontSize: 17, fontWeight: '700' },
  category: { color: '#94a3b8', fontSize: 13, marginTop: 2 },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  openBadge: { backgroundColor: 'rgba(16,185,129,0.2)' },
  closedBadge: { backgroundColor: 'rgba(239,68,68,0.2)' },
  badgeText: { color: '#6ee7b7', fontSize: 11, fontWeight: '700' },
  closedBadgeText: { color: '#fca5a5' },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#334155',
  },
  metaBox: { alignItems: 'flex-start' },
  metaLabel: { color: '#94a3b8', fontSize: 11 },
  metaValue: { color: '#f8fafc', fontSize: 13, fontWeight: '600', marginTop: 2 },
});
