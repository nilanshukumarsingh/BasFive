import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../api';
import { SkeletonList } from '../components/Skeleton';
import { useAppTheme } from '../context/ThemeContext';
import { SAFE_TOP } from '../theme';

const TYPE_INFO = {
  REFUND: { title: 'Deposit refunded', sign: '+', tone: 'emerald', group: 'refund' },
  TOP_UP: { title: 'Wallet top-up', sign: '+', tone: 'emerald', group: 'topup' },
  NO_SHOW_PENALTY: { title: 'No-show penalty', sign: '−', tone: 'danger', group: 'hold' },
  DEPOSIT_HOLD: { title: 'Token hold placed', sign: '−', tone: 'vermilion', group: 'hold' },
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'refund', label: 'Refunds' },
  { key: 'hold', label: 'Holds' },
  { key: 'topup', label: 'Top-ups' },
];

function getDayLabel(iso) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return 'TODAY';
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (sameDay(d, yest)) return 'YESTERDAY';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function ActivityScreen({ activeTokens = [] }) {
  const { mode, palette, toggleTheme } = useAppTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [ledger, setLedger] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/tokens/ledger');
      setLedger(data.transactions || []);
    } catch {
      // Ignore transient errors
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => {
    let credits = 0;
    let debits = 0;
    for (const tx of ledger) {
      const amt = Number(tx.amount || 0);
      if (tx.type === 'REFUND' || tx.type === 'TOP_UP') credits += amt;
      else debits += amt;
    }
    return { credits, debits, net: credits - debits };
  }, [ledger]);

  const grouped = useMemo(() => {
    const filtered =
      filter === 'all'
        ? ledger
        : ledger.filter((tx) => (TYPE_INFO[tx.type]?.group || 'hold') === filter);
    const map = new Map();
    for (const tx of filtered) {
      const key = getDayLabel(tx.createdAt);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(tx);
    }
    return Array.from(map.entries());
  }, [ledger, filter]);

  return (
    <View style={styles.root}>
      {/* Clean Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Activity</Text>
          <Text style={styles.subtitle}>Money flow, holds &amp; live turns</Text>
        </View>
        <TouchableOpacity
          style={styles.themeBtn}
          onPress={toggleTheme}
          accessibilityLabel="Toggle light or dark mode"
        >
          <Text style={{ fontSize: 15 }}>{mode === 'dark' ? '☀' : '☾'}</Text>
        </TouchableOpacity>
      </View>

      {/* Open Money-Flow Summary Band */}
      <View style={styles.flowStrip}>
        <View style={{ flex: 1.2 }}>
          <Text style={styles.flowLbl}>NET FLOW</Text>
          <Text
            style={[
              styles.flowNet,
              { color: totals.net >= 0 ? palette.emerald : palette.vermilion },
            ]}
          >
            {totals.net >= 0 ? '+' : '−'}₹{Math.abs(totals.net)}
          </Text>
        </View>
        <View style={styles.flowRule} />
        <View style={styles.flowSide}>
          <Text style={styles.flowLbl}>CREDITS</Text>
          <Text style={[styles.flowSubVal, { color: palette.emerald }]}>+₹{totals.credits}</Text>
        </View>
        <View style={styles.flowRule} />
        <View style={styles.flowSide}>
          <Text style={styles.flowLbl}>HOLDS</Text>
          <Text style={[styles.flowSubVal, { color: palette.vermilion }]}>−₹{totals.debits}</Text>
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

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: 32, paddingTop: 14 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={palette.vermilion}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }
      >
        {/* Live Queue Pulse Strip (only when user has active token) */}
        {activeTokens.length > 0 ? (
          <View style={styles.liveBand}>
            {activeTokens.map((t) => (
              <View key={t.id} style={styles.liveItem}>
                <View style={styles.liveDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.liveTitle}>
                    Token #{t.tokenNumber} · {t.status}
                  </Text>
                  <Text style={styles.liveMeta}>
                    {t.shopName} · Pos #{t.position} · ~{t.estimatedWaitMins}m wait
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* Day-Grouped Vertical Timeline */}
        {loading ? (
          <SkeletonList count={5} showThumb={false} />
        ) : grouped.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Nothing here yet</Text>
            <Text style={styles.emptySub}>
              Deposits, instant refunds, and wallet top-ups will appear on your timeline automatically.
            </Text>
          </View>
        ) : (
          grouped.map(([day, items]) => (
            <View key={day} style={styles.daySection}>
              <Text style={styles.dayHeader}>{day}</Text>
              {items.map((tx, idx) => {
                const info = TYPE_INFO[tx.type] || TYPE_INFO.DEPOSIT_HOLD;
                const amtColor = palette[info.tone] || palette.text;
                const isLast = idx === items.length - 1;
                return (
                  <View key={tx.id} style={styles.tlRow}>
                    {/* Timeline Rail */}
                    <View style={styles.railCol}>
                      <View style={[styles.railDot, { backgroundColor: amtColor }]} />
                      {!isLast ? <View style={styles.railLine} /> : null}
                    </View>

                    {/* Content */}
                    <View style={[styles.tlContent, !isLast && styles.tlDivider]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={styles.rowTitle}>{info.title}</Text>
                        <Text style={styles.rowSub} numberOfLines={1}>
                          {tx.shopName}
                          {tx.tokenNumber ? ` · #${tx.tokenNumber}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[styles.amount, { color: amtColor }]}>
                          {info.sign}₹{tx.amount}
                        </Text>
                        <Text style={styles.timeText}>{formatTime(tx.createdAt)}</Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          ))
        )}
      </ScrollView>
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

    /* Open money-flow summary strip */
    flowStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 20,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: p.border,
    },
    flowLbl: { color: p.muted, fontSize: 9.5, fontWeight: '800', letterSpacing: 1 },
    flowNet: { fontSize: 24, fontWeight: '900', letterSpacing: -0.6, marginTop: 2 },
    flowRule: { width: 1, height: 30, backgroundColor: p.border, marginHorizontal: 14 },
    flowSide: { flex: 1, alignItems: 'flex-start' },
    flowSubVal: { fontSize: 16, fontWeight: '800', marginTop: 4 },

    /* Minimal underline tabs */
    tabRow: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
      gap: 20,
      marginTop: 4,
    },
    tabItem: { paddingTop: 12 },
    tabLabel: { color: p.muted, fontSize: 13, fontWeight: '700', paddingBottom: 10 },
    tabLabelOn: { color: p.text, fontWeight: '800' },
    tabUnderline: { height: 2.5, borderRadius: 99, backgroundColor: 'transparent' },
    tabUnderlineOn: { backgroundColor: p.vermilion },

    scroll: { flex: 1, paddingHorizontal: 20 },

    liveBand: {
      backgroundColor: p.vermilionSoft,
      borderLeftWidth: 3,
      borderLeftColor: p.vermilion,
      borderRadius: 10,
      padding: 12,
      marginBottom: 18,
      gap: 8,
    },
    liveItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    liveDot: { width: 8, height: 8, borderRadius: 99, backgroundColor: p.vermilion },
    liveTitle: { color: p.text, fontSize: 13.5, fontWeight: '800' },
    liveMeta: { color: p.textSecondary, fontSize: 12, marginTop: 1 },

    /* Day-grouped timeline */
    daySection: { marginBottom: 18 },
    dayHeader: {
      color: p.muted,
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 1.2,
      marginBottom: 8,
    },
    tlRow: { flexDirection: 'row', alignItems: 'stretch' },
    railCol: { width: 22, alignItems: 'center' },
    railDot: { width: 9, height: 9, borderRadius: 99, marginTop: 18 },
    railLine: { width: 1.5, flex: 1, backgroundColor: p.border, marginTop: 4 },
    tlContent: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 13,
    },
    tlDivider: {
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    rowTitle: { color: p.text, fontSize: 14.5, fontWeight: '700' },
    rowSub: { color: p.muted, fontSize: 12, marginTop: 2 },
    amount: { fontSize: 14.5, fontWeight: '900', letterSpacing: -0.2 },
    timeText: { color: p.muted, fontSize: 11, marginTop: 2 },

    emptyBox: { paddingVertical: 50, alignItems: 'center', paddingHorizontal: 18 },
    emptyTitle: { color: p.text, fontSize: 16, fontWeight: '800' },
    emptySub: {
      color: p.muted,
      fontSize: 13,
      textAlign: 'center',
      marginTop: 6,
      lineHeight: 20,
    },
  });
