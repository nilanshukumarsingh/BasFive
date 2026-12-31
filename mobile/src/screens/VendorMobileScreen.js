import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../api';
import { useAppTheme } from '../context/ThemeContext';
import { notifySuccess, notifyWarning, tapLight, tapMedium } from '../utils/haptics';
import { SAFE_BOTTOM, SAFE_TOP } from '../theme';

export default function VendorMobileScreen({ user, onLogout }) {
  const { mode, palette, toggleTheme } = useAppTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [shops, setShops] = useState([]);
  const [selectedShopId, setSelectedShopId] = useState(null);
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [counterLabel, setCounterLabel] = useState('Counter 1');
  const [busyId, setBusyId] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadShops = useCallback(async () => {
    try {
      const { data } = await api.get('/api/shops');
      const list = data.shops || [];
      setShops(list);
      setSelectedShopId((prev) => prev || list[0]?.id || null);
    } catch {
      setErrorMsg('Could not load shops.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadQueue = useCallback(async (shopId) => {
    if (!shopId) return;
    try {
      const { data } = await api.get(`/api/shops/${shopId}/queue`);
      setQueue(data.queue || []);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  useEffect(() => {
    if (!selectedShopId) return;
    loadQueue(selectedShopId);
    const id = setInterval(() => loadQueue(selectedShopId), 6000);
    return () => clearInterval(id);
  }, [selectedShopId, loadQueue]);

  const activeShop = useMemo(
    () => shops.find((s) => s.id === selectedShopId) || null,
    [shops, selectedShopId]
  );

  const callToken = async (token) => {
    tapMedium();
    setBusyId(token.id);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await api.post(`/api/tokens/${token.id}/call`, { counterLabel });
      notifySuccess();
      setStatusMsg(`Called Token #${token.tokenNumber} to ${counterLabel}`);
      await loadQueue(selectedShopId);
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Could not call token.');
    } finally {
      setBusyId(null);
    }
  };

  const checkinToken = async (token) => {
    tapMedium();
    setBusyId(token.id);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await api.post(`/api/tokens/${token.id}/checkin`);
      notifySuccess();
      setStatusMsg(`Checked in #${token.tokenNumber} & refunded ₹${activeShop?.depositAmount || 20}`);
      await loadQueue(selectedShopId);
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Check-in failed.');
    } finally {
      setBusyId(null);
    }
  };

  const verifyQr = async () => {
    if (!qrInput.trim()) return;
    tapMedium();
    setErrorMsg('');
    setStatusMsg('');
    try {
      const { data } = await api.post('/api/tokens/checkin-qr', { qrPayload: qrInput.trim() });
      notifySuccess();
      setStatusMsg(data.message || 'QR verified & deposit refunded.');
      setQrInput('');
      await loadQueue(selectedShopId);
    } catch (err) {
      notifyWarning();
      setErrorMsg(err.response?.data?.error || 'Invalid or expired QR code.');
    }
  };

  const togglePause = async (minutes) => {
    if (!selectedShopId) return;
    tapLight();
    setErrorMsg('');
    setStatusMsg('');
    try {
      await api.post(`/api/shops/${selectedShopId}/pause`, {
        minutes,
        reason: minutes > 0 ? `${minutes}-min break` : '',
      });
      setStatusMsg(minutes > 0 ? `Queue paused for ${minutes} mins.` : 'Queue resumed.');
      await loadShops();
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Could not update break mode.');
    }
  };

  const waitingCount = queue.filter((t) => t.status === 'WAITING').length;
  const calledCount = queue.filter((t) => t.status === 'CALLED').length;

  return (
    <View style={styles.root}>
      {/* Top Bar */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>VENDOR CONSOLE</Text>
          <Text style={styles.title} numberOfLines={1}>
            {user.name}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity style={styles.themeBtn} onPress={toggleTheme}>
            <Text style={{ fontSize: 15 }}>{mode === 'dark' ? '☀' : '☾'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
            <Text style={styles.logoutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Shop Picker Strip */}
      <View style={{ marginBottom: 8 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
        >
          {shops.map((s) => {
            const on = s.id === selectedShopId;
            return (
              <TouchableOpacity
                key={s.id}
                style={[styles.shopChip, on && styles.shopChipOn]}
                onPress={() => {
                  tapLight();
                  setSelectedShopId(s.id);
                }}
              >
                <Text
                  style={[styles.shopChipText, on && { color: '#fff', fontWeight: '800' }]}
                  numberOfLines={1}
                >
                  {s.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: SAFE_BOTTOM + 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={palette.vermilion}
            onRefresh={() => {
              setRefreshing(true);
              loadShops();
              loadQueue(selectedShopId);
            }}
          />
        }
      >
        {/* Summary Band */}
        <View style={styles.summaryStrip}>
          <View style={styles.sumCol}>
            <Text style={[styles.sumVal, { color: palette.vermilion }]}>{calledCount}</Text>
            <Text style={styles.sumLbl}>CALLED</Text>
          </View>
          <View style={styles.sumRule} />
          <View style={styles.sumCol}>
            <Text style={styles.sumVal}>{waitingCount}</Text>
            <Text style={styles.sumLbl}>WAITING</Text>
          </View>
          <View style={styles.sumRule} />
          <View style={styles.sumCol}>
            <Text style={[styles.sumVal, { color: palette.emerald }]}>
              ₹{activeShop?.depositAmount || 20}
            </Text>
            <Text style={styles.sumLbl}>HOLD</Text>
          </View>
        </View>

        {/* Counter & Pause Controls */}
        <View style={styles.ctrlRow}>
          {['Counter 1', 'Counter 2'].map((c) => (
            <TouchableOpacity
              key={c}
              style={[styles.ctrlChip, counterLabel === c && styles.ctrlChipOn]}
              onPress={() => {
                tapLight();
                setCounterLabel(c);
              }}
            >
              <Text
                style={[
                  styles.ctrlText,
                  counterLabel === c && { color: palette.vermilion, fontWeight: '800' },
                ]}
              >
                {c}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.pauseBtn}
            onPress={() => togglePause(activeShop?.pausedUntil ? 0 : 15)}
          >
            <Text style={styles.pauseText}>
              {activeShop?.pausedUntil ? 'Resume' : 'Pause 15m'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Verify QR Pass */}
        <View style={styles.qrRow}>
          <TextInput
            style={styles.qrInput}
            value={qrInput}
            onChangeText={setQrInput}
            placeholder="Paste customer QR payload..."
            placeholderTextColor={palette.muted}
            autoCapitalize="none"
          />
          <TouchableOpacity style={styles.qrBtn} onPress={verifyQr}>
            <Text style={styles.qrBtnText}>Verify</Text>
          </TouchableOpacity>
        </View>

        {statusMsg ? <Text style={styles.okMsg}>{statusMsg}</Text> : null}
        {errorMsg ? <Text style={styles.errMsg}>{errorMsg}</Text> : null}

        {/* Active Queue */}
        <Text style={styles.groupLabel}>LIVE QUEUE ({queue.length})</Text>
        {loading ? (
          <ActivityIndicator color={palette.vermilion} style={{ marginTop: 28 }} />
        ) : queue.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Line is clear</Text>
            <Text style={styles.emptySub}>
              New customer bookings for {activeShop?.name || 'this shop'} appear here automatically.
            </Text>
          </View>
        ) : (
          queue.map((token, idx) => {
            const isCalled = token.status === 'CALLED';
            const isLast = idx === queue.length - 1;
            const busy = busyId === token.id;
            return (
              <View
                key={token.id}
                style={[styles.qRow, isLast && { borderBottomWidth: 0 }]}
              >
                <View style={styles.qLeft}>
                  <Text style={[styles.qNum, isCalled && { color: palette.vermilion }]}>
                    #{token.tokenNumber}
                  </Text>
                  <Text style={styles.qStatus}>{token.status}</Text>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.qName}>{token.customerName || 'Customer'}</Text>
                  {token.items?.length > 0 ? (
                    <Text style={styles.qItems} numberOfLines={2}>
                      Prep: {token.items.map((it) => `${it.qty}× ${it.name}`).join(', ')}
                    </Text>
                  ) : (
                    <Text style={styles.qItems}>Standard token slot</Text>
                  )}
                </View>

                {isCalled ? (
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.checkinBtn]}
                    disabled={busy}
                    onPress={() => checkinToken(token)}
                  >
                    <Text style={styles.checkinText}>{busy ? '...' : 'Check In'}</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    disabled={busy}
                    onPress={() => callToken(token)}
                  >
                    <Text style={styles.actionText}>{busy ? '...' : 'Call Next'}</Text>
                  </TouchableOpacity>
                )}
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
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingBottom: 14,
      gap: 10,
    },
    eyebrow: { color: p.vermilion, fontSize: 10, fontWeight: '900', letterSpacing: 1.1 },
    title: { color: p.text, fontSize: 23, fontWeight: '900', letterSpacing: -0.5 },
    themeBtn: {
      width: 34,
      height: 34,
      borderRadius: 999,
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    logoutBtn: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: p.dangerSoft,
      borderWidth: 1,
      borderColor: p.dangerBorder,
    },
    logoutText: { color: p.danger, fontSize: 12, fontWeight: '800' },

    shopChip: {
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: p.borderStrong,
      maxWidth: 210,
    },
    shopChipOn: { backgroundColor: p.vermilion, borderColor: p.vermilion },
    shopChipText: { color: p.textSecondary, fontSize: 12.5, fontWeight: '600' },

    scroll: { flex: 1, paddingHorizontal: 20 },
    summaryStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 14,
      marginTop: 8,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: p.border,
    },
    sumCol: { flex: 1, alignItems: 'center' },
    sumVal: { color: p.text, fontSize: 22, fontWeight: '900' },
    sumLbl: { color: p.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 2 },
    sumRule: { width: 1, height: 28, backgroundColor: p.border },

    ctrlRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
    ctrlChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: p.borderStrong,
    },
    ctrlChipOn: { borderColor: p.vermilionBorder, backgroundColor: p.vermilionSoft },
    ctrlText: { color: p.muted, fontSize: 12, fontWeight: '700' },
    pauseBtn: {
      marginLeft: 'auto',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: p.amberSoft,
      borderWidth: 1,
      borderColor: p.amberBorder,
    },
    pauseText: { color: p.amber, fontSize: 12, fontWeight: '800' },

    qrRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
    qrInput: {
      flex: 1,
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.borderStrong,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      color: p.text,
      fontSize: 13,
    },
    qrBtn: {
      backgroundColor: p.vermilion,
      borderRadius: 10,
      paddingHorizontal: 16,
      justifyContent: 'center',
    },
    qrBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },

    okMsg: { color: p.emerald, fontSize: 12.5, fontWeight: '700', marginTop: 10 },
    errMsg: { color: p.danger, fontSize: 12.5, fontWeight: '700', marginTop: 10 },

    groupLabel: {
      color: p.muted,
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 1.2,
      marginTop: 20,
      marginBottom: 8,
    },
    qRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    qLeft: { width: 56 },
    qNum: { color: p.text, fontSize: 20, fontWeight: '900' },
    qStatus: { color: p.muted, fontSize: 9.5, fontWeight: '800', marginTop: 1 },
    qName: { color: p.text, fontSize: 14.5, fontWeight: '700' },
    qItems: { color: p.muted, fontSize: 12, marginTop: 2 },
    actionBtn: {
      backgroundColor: p.vermilion,
      borderRadius: 10,
      paddingHorizontal: 13,
      paddingVertical: 9,
    },
    actionText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
    checkinBtn: {
      backgroundColor: p.emerald,
    },
    checkinText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },

    emptyBox: { paddingVertical: 40, alignItems: 'center' },
    emptyTitle: { color: p.text, fontSize: 16, fontWeight: '800' },
    emptySub: { color: p.muted, fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  });
