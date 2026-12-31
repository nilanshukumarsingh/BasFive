import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../api';
import { useAppTheme } from '../context/ThemeContext';
import { SAFE_TOP } from '../theme';

const TYPE_INFO = {
  REFUND: { title: 'Deposit Refunded', sign: '+', tone: 'emerald' },
  TOP_UP: { title: 'Wallet Top-Up', sign: '+', tone: 'emerald' },
  NO_SHOW_PENALTY: { title: 'No-Show Penalty', sign: '−', tone: 'danger' },
  DEPOSIT_HOLD: { title: 'Token Hold Placed', sign: '−', tone: 'vermilion' },
};

export default function ActivityScreen({ activeTokens = [] }) {
  const { palette } = useAppTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [ledger, setLedger] = useState([]);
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

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Activity</Text>
        <Text style={styles.subtitle}>Live updates, holds &amp; instant refunds</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: 28 }}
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
        {/* Active Queue Alerts */}
        {activeTokens.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.groupLabel}>LIVE RIGHT NOW</Text>
            {activeTokens.map((t) => (
              <View key={t.id} style={styles.liveRow}>
                <View style={styles.liveDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>
                    Token #{t.tokenNumber} · {t.status}
                  </Text>
                  <Text style={styles.rowSub}>
                    {t.shopName} · Position #{t.position} · ~{t.estimatedWaitMins}m wait
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* Wallet & Token Events */}
        <Text style={styles.groupLabel}>RECENT EVENTS</Text>
        {loading ? (
          <ActivityIndicator color={palette.vermilion} style={{ marginTop: 32 }} />
        ) : ledger.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>All quiet for now</Text>
            <Text style={styles.emptySub}>
              Bookings, refunds, and queue updates will appear here automatically.
            </Text>
          </View>
        ) : (
          ledger.map((tx, idx) => {
            const info = TYPE_INFO[tx.type] || TYPE_INFO.DEPOSIT_HOLD;
            const amtColor = palette[info.tone] || palette.text;
            const isLast = idx === ledger.length - 1;
            return (
              <View
                key={tx.id}
                style={[styles.eventRow, isLast && { borderBottomWidth: 0 }]}
              >
                <View style={[styles.eventIcon, { backgroundColor: `${amtColor}20` }]}>
                  <Text style={[styles.eventGlyph, { color: amtColor }]}>{info.sign}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{info.title}</Text>
                  <Text style={styles.rowSub}>
                    {tx.shopName}
                    {tx.tokenNumber ? ` · #${tx.tokenNumber}` : ''}
                    {' · '}
                    {new Date(tx.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
                <Text style={[styles.amount, { color: amtColor }]}>
                  {info.sign}₹{tx.amount}
                </Text>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const createStyles = (p) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: p.bg, paddingTop: SAFE_TOP },
    header: {
      paddingHorizontal: 20,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    title: { color: p.text, fontSize: 24, fontWeight: '900', letterSpacing: -0.5 },
    subtitle: { color: p.muted, fontSize: 13, marginTop: 2 },
    scroll: { flex: 1, paddingHorizontal: 20, paddingTop: 18 },
    section: { marginBottom: 20 },
    groupLabel: {
      color: p.muted,
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 1.1,
      marginBottom: 10,
    },
    liveRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: p.vermilionSoft,
      borderWidth: 1,
      borderColor: p.vermilionBorder,
      marginBottom: 8,
    },
    liveDot: { width: 8, height: 8, borderRadius: 999, backgroundColor: p.vermilion },
    eventRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    eventIcon: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    eventGlyph: { fontSize: 16, fontWeight: '900' },
    rowTitle: { color: p.text, fontSize: 14.5, fontWeight: '700' },
    rowSub: { color: p.muted, fontSize: 12, marginTop: 2 },
    amount: { fontSize: 14.5, fontWeight: '800' },
    emptyBox: { paddingVertical: 40, alignItems: 'center' },
    emptyTitle: { color: p.text, fontSize: 15.5, fontWeight: '700' },
    emptySub: { color: p.muted, fontSize: 13, textAlign: 'center', marginTop: 5, lineHeight: 19 },
  });
