import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api';
import { clearGeminiKey, getGeminiKey, saveGeminiKey } from '../utils/aiKeyStore';
import { useAppTheme } from '../context/ThemeContext';
import { SAFE_BOTTOM, SAFE_TOP } from '../theme';

const PREFS_KEY = 'basfive_notify_prefs';

export default function SettingsScreen({ user, onUserUpdate, onBack, onOpenSupport, onOpenLegal, onLogout }) {
  const { mode, palette, toggleTheme } = useAppTheme();
  const colors = palette;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [name, setName] = useState(user.name || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [emailAlerts, setEmailAlerts] = useState(
    typeof user.emailAlertsEnabled === 'boolean' ? user.emailAlertsEnabled : true
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  const [geminiInput, setGeminiInput] = useState('');
  const [savedKeyMode, setSavedKeyMode] = useState('session');
  const [hasActiveKey, setHasActiveKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState('');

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
    getGeminiKey().then(({ key, mode }) => {
      if (key) {
        setGeminiInput(key);
        setSavedKeyMode(mode);
        setHasActiveKey(true);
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

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    setProfileMsg('');
    try {
      const { data } = await api.patch('/api/auth/me', {
        name: name.trim(),
        phone: phone.trim(),
        emailAlertsEnabled: emailAlerts,
      });
      if (data.user) onUserUpdate(data.user);
      setProfileMsg('Saved successfully.');
    } catch (err) {
      setProfileMsg(err.response?.data?.error || 'Could not save settings.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveKey = async () => {
    const trimmed = geminiInput.trim();
    if (!trimmed) {
      await clearGeminiKey();
      setHasActiveKey(false);
      setKeyMsg('Key removed.');
      return;
    }
    const res = await saveGeminiKey(trimmed, savedKeyMode);
    setHasActiveKey(Boolean(res.key));
    setKeyMsg(
      res.mode === 'device'
        ? 'Encrypted on device (not saved on server).'
        : 'Saved for this session only (RAM).'
    );
  };

  const handleTerminateKey = async () => {
    await clearGeminiKey();
    setGeminiInput('');
    setHasActiveKey(false);
    setKeyMsg('Key terminated and wiped.');
  };

  return (
    <View style={styles.root}>
      {/* Fixed Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={onBack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.backBtn}
        >
          <Text style={styles.backGlyph}>←</Text>
          <Text style={styles.backLabel}>Profile</Text>
        </TouchableOpacity>
        <Text style={styles.topTitle}>Settings</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: SAFE_BOTTOM + 36 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Appearance Theme Switcher */}
        <Text style={styles.groupLabel}>APPEARANCE</Text>
        <View style={styles.section}>
          <View style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: palette.text }]}>
                {mode === 'light' ? 'Cute Light Mode' : 'Obsidian Dark Mode'}
              </Text>
              <Text style={[styles.rowSub, { color: palette.muted }]}>
                {mode === 'light'
                  ? 'Warm cream & peach aesthetic'
                  : 'Sleek high-contrast dark theme'}
              </Text>
            </View>
            <Switch
              value={mode === 'light'}
              onValueChange={toggleTheme}
              trackColor={{ false: palette.borderStrong, true: palette.vermilion }}
              thumbColor="#fff"
            />
          </View>
        </View>

        {/* Account Section */}
        <Text style={styles.groupLabel}>ACCOUNT</Text>
        <View style={styles.section}>
          <Text style={styles.fieldLabel}>Display Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            placeholderTextColor="#64748b"
          />

          <Text style={styles.fieldLabel}>Phone Number (Optional)</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="+91 98765 43210"
            placeholderTextColor="#64748b"
          />

          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Email alerts</Text>
              <Text style={styles.rowSub}>{user.email}</Text>
            </View>
            <Switch
              value={emailAlerts}
              onValueChange={setEmailAlerts}
              trackColor={{ false: colors.borderStrong, true: colors.vermilion }}
              thumbColor="#fff"
            />
          </View>

          <TouchableOpacity
            style={styles.primaryBtn}
            disabled={savingProfile}
            onPress={handleSaveProfile}
          >
            {savingProfile ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Save Account Changes</Text>
            )}
          </TouchableOpacity>
          {profileMsg ? <Text style={styles.okMsg}>{profileMsg}</Text> : null}
        </View>

        {/* AI Assistant (BYO Gemini Key) */}
        <View style={styles.groupHeadRow}>
          <Text style={styles.groupLabel}>AI ASSISTANT (GEMINI KEY)</Text>
          {hasActiveKey ? <Text style={styles.activeTag}>ACTIVE</Text> : null}
        </View>
        <View style={styles.section}>
          <Text style={styles.rowSub}>
            Stored only on your phone — never saved in PostgreSQL or Git. Terminate anytime.
          </Text>

          <View style={styles.pwWrap}>
            <TextInput
              style={[styles.input, { paddingRight: 58, marginBottom: 0 }]}
              value={geminiInput}
              onChangeText={setGeminiInput}
              secureTextEntry={!showKey}
              autoCapitalize="none"
              placeholder="Paste Gemini API key (AIza...)"
              placeholderTextColor="#64748b"
            />
            <TouchableOpacity style={styles.pwToggle} onPress={() => setShowKey((s) => !s)}>
              <Text style={styles.pwToggleText}>{showKey ? 'Hide' : 'Show'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[styles.modeBtn, savedKeyMode === 'session' && styles.modeBtnOn]}
              onPress={() => setSavedKeyMode('session')}
            >
              <Text style={[styles.modeText, savedKeyMode === 'session' && { color: '#fff' }]}>
                Session only (RAM)
              </Text>
            </TouchableOpacity>
            {Platform.OS !== 'web' ? (
              <TouchableOpacity
                style={[styles.modeBtn, savedKeyMode === 'device' && styles.modeBtnOn]}
                onPress={() => setSavedKeyMode('device')}
              >
                <Text style={[styles.modeText, savedKeyMode === 'device' && { color: '#fff' }]}>
                  Encrypted on device
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.keyBtns}>
            <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]} onPress={handleSaveKey}>
              <Text style={styles.primaryBtnText}>Save Key</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.terminateBtn} onPress={handleTerminateKey}>
              <Text style={styles.terminateText}>Terminate</Text>
            </TouchableOpacity>
          </View>
          {keyMsg ? <Text style={styles.okMsg}>{keyMsg}</Text> : null}
        </View>

        {/* Queue Alerts */}
        <Text style={styles.groupLabel}>QUEUE ALERTS</Text>
        <View style={styles.section}>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>1 turn before alert</Text>
              <Text style={styles.rowSub}>Ping when you reach Position #2</Text>
            </View>
            <Switch
              value={prefs.turnAhead}
              onValueChange={() => togglePref('turnAhead')}
              trackColor={{ false: colors.borderStrong, true: colors.vermilion }}
              thumbColor="#fff"
            />
          </View>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Grace timer warning</Text>
              <Text style={styles.rowSub}>Remind 2 mins before auto-skip</Text>
            </View>
            <Switch
              value={prefs.graceWarn}
              onValueChange={() => togglePref('graceWarn')}
              trackColor={{ false: colors.borderStrong, true: colors.vermilion }}
              thumbColor="#fff"
            />
          </View>
          <View style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Instant refund receipts</Text>
              <Text style={styles.rowSub}>Show summary after check-in</Text>
            </View>
            <Switch
              value={prefs.refundReceipt}
              onValueChange={() => togglePref('refundReceipt')}
              trackColor={{ false: colors.borderStrong, true: colors.vermilion }}
              thumbColor="#fff"
            />
          </View>
        </View>

        {/* Payment & Fair Queue Info */}
        <Text style={styles.groupLabel}>PAYMENTS &amp; RULES</Text>
        <View style={styles.section}>
          <View style={styles.ruleRow}>
            <Text style={styles.rowSub}>Payment Mode</Text>
            <Text style={styles.ruleVal}>Demo Wallet Ledger</Text>
          </View>
          <View style={styles.ruleRow}>
            <Text style={styles.rowSub}>Default Grace Timer</Text>
            <Text style={styles.ruleVal}>5 mins (+3m once)</Text>
          </View>
          <View style={[styles.ruleRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.rowSub}>Active Limit</Text>
            <Text style={styles.ruleVal}>1 token / shop</Text>
          </View>
        </View>

        {onOpenSupport ? (
          <TouchableOpacity
            style={[styles.ruleRow, { borderTopWidth: 1, borderTopColor: colors.border, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 14, marginBottom: 14 }]}
            activeOpacity={0.75}
            onPress={onOpenSupport}
          >
            <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '700' }}>Help &amp; Support</Text>
            <Text style={{ color: colors.vermilion, fontSize: 14, fontWeight: '800' }}>FAQs &amp; Contact →</Text>
          </TouchableOpacity>
        ) : null}

        {onOpenLegal ? (
          <TouchableOpacity
            style={[styles.ruleRow, { borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 14, marginBottom: 14 }]}
            activeOpacity={0.75}
            onPress={onOpenLegal}
          >
            <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '700' }}>Terms, Privacy &amp; Refunds</Text>
            <Text style={{ color: colors.vermilion, fontSize: 14, fontWeight: '800' }}>Read →</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity style={styles.signOutBtn} activeOpacity={0.85} onPress={onLogout}>
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: SAFE_TOP },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, width: 64 },
  backGlyph: { color: colors.text, fontSize: 18, lineHeight: 20, fontWeight: '700', includeFontPadding: false, marginTop: -1 },
  backLabel: { color: colors.textSecondary, fontSize: 14.5, lineHeight: 20, fontWeight: '600', includeFontPadding: false },
  topTitle: { color: colors.text, fontSize: 16.5, fontWeight: '800', letterSpacing: -0.3 },
  scroll: { flex: 1, paddingHorizontal: 20, paddingTop: 18 },
  groupHeadRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  groupLabel: {
    color: colors.muted,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: 10,
    marginTop: 6,
  },
  activeTag: { color: colors.emerald, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  section: {
    paddingBottom: 20,
    marginBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  fieldLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    marginBottom: 12,
  },
  pwWrap: { position: 'relative', marginTop: 12 },
  pwToggle: { position: 'absolute', right: 12, top: 12 },
  pwToggleText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modeBtnOn: { backgroundColor: colors.vermilion, borderColor: colors.vermilion },
  modeText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  keyBtns: { flexDirection: 'row', gap: 8, marginTop: 10 },
  primaryBtn: {
    backgroundColor: colors.vermilion,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  primaryBtnText: { color: '#fff', fontSize: 13.5, fontWeight: '800' },
  terminateBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    justifyContent: 'center',
  },
  terminateText: { color: colors.danger, fontSize: 13, fontWeight: '800' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
  rowSub: { color: colors.muted, fontSize: 12, marginTop: 2, lineHeight: 17 },
  ruleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  ruleVal: { color: colors.text, fontSize: 13, fontWeight: '700' },
  okMsg: { color: colors.emerald, fontSize: 12.5, fontWeight: '600', marginTop: 8 },
  signOutBtn: {
    marginTop: 6,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  signOutText: { color: colors.danger, fontSize: 14.5, fontWeight: '800' },
});
