import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { useAppTheme } from '../context/ThemeContext';
import { SAFE_TOP } from '../theme';

const STATUS_META = {
  CALLED: { fg: colors.vermilion, bg: colors.vermilionSoft, border: colors.vermilionBorder, label: 'CALLED NOW' },
  WAITING: { fg: colors.amber, bg: colors.amberSoft, border: colors.amberBorder, label: 'WAITING' },
  COMPLETED: { fg: colors.emerald, bg: colors.emeraldSoft, border: colors.emeraldBorder, label: 'REFUNDED' },
  SKIPPED: { fg: colors.danger, bg: colors.dangerSoft, border: colors.dangerBorder, label: 'AUTO-SKIPPED' },
};

export default function MyTokensScreen({ onOpenShop }) {
  const { palette } = useAppTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [tokens, setTokens] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'active' | 'past'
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

  const stats = useMemo(() => {
    const refunded = tokens
      .filter((t) => t.status === 'COMPLETED')
      .reduce((sum, t) => sum + Number(t.depositAmount || 0), 0);
    const active = tokens.filter((t) => ['WAITING', 'CALLED'].includes(t.status)).length;
    const skipped = tokens.filter((t) => t.status === 'SKIPPED').length;
    return { active, refunded, skipped };
  }, [tokens]);

  const filtered = useMemo(() => {
    if (filter === 'active') return tokens.filter((t) => ['WAITING', 'CALLED'].includes(t.status));
    if (filter === 'past') return tokens.filter((t) => !['WAITING', 'CALLED'].includes(t.status));
    return tokens;
  }, [tokens, filter]);

  const STATUS_META = {
    CALLED: { fg: palette.vermilion, bg: palette.vermilionSoft, border: palette.vermilionBorder, label: 'CALLED NOW' },
    WAITING: { fg: palette.amber, bg: palette.amberSoft, border: palette.amberBorder, label: 'WAITING' },
    COMPLETED: { fg: palette.emerald, bg: palette.emeraldSoft, border: palette.emeraldBorder, label: 'REFUNDED' },
    SKIPPED: { fg: palette.danger, bg: palette.dangerSoft, border: palette.dangerBorder, label: 'AUTO-SKIPPED' },
  };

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
          <Text style={[styles.tokenNo, isActive && { color: palette.vermilion }]}>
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
        <Text style={styles.subtitle}>Live queue passes &amp; visit history</Text>
      </View>

      {/* Summary Stats Strip */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statVal}>{stats.active}</Text>
          <Text style={styles.statLbl}>Active</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={[styles.statVal, { color: palette.emerald }]}>₹{stats.refunded}</Text>
          <Text style={styles.statLbl}>Refunded</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={[styles.statVal, { color: palette.muted }]}>{stats.skipped}</Text>
          <Text style={styles.statLbl}>Skipped</Text>
        </View>
      </View>

      {/* Segmented Filter */}
      <View style={styles.filterTabs}>
        {[
          { k: 'all', l: 'All' },
          { k: 'active', l: 'Active' },
          { k: 'past', l: 'Past Visits' },
        ].map((t) => (
          <TouchableOpacity
            key={t.k}
            style={[styles.fTab, filter === t.k && styles.fTabActive]}
            onPress={() => setFilter(t.k)}
          >
            <Text style={[styles.fTabText, filter === t.k && styles.fTabTextActive]}>
              {t.l}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color={palette.vermilion} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={palette.vermilion}
              onRefresh={() => {
                setRefreshing(true);
                loadTokens();
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No tokens here</Text>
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

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 18, paddingTop: SAFE_TOP },
  header: { marginBottom: 14 },
  title: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 2 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  statBox: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statVal: { color: colors.text, fontSize: 18, fontWeight: '800' },
  statLbl: { color: colors.muted, fontSize: 11, fontWeight: '600', marginTop: 2 },
  filterTabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 11,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
  },
  fTab: { flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: 'center' },
  fTabActive: { backgroundColor: colors.surface2 },
  fTabText: { color: colors.muted, fontSize: 12.5, fontWeight: '700' },
  fTabTextActive: { color: colors.text },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  cardActive: { borderColor: colors.vermilionBorder, backgroundColor: colors.vermilionSoft },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  tokenNo: { color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: -1 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  shopName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 12.5, marginTop: 4 },
  emptyBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    marginTop: 20,
  },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  emptyBody: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
