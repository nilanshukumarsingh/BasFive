import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api';
import { colors, SAFE_TOP } from '../theme';

const PREFS_KEY = 'basfive_notify_prefs';

export default function ProfileScreen({ user, onUserUpdate, onLogout }) {
  const [syncing, setSyncing] = useState(false);
  const [prefs, setPrefs] = useState({
    turnAhead: true,
    graceWarn: true,
    refundReceipt: true,
  });

  useEffect(() => {
    AsyncStorage.getItem(PREFS_KEY).then((raw) => {
      if (raw) {
        try {
          setPrefs(JSON.parse(raw));
        } catch {
          // Ignore malformed cache
        }
      }
    });
  }, []);

  const togglePref = (key) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const refreshProfile = useCallback(async () => {
    setSyncing(true);
    try {
      const { data } = await api.get('/api/auth/me');
      if (data.user) {
        onUserUpdate(data.user);
      }
    } catch (err) {
      console.warn('Could not sync profile:', err.message);
    } finally {
      setSyncing(false);
    }
  }, [onUserUpdate]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const initials = (user.name || 'B5')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 32 }}>
      <Text style={styles.heading}>Profile &amp; Wallet</Text>

      {/* Account Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{user.name}</Text>
          <Text style={styles.email}>{user.email}</Text>
        </View>
        <View style={styles.rolePill}>
          <Text style={styles.roleText}>{user.role}</Text>
        </View>
      </View>

      {/* Wallet Card */}
      <View style={styles.walletCard}>
        <View style={styles.walletTop}>
          <Text style={styles.walletLabel}>BASFIVE WALLET BALANCE</Text>
          {syncing ? (
            <ActivityIndicator size="small" color={colors.vermilion} />
          ) : (
            <TouchableOpacity onPress={refreshProfile}>
              <Text style={styles.syncLink}>Refresh</Text>
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.walletAmount}>
          ₹{Number(user.walletBalance).toFixed(2)}
        </Text>
        <Text style={styles.walletHint}>
          ₹20 deposits are held safely on booking and refunded instantly when you check in on time.
        </Text>
      </View>

      {/* Notification Preferences */}
      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>Queue Alerts</Text>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>1 turn before alert</Text>
            <Text style={styles.switchSub}>Ping when you reach Position #2</Text>
          </View>
          <Switch
            value={prefs.turnAhead}
            onValueChange={() => togglePref('turnAhead')}
            trackColor={{ false: '#2a2e38', true: colors.vermilion }}
            thumbColor="#fff"
          />
        </View>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Grace timer warning</Text>
            <Text style={styles.switchSub}>Remind 2 mins before auto-skip</Text>
          </View>
          <Switch
            value={prefs.graceWarn}
            onValueChange={() => togglePref('graceWarn')}
            trackColor={{ false: '#2a2e38', true: colors.vermilion }}
            thumbColor="#fff"
          />
        </View>
        <View style={[styles.switchRow, { borderBottomWidth: 0 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Instant refund receipts</Text>
            <Text style={styles.switchSub}>Show summary after check-in</Text>
          </View>
          <Switch
            value={prefs.refundReceipt}
            onValueChange={() => togglePref('refundReceipt')}
            trackColor={{ false: '#2a2e38', true: colors.vermilion }}
            thumbColor="#fff"
          />
        </View>
      </View>

      {/* Fair Queue Rules */}
      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>Fair Queue Rules</Text>
        <View style={styles.ruleRow}>
          <Text style={styles.ruleKey}>Token Deposit</Text>
          <Text style={styles.ruleVal}>₹20 (Refundable)</Text>
        </View>
        <View style={styles.ruleRow}>
          <Text style={styles.ruleKey}>Grace Window</Text>
          <Text style={styles.ruleVal}>5 Minutes</Text>
        </View>
        <View style={styles.ruleRow}>
          <Text style={styles.ruleKey}>Active Limit</Text>
          <Text style={styles.ruleVal}>1 Token / Shop</Text>
        </View>
        <View style={[styles.ruleRow, { borderBottomWidth: 0 }]}>
          <Text style={styles.ruleKey}>No-Show Policy</Text>
          <Text style={styles.ruleVal}>Auto-Skip</Text>
        </View>
      </View>

      <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.85} onPress={onLogout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 18, paddingTop: SAFE_TOP },
  heading: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5, marginBottom: 16 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.vermilionSoft,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.vermilion, fontSize: 16, fontWeight: '800' },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  email: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  rolePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  roleText: { color: colors.textSecondary, fontSize: 10, fontWeight: '800' },
  walletCard: {
    backgroundColor: '#171516',
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    borderRadius: 18,
    padding: 20,
    marginBottom: 14,
  },
  walletTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  walletLabel: { color: colors.vermilion, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9 },
  syncLink: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  walletAmount: { color: colors.text, fontSize: 38, fontWeight: '800', letterSpacing: -1.2, marginVertical: 8 },
  walletHint: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
  infoCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  infoTitle: { color: colors.text, fontSize: 15, fontWeight: '700', marginBottom: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  switchTitle: { color: colors.text, fontSize: 13.5, fontWeight: '600' },
  switchSub: { color: colors.muted, fontSize: 11.5, marginTop: 1 },
  ruleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  ruleKey: { color: colors.muted, fontSize: 13 },
  ruleVal: { color: colors.text, fontSize: 13, fontWeight: '700' },
  logoutBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    marginTop: 4,
  },
  logoutText: { color: colors.danger, fontSize: 14.5, fontWeight: '700' },
});
