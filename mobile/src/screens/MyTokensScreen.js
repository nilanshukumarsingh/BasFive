import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../api';
import { SkeletonList } from '../components/Skeleton';
import { useAppTheme } from '../context/ThemeContext';
import { tapLight } from '../utils/haptics';
import { getShopImage } from '../utils/shopImages';
import { SAFE_TOP } from '../theme';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Live Now' },
  { key: 'past', label: 'Past Visits' },
];

function inferCategory(name = '') {
  const n = name.toLowerCase();
  if (n.includes('dental') || n.includes('clinic') || n.includes('physio') || n.includes('care')) return 'Clinic';
  if (n.includes('canteen') || n.includes('chai') || n.includes('roll') || n.includes('food')) return 'Canteen';
  if (n.includes('laptop') || n.includes('phone') || n.includes('mac') || n.includes('fix')) return 'Repair';
  return 'Salon';
}

function formatWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

export default function MyTokensScreen({ onOpenShop }) {
  const { mode, palette, toggleTheme } = useAppTheme();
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

  const statusMeta = useMemo(
    () => ({
      CALLED: { fg: palette.vermilion, dot: palette.vermilion, label: 'Called now' },
      WAITING: { fg: palette.amber, dot: palette.amber, label: 'Waiting' },
      COMPLETED: { fg: palette.emerald, dot: palette.emerald, label: 'Refunded' },
      SKIPPED: { fg: palette.danger, dot: palette.danger, label: 'Auto-skipped' },
    }),
    [palette]
  );

  const openPass = useCallback(
    (item) => {
      onOpenShop({
        id: item.shopId,
        name: item.shopName,
        category: inferCategory(item.shopName),
        avgServiceMins: item.avgServiceMins || 10,
        depositAmount: item.depositAmount || 20,
      });
    },
    [onOpenShop]
  );

  const renderItem = ({ item, index }) => {
    const meta = statusMeta[item.status] || statusMeta.WAITING;
    const isActive = item.status === 'WAITING' || item.status === 'CALLED';
    const isLast = index === filtered.length - 1;
    const thumb = getShopImage(inferCategory(item.shopName));

    if (isActive) {
      return (
        <TouchableOpacity
          style={styles.liveTicket}
          activeOpacity={0.86}
          onPress={() => openPass(item)}
        >
          <View style={styles.liveAccent} />
          <View style={styles.liveInner}>
            <View style={styles.liveTop}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <Image source={thumb} style={styles.liveThumb} resizeMode="cover" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.liveEyebrow}>{meta.label.toUpperCase()}</Text>
                  <Text style={styles.liveShop} numberOfLines={1}>
                    {item.shopName}
                  </Text>
                </View>
              </View>
              <Text style={styles.liveToken}>#{item.tokenNumber}</Text>
            </View>

            <View style={styles.liveDivider} />

            <View style={styles.liveFoot}>
              <Text style={styles.liveMeta}>
                Pos #{item.position} · ~{item.estimatedWaitMins}m wait · ₹{item.depositAmount} hold
              </Text>
              <Text style={styles.liveAction}>Open Pass →</Text>
            </View>
          </View>
        </TouchableOpacity>
      );
    }

    return (
      <TouchableOpacity
        style={[styles.historyRow, isLast && { borderBottomWidth: 0 }]}
        activeOpacity={0.7}
        onPress={() => openPass(item)}
      >
        <View style={styles.thumbBox}>
          <Image source={thumb} style={styles.rowThumb} resizeMode="cover" />
          <View style={styles.numBadge}>
            <Text style={styles.numBadgeText}>#{item.tokenNumber}</Text>
          </View>
        </View>

        <View style={styles.rowCenter}>
          <Text style={styles.rowShop} numberOfLines={1}>
            {item.shopName}
          </Text>
          <Text style={styles.rowWhen}>{formatWhen(item.createdAt)}</Text>
        </View>

        <View style={styles.rowRight}>
          <Text style={[styles.rowAmount, { color: meta.fg }]}>
            {item.status === 'COMPLETED' ? `+₹${item.depositAmount}` : `₹${item.depositAmount}`}
          </Text>
          <View style={styles.statusInline}>
            <View style={[styles.statusDot, { backgroundColor: meta.dot }]} />
            <Text style={[styles.statusText, { color: meta.fg }]}>{meta.label}</Text>
          </View>
          <TouchableOpacity
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            onPress={() => {
              tapLight();
              openPass(item);
            }}
            style={{ marginTop: 4 }}
          >
            <Text style={{ color: palette.vermilion, fontSize: 11, fontWeight: '800' }}>
              Rebook ↻
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.root}>
      {/* Clean Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>My Tokens</Text>
          <Text style={styles.subtitle}>Queue passes &amp; visit ledger</Text>
        </View>
        <TouchableOpacity
          style={styles.themeBtn}
          onPress={toggleTheme}
          accessibilityLabel="Toggle light or dark mode"
        >
          <Text style={{ fontSize: 15 }}>{mode === 'dark' ? '☀' : '☾'}</Text>
        </TouchableOpacity>
      </View>

      {/* Open Hairline Summary Strip (No Boxed Cards) */}
      <View style={styles.summaryStrip}>
        <View style={styles.summaryCol}>
          <Text style={[styles.summaryVal, stats.active > 0 && { color: palette.vermilion }]}>
            {stats.active}
          </Text>
          <Text style={styles.summaryLbl}>LIVE</Text>
        </View>
        <View style={styles.summaryRule} />
        <View style={styles.summaryCol}>
          <Text style={[styles.summaryVal, { color: palette.emerald }]}>
            ₹{stats.refunded}
          </Text>
          <Text style={styles.summaryLbl}>REFUNDED</Text>
        </View>
        <View style={styles.summaryRule} />
        <View style={styles.summaryCol}>
          <Text style={styles.summaryVal}>{stats.skipped}</Text>
          <Text style={styles.summaryLbl}>SKIPPED</Text>
        </View>
      </View>

      {/* Minimal Underline Filter Tabs */}
      <View style={styles.tabRow}>
        {FILTERS.map((f) => {
          const on = filter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              style={styles.tabItem}
              activeOpacity={0.75}
              onPress={() => setFilter(f.key)}
            >
              <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{f.label}</Text>
              <View style={[styles.tabUnderline, on && styles.tabUnderlineOn]} />
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 6 }}>
          <SkeletonList count={4} showThumb />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, paddingTop: 6 }}
          showsVerticalScrollIndicator={false}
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
              <Text style={styles.emptyTitle}>
                {filter === 'active' ? 'No active passes right now' : 'No visits yet'}
              </Text>
              <Text style={styles.emptySub}>
                Book a slot from Discover to track your turn live and get instant refunds on check-in.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const createStyles = (p) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: p.bg, paddingTop: SAFE_TOP },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingBottom: 14,
    },
    title: { color: p.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.7 },
    subtitle: { color: p.muted, fontSize: 13, marginTop: 2 },
    themeBtn: {
      width: 36,
      height: 36,
      borderRadius: 999,
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },

    /* Open hairline summary strip */
    summaryStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 20,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: p.border,
    },
    summaryCol: { flex: 1, alignItems: 'center' },
    summaryVal: { color: p.text, fontSize: 21, fontWeight: '900', letterSpacing: -0.4 },
    summaryLbl: { color: p.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 3 },
    summaryRule: { width: 1, height: 28, backgroundColor: p.border },

    /* Minimal underline tabs */
    tabRow: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
      gap: 22,
      marginTop: 4,
    },
    tabItem: { paddingTop: 12 },
    tabLabel: { color: p.muted, fontSize: 13.5, fontWeight: '700', paddingBottom: 10 },
    tabLabelOn: { color: p.text, fontWeight: '800' },
    tabUnderline: { height: 2.5, borderRadius: 99, backgroundColor: 'transparent' },
    tabUnderlineOn: { backgroundColor: p.vermilion },

    /* Active live ticket */
    liveTicket: {
      flexDirection: 'row',
      backgroundColor: p.vermilionSoft,
      borderRadius: 16,
      overflow: 'hidden',
      marginTop: 12,
      marginBottom: 8,
    },
    liveAccent: { width: 4.5, backgroundColor: p.vermilion },
    liveInner: { flex: 1, padding: 14 },
    liveTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    liveThumb: { width: 42, height: 42, borderRadius: 10 },
    liveEyebrow: { color: p.vermilion, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.9 },
    liveShop: { color: p.text, fontSize: 15.5, fontWeight: '800', marginTop: 1 },
    liveToken: { color: p.vermilion, fontSize: 28, fontWeight: '900', letterSpacing: -1 },
    liveDivider: {
      borderBottomWidth: 1,
      borderStyle: 'dashed',
      borderBottomColor: p.vermilionBorder,
      marginVertical: 11,
    },
    liveFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    liveMeta: { color: p.textSecondary, fontSize: 12, fontWeight: '600' },
    liveAction: { color: p.vermilion, fontSize: 12.5, fontWeight: '800' },

    /* Open hairline history row */
    historyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      paddingVertical: 15,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    thumbBox: { width: 48, height: 48, position: 'relative' },
    rowThumb: { width: 48, height: 48, borderRadius: 12 },
    numBadge: {
      position: 'absolute',
      bottom: -4,
      right: -5,
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.borderStrong,
      borderRadius: 6,
      paddingHorizontal: 5,
      paddingVertical: 1,
    },
    numBadgeText: { color: p.text, fontSize: 9.5, fontWeight: '900' },
    rowCenter: { flex: 1, gap: 3 },
    rowShop: { color: p.text, fontSize: 15, fontWeight: '800', letterSpacing: -0.2 },
    rowWhen: { color: p.muted, fontSize: 12, fontWeight: '500' },
    rowRight: { alignItems: 'flex-end', gap: 3 },
    rowAmount: { fontSize: 15, fontWeight: '900', letterSpacing: -0.3 },
    statusInline: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    statusDot: { width: 6, height: 6, borderRadius: 99 },
    statusText: { fontSize: 11, fontWeight: '700' },

    emptyBox: { paddingVertical: 56, alignItems: 'center', paddingHorizontal: 18 },
    emptyTitle: { color: p.text, fontSize: 16, fontWeight: '800' },
    emptySub: {
      color: p.muted,
      fontSize: 13,
      textAlign: 'center',
      marginTop: 6,
      lineHeight: 20,
    },
  });
