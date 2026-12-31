import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api';
import { useAppTheme } from '../context/ThemeContext';
import { getGeminiKey } from '../utils/aiKeyStore';
import { SAFE_TOP } from '../theme';

const QUICK_TOPUP = [50, 100, 200, 500];

export default function ProfileScreen({ user, onUserUpdate, onOpenSettings, onOpenSupport, onLogout }) {
  const { mode, palette, toggleTheme } = useAppTheme();
  const colors = palette;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [syncing, setSyncing] = useState(false);
  const [ledger, setLedger] = useState([]);
  const [topupAmount, setTopupAmount] = useState('100');
  const [toppingUp, setToppingUp] = useState(false);
  const [walletMsg, setWalletMsg] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoMsg, setPhotoMsg] = useState('');

  const loadData = useCallback(async () => {
    setSyncing(true);
    try {
      const [meRes, ledgerRes] = await Promise.all([
        api.get('/api/auth/me'),
        api.get('/api/tokens/ledger'),
      ]);
      if (meRes.data.user) onUserUpdate(meRes.data.user);
      setLedger(ledgerRes.data.transactions || []);
    } catch {
      // Ignore transient errors
    } finally {
      setSyncing(false);
    }
  }, [onUserUpdate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTopUp = async (customAmt) => {
    const amt = Number(customAmt ?? topupAmount);
    if (!Number.isFinite(amt) || amt < 10 || amt > 5000) {
      setWalletMsg('Enter an amount between ₹10 and ₹5,000.');
      return;
    }
    setToppingUp(true);
    setWalletMsg('');
    try {
      const { data } = await api.post(
        '/api/tokens/wallet/topup',
        { amount: amt },
        { headers: { 'Idempotency-Key': `topup-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` } }
      );
      onUserUpdate({ ...user, walletBalance: data.walletBalance });
      setWalletMsg(data.message);
      await loadData();
    } catch (err) {
      setWalletMsg(err.response?.data?.error || 'Top-up failed.');
    } finally {
      setToppingUp(false);
    }
  };

  const uploadBase64Photo = async (asset) => {
    if (!asset?.base64) return;
    setUploadingPhoto(true);
    setPhotoMsg('');
    try {
      const mime = asset.mimeType || 'image/jpeg';
      const dataUrl = `data:${mime};base64,${asset.base64}`;
      const { key: userKey } = await getGeminiKey();
      const headers = userKey ? { 'X-Gemini-Key': userKey } : {};
      const { data } = await api.post('/api/auth/avatar', { imageDataUrl: dataUrl }, { headers });
      if (data.user) onUserUpdate(data.user);
      setPhotoMsg(data.message);
    } catch (err) {
      setPhotoMsg(err.response?.data?.error || 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const takeSelfie = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setPhotoMsg('Camera permission denied.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.35,
      base64: true,
      cameraType: ImagePicker.CameraType.front,
    });
    if (!res.canceled && res.assets?.[0]) await uploadBase64Photo(res.assets[0]);
  };

  const pickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setPhotoMsg('Gallery permission denied.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.35,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]) await uploadBase64Photo(res.assets[0]);
  };

  const initials = (user.name || 'B5')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <View style={styles.root}>
      {/* Fixed Clean Header with dedicated Settings button */}
      <View style={styles.topBar}>
        <Text style={styles.heading}>Profile</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity style={styles.settingsBtn} onPress={toggleTheme}>
            <Text style={{ fontSize: 13.5 }}>{mode === 'dark' ? '☀' : '☾'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.settingsBtn} onPress={onOpenSettings}>
            <Text style={styles.settingsText}>Settings</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
            <Text style={styles.logoutText}>Out</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: 30 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Identity Section */}
        <View style={styles.identitySection}>
          {user.avatarUrl ? (
            <Image source={{ uri: user.avatarUrl }} style={styles.avatarImg} />
          ) : (
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text style={styles.name}>{user.name}</Text>
              {user.avatarVerified ? (
                <Text style={styles.verifiedTag}>✓ Verified</Text>
              ) : null}
            </View>
            <Text style={styles.sub}>{user.email}</Text>
            {user.phone ? <Text style={styles.sub}>{user.phone}</Text> : null}
          </View>
        </View>

        <View style={styles.photoActions}>
          <TouchableOpacity style={styles.linkBtn} disabled={uploadingPhoto} onPress={takeSelfie}>
            <Text style={styles.linkBtnText}>Take selfie</Text>
          </TouchableOpacity>
          <Text style={styles.dotSep}>·</Text>
          <TouchableOpacity style={styles.linkBtn} disabled={uploadingPhoto} onPress={pickGallery}>
            <Text style={styles.linkBtnText}>Upload photo</Text>
          </TouchableOpacity>
        </View>
        {uploadingPhoto ? <ActivityIndicator color={colors.vermilion} style={{ marginBottom: 8 }} /> : null}
        {photoMsg ? <Text style={styles.okMsg}>{photoMsg}</Text> : null}

        {/* Open Hero Stats Strip (Visits · Time Saved · Refunds) */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, marginTop: 4 }}>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: colors.text, fontSize: 20, fontWeight: '900' }}>
              {ledger.filter((tx) => tx.type === 'REFUND').length}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 9.5, fontWeight: '800', letterSpacing: 1, marginTop: 2 }}>
              VISITS
            </Text>
          </View>
          <View style={{ width: 1, height: 28, backgroundColor: colors.border }} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: colors.vermilion, fontSize: 20, fontWeight: '900' }}>
              {ledger.filter((tx) => tx.type === 'REFUND').length * 15}m
            </Text>
            <Text style={{ color: colors.muted, fontSize: 9.5, fontWeight: '800', letterSpacing: 1, marginTop: 2 }}>
              TIME SAVED
            </Text>
          </View>
          <View style={{ width: 1, height: 28, backgroundColor: colors.border }} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: colors.emerald, fontSize: 20, fontWeight: '900' }}>
              ₹{ledger.filter((tx) => tx.type === 'REFUND').reduce((s, tx) => s + Number(tx.amount || 0), 0)}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 9.5, fontWeight: '800', letterSpacing: 1, marginTop: 2 }}>
              REFUNDED
            </Text>
          </View>
        </View>

        {/* Quick Links (Help & Support + Preferences) */}
        {onOpenSupport ? (
          <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <TouchableOpacity
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 15 }}
              activeOpacity={0.75}
              onPress={onOpenSupport}
            >
              <View>
                <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '700' }}>Help &amp; Support</Text>
                <Text style={{ color: colors.muted, fontSize: 12, marginTop: 1 }}>FAQs, refunds &amp; report an issue</Text>
              </View>
              <Text style={{ color: colors.vermilion, fontSize: 16, fontWeight: '800' }}>→</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Wallet & Custom Money Top-Up */}
        <View style={styles.section}>
          <View style={styles.secHead}>
            <Text style={styles.microLabel}>BASFIVE DEMO WALLET</Text>
            {syncing ? (
              <ActivityIndicator size="small" color={colors.vermilion} />
            ) : (
              <TouchableOpacity onPress={loadData}>
                <Text style={styles.refreshLink}>Refresh</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.balanceBig}>₹{Number(user.walletBalance).toFixed(2)}</Text>
          <Text style={styles.walletSub}>
            Mock wallet ledger (zero real money). Each vendor sets their own refundable hold.
          </Text>

          {/* Quick preset chips */}
          <View style={styles.quickRow}>
            {QUICK_TOPUP.map((amt) => (
              <TouchableOpacity
                key={amt}
                style={styles.quickChip}
                disabled={toppingUp}
                onPress={() => handleTopUp(amt)}
              >
                <Text style={styles.quickText}>+₹{amt}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Custom amount input */}
          <View style={styles.customRow}>
            <TextInput
              style={styles.customInput}
              value={topupAmount}
              onChangeText={setTopupAmount}
              keyboardType="numeric"
              placeholder="Custom ₹10–5000"
              placeholderTextColor={colors.muted}
            />
            <TouchableOpacity
              style={styles.addMoneyBtn}
              disabled={toppingUp}
              onPress={() => handleTopUp()}
            >
              {toppingUp ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.addMoneyText}>Add Money</Text>
              )}
            </TouchableOpacity>
          </View>
          {walletMsg ? <Text style={styles.okMsg}>{walletMsg}</Text> : null}
        </View>

        {/* Wallet Ledger */}
        <View style={[styles.section, { borderBottomWidth: 0 }]}>
          <Text style={styles.secTitle}>Wallet Ledger</Text>
          {ledger.length === 0 ? (
            <Text style={styles.emptyText}>No transactions yet.</Text>
          ) : (
            ledger.slice(0, 8).map((tx, idx) => {
              const isCredit = tx.type === 'REFUND' || tx.type === 'TOP_UP';
              return (
                <View
                  key={tx.id}
                  style={[
                    styles.ledgerRow,
                    idx === Math.min(ledger.length, 8) - 1 && { borderBottomWidth: 0 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ledgerTitle}>
                      {tx.type === 'REFUND'
                        ? 'Deposit Refund'
                        : tx.type === 'TOP_UP'
                        ? 'Wallet Top-Up'
                        : tx.type === 'NO_SHOW_PENALTY'
                        ? 'No-Show Penalty'
                        : 'Token Deposit Hold'}
                    </Text>
                    <Text style={styles.ledgerMeta}>
                      {tx.shopName}
                      {tx.tokenNumber ? ` · #${tx.tokenNumber}` : ''}
                    </Text>
                  </View>
                  <Text
                    style={{
                      color: isCredit ? colors.emerald : colors.vermilion,
                      fontSize: 14,
                      fontWeight: '800',
                    }}
                  >
                    {isCredit ? '+' : '−'}₹{tx.amount}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: SAFE_TOP },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  heading: { color: colors.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  settingsBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  settingsText: { color: colors.text, fontSize: 12.5, fontWeight: '700' },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  logoutText: { color: colors.danger, fontSize: 12.5, fontWeight: '800' },
  scroll: { flex: 1, paddingHorizontal: 20 },
  identitySection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingTop: 20,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: colors.vermilionSoft,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: 60, height: 60, borderRadius: 18 },
  avatarText: { color: colors.vermilion, fontSize: 20, fontWeight: '900' },
  name: { color: colors.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  verifiedTag: { color: colors.emerald, fontSize: 11.5, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 13, marginTop: 1 },
  photoActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    paddingBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  linkBtnText: { color: colors.vermilion, fontSize: 13, fontWeight: '700' },
  dotSep: { color: colors.muted },
  section: {
    paddingVertical: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  secHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  microLabel: { color: colors.vermilion, fontSize: 10.5, fontWeight: '800', letterSpacing: 1 },
  refreshLink: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  balanceBig: { color: colors.text, fontSize: 40, fontWeight: '900', letterSpacing: -1.5, marginVertical: 4 },
  walletSub: { color: colors.muted, fontSize: 12.5, lineHeight: 18, marginBottom: 14 },
  quickRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  quickChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  quickText: { color: colors.emerald, fontSize: 12.5, fontWeight: '800' },
  customRow: { flexDirection: 'row', gap: 8 },
  customInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  addMoneyBtn: {
    backgroundColor: colors.vermilion,
    borderRadius: 10,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  addMoneyText: { color: '#fff', fontSize: 13.5, fontWeight: '800' },
  okMsg: { color: colors.emerald, fontSize: 12.5, fontWeight: '600', marginTop: 8 },
  secTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 8 },
  emptyText: { color: colors.muted, fontSize: 13 },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  ledgerTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
  ledgerMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
});
