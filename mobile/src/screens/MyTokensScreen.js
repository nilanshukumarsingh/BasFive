import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../api';
import { colors } from '../theme';

const STATUS_META = {
  CALLED: { fg: colors.vermilion, bg: colors.vermilionSoft, border: colors.vermilionBorder, label: 'CALLED NOW' },
  WAITING: { fg: colors.amber, bg: colors.amberSoft, border: colors.amberBorder, label: 'WAITING' },
  COMPLETED: { fg: colors.emerald, bg: colors.emeraldSoft, border: colors.emeraldBorder, label: 'REFUNDED' },
  SKIPPED: { fg: colors.danger, bg: colors.dangerSoft, border: colors.dangerBorder, label: 'AUTO-SKIPPED' },
};

export default function MyTokensScreen({ onOpenShop }) {
  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadTokens = useCallback(async () => {
    try {
      const { data } = await api.get('/api/tokens/mine');
      setTokens(data.tokens || []);
    } catch (err) {
      console.warn('Could not load tokens:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTokens();
  }, [loadTokens]);

  const renderItem = ({ item }) => {
    const meta = STATUS_META[item.status] || STATUS_META.WAITING;
    const isActive = item.status === 'WAITING' || item.status === 'CALLED';

    return (
      <TouchableOpacity
        style={[styles.card, isActive && styles.cardActive]}
        activeOpacity={0.85}
        onPress={() =>
          onOpenShop({
            id: item.shopId,
            name: item.shopName,
            category: 'Shop',
            avgServiceMins: item.avgServiceMins,
            depositAmount: item.depositAmount,
          })
        }
      >
        <View style={styles.rowTop}>
          <Text style={[styles.tokenNo, isActive && { color: colors.vermilion }]}>
            #{item.tokenNumber}
          </Text>
          <View
            style={[
              styles.badge,
              { backgroundColor: meta.bg, borderColor: meta.border },
            ]}
          >
            <Text style={[styles.badgeText, { color: meta.fg }]}>{meta.label}</Text>
          </View>
        </View>

        <Text style={styles.shopName}>{item.shopName}</Text>
        <Text style={styles.sub}>
          {isActive
            ? `Position #${item.position} · ~${item.estimatedWaitMins} min est. wait · ₹${item.depositAmount} hold`
            : `Deposit ₹${item.depositAmount} · ${new Date(item.createdAt).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}`}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>My Tokens</Text>
        <Text style={styles.subtitle}>Active queue passes &amp; recent visits</Text>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.vermilion} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={tokens}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.vermilion}
              onRefresh={() => {
                setRefreshing(true);
                loadTokens();
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No tokens yet</Text>
              <Text style={styles.emptyBody}>
                Head to Discover to hold a live queue slot with a ₹20 refundable deposit.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 18, paddingTop: 28 },
  header: { marginBottom: 16 },
  title: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 3 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  cardActive: {
    borderColor: colors.vermilionBorder,
    backgroundColor: '#171516',
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  tokenNo: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -1,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  shopName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 12.5, marginTop: 4 },
  emptyBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    marginTop: 24,
  },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  emptyBody: {
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
});
