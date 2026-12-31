import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api';
import { clearGeminiKey, getGeminiKey, saveGeminiKey } from '../utils/aiKeyStore';
import { colors, SAFE_TOP } from '../theme';

const PREFS_KEY = 'basfive_notify_prefs';

export default function ProfileScreen({ user, onUserUpdate, onLogout }) {
  const [syncing, setSyncing] = useState(false);

  // Account settings state
  const [name, setName] = useState(user.name || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [emailAlerts, setEmailAlerts] = useState(
    typeof user.emailAlertsEnabled === 'boolean' ? user.emailAlertsEnabled : true
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  // Avatar / Selfie state
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoMsg, setPhotoMsg] = useState('');

  // BYO Gemini API key state
  const [geminiInput, setGeminiInput] = useState('');
  const [savedKeyMode, setSavedKeyMode] = useState('session');
  const [hasActiveKey, setHasActiveKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState('');

  // Local notification preferences
  const [ledger, setLedger] = useState([]);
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
    api
      .get('/api/tokens/ledger')
      .then(({ data }) => setLedger(data.transactions || []))
      .catch(() => {});
  }, []);

  const refreshProfile = useCallback(async () => {
    setSyncing(true);
    try {
      const { data } = await api.get('/api/auth/me');
      if (data.user) {
        onUserUpdate(data.user);
        setName(data.user.name || '');
        setPhone(data.user.phone || '');
        setEmailAlerts(
          typeof data.user.emailAlertsEnabled === 'boolean'
            ? data.user.emailAlertsEnabled
            : true
        );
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
      if (data.user) {
        onUserUpdate(data.user);
      }
      setProfileMsg('Profile saved.');
    } catch (err) {
      setProfileMsg(err.response?.data?.error || 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const uploadBase64Photo = async (asset) => {
    if (!asset?.base64) {
      setPhotoMsg('Could not read photo data.');
      return;
    }
    setUploadingPhoto(true);
    setPhotoMsg('');
    try {
      const mime = asset.mimeType || 'image/jpeg';
      const dataUrl = `data:${mime};base64,${asset.base64}`;
      const { key: userKey } = await getGeminiKey();
      const headers = userKey ? { 'X-Gemini-Key': userKey } : {};
      const { data } = await api.post('/api/auth/avatar', { imageDataUrl: dataUrl }, { headers });
      if (data.user) {
        onUserUpdate(data.user);
      }
      const note = data.verification?.note ? ` (${data.verification.note})` : '';
      setPhotoMsg(`${data.message}${note}`);
    } catch (err) {
      setPhotoMsg(err.response?.data?.error || 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const pickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setPhotoMsg('Gallery permission denied.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.35,
      base64: true,
    });
    if (!result.canceled && result.assets?.[0]) {
      await uploadBase64Photo(result.assets[0]);
    }
  };

  const takeSelfie = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setPhotoMsg('Camera permission denied.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.35,
      base64: true,
      cameraType: ImagePicker.CameraType.front,
    });
    if (!result.canceled && result.assets?.[0]) {
      await uploadBase64Photo(result.assets[0]);
    }
  };

  const removePhoto = async () => {
    setUploadingPhoto(true);
    setPhotoMsg('');
    try {
      const { data } = await api.post('/api/auth/avatar', { imageDataUrl: null });
      if (data.user) onUserUpdate(data.user);
      setPhotoMsg('Photo removed.');
    } catch {
      setPhotoMsg('Could not remove photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveKey = async () => {
    const trimmed = geminiInput.trim();
    if (!trimmed) {
      await clearGeminiKey();
      setHasActiveKey(false);
      setKeyMsg('Gemini key removed.');
      return;
    }
    const res = await saveGeminiKey(trimmed, savedKeyMode);
    setHasActiveKey(Boolean(res.key));
    setKeyMsg(
      res.mode === 'device'
        ? 'Key encrypted on device. Not saved on server.'
        : 'Key saved for this session only (RAM).'
    );
  };

  const handleTerminateKey = async () => {
    await clearGeminiKey();
    setGeminiInput('');
    setHasActiveKey(false);
    setKeyMsg('Key terminated and wiped from app.');
  };

  const initials = (user.name || 'B5')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <View style={styles.screenRoot}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Always-visible Header with Sign Out shortcut */}
      <View style={styles.topHeader}>
        <Text style={styles.heading}>Profile &amp; Settings</Text>
        <TouchableOpacity style={styles.topLogoutBtn} onPress={onLogout}>
          <Text style={styles.topLogoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {/* Optional Photo / Smile Selfie Card */}
      <View style={styles.profileCard}>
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
              <View style={styles.verifiedBadge}>
                <Text style={styles.verifiedText}>✓ Verified</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.email}>{user.email}</Text>
        </View>
      </View>

      {/* Photo Controls */}
      <View style={styles.photoBtnRow}>
        <TouchableOpacity
          style={styles.photoBtn}
          disabled={uploadingPhoto}
          onPress={takeSelfie}
        >
          <Text style={styles.photoBtnText}>Smile Selfie</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.photoBtn}
          disabled={uploadingPhoto}
          onPress={pickFromGallery}
        >
          <Text style={styles.photoBtnText}>Upload Photo</Text>
        </TouchableOpacity>
        {user.avatarUrl ? (
          <TouchableOpacity
            style={[styles.photoBtn, styles.photoBtnDanger]}
            disabled={uploadingPhoto}
            onPress={removePhoto}
          >
            <Text style={[styles.photoBtnText, { color: colors.danger }]}>Remove</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {uploadingPhoto ? (
        <ActivityIndicator color={colors.vermilion} style={{ marginBottom: 10 }} />
      ) : photoMsg ? (
        <Text style={styles.helperMsg}>{photoMsg}</Text>
      ) : (
        <Text style={styles.helperMuted}>
          Optional — helps vendors recognize you at the counter. Add a Gemini key below for AI human verification.
        </Text>
      )}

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
          ₹20 deposits are held safely on booking and refunded instantly when you check in.
        </Text>
      </View>

      {/* Wallet Transaction Ledger */}
      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>Wallet Ledger</Text>
        {ledger.length === 0 ? (
          <Text style={styles.switchSub}>No transactions yet. Book a token to see holds &amp; refunds here.</Text>
        ) : (
          ledger.slice(0, 6).map((tx, idx) => {
            const isRefund = tx.type === 'REFUND';
            return (
              <View
                key={tx.id}
                style={[
                  styles.switchRow,
                  idx === Math.min(ledger.length, 6) - 1 && { borderBottomWidth: 0 },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchTitle}>
                    {tx.type === 'REFUND'
                      ? 'Deposit Refund'
                      : tx.type === 'NO_SHOW_PENALTY'
                      ? 'No-Show Penalty'
                      : 'Token Deposit Hold'}
                  </Text>
                  <Text style={styles.switchSub}>
                    {tx.shopName}
                    {tx.tokenNumber ? ` · #${tx.tokenNumber}` : ''}
                  </Text>
                </View>
                <Text
                  style={{
                    color: isRefund ? colors.emerald : colors.vermilion,
                    fontSize: 13.5,
                    fontWeight: '800',
                  }}
                >
                  {isRefund ? '+' : '−'}₹{tx.amount}
                </Text>
              </View>
            );
          })
        )}
      </View>

      {/* Account Settings (Rename, Phone, Email Alerts) */}
      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>Account Settings</Text>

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
          placeholder="e.g. +91 98765 43210"
          placeholderTextColor="#64748b"
        />

        <View style={[styles.switchRow, { borderBottomWidth: 0, paddingTop: 4 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Email alerts (coming soon)</Text>
            <Text style={styles.switchSub}>Receive queue &amp; refund updates at {user.email}</Text>
          </View>
          <Switch
            value={emailAlerts}
            onValueChange={setEmailAlerts}
            trackColor={{ false: '#2a2e38', true: colors.vermilion }}
            thumbColor="#fff"
          />
        </View>

        <TouchableOpacity
          style={styles.primarySmallBtn}
          disabled={savingProfile}
          onPress={handleSaveProfile}
        >
          {savingProfile ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.primarySmallText}>Save Profile Changes</Text>
          )}
        </TouchableOpacity>
        {profileMsg ? <Text style={styles.helperMsg}>{profileMsg}</Text> : null}
      </View>

      {/* Temporary BYO Gemini API Key */}
      <View style={styles.infoCard}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <Text style={styles.infoTitle}>AI Assistant (Gemini Key)</Text>
          {hasActiveKey ? (
            <View style={styles.verifiedBadge}>
              <Text style={styles.verifiedText}>Active</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.switchSub}>
          Bring your own Gemini API key temporarily. Stored only on your phone — never saved to our database or Git.
        </Text>

        <View style={[styles.pwWrap, { marginTop: 10 }]}>
          <TextInput
            style={[styles.input, { paddingRight: 58, marginBottom: 0 }]}
            value={geminiInput}
            onChangeText={setGeminiInput}
            secureTextEntry={!showKey}
            autoCapitalize="none"
            placeholder="Paste Gemini API key (AIza...)"
            placeholderTextColor="#64748b"
          />
          <TouchableOpacity
            style={styles.pwToggle}
            onPress={() => setShowKey((s) => !s)}
          >
            <Text style={styles.pwToggleText}>{showKey ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.modeRow}>
          <TouchableOpacity
            style={[styles.modeChip, savedKeyMode === 'session' && styles.modeChipActive]}
            onPress={() => setSavedKeyMode('session')}
          >
            <Text style={[styles.modeChipText, savedKeyMode === 'session' && { color: '#fff' }]}>
              Session only (RAM)
            </Text>
          </TouchableOpacity>
          {Platform.OS !== 'web' ? (
            <TouchableOpacity
              style={[styles.modeChip, savedKeyMode === 'device' && styles.modeChipActive]}
              onPress={() => setSavedKeyMode('device')}
            >
              <Text style={[styles.modeChipText, savedKeyMode === 'device' && { color: '#fff' }]}>
                Encrypted on device
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <TouchableOpacity
            style={[styles.primarySmallBtn, { flex: 1, marginTop: 0 }]}
            onPress={handleSaveKey}
          >
            <Text style={styles.primarySmallText}>Save Key</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.terminateBtn}
            onPress={handleTerminateKey}
          >
            <Text style={styles.terminateText}>Terminate Key</Text>
          </TouchableOpacity>
        </View>
        {keyMsg ? <Text style={styles.helperMsg}>{keyMsg}</Text> : null}
      </View>

      {/* Queue Alerts */}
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

      <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.85} onPress={onLogout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: { flex: 1, backgroundColor: colors.bg, paddingTop: SAFE_TOP },
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 18 },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  heading: { color: colors.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  topLogoutBtn: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  topLogoutText: { color: colors.danger, fontSize: 12.5, fontWeight: '800' },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.vermilionSoft,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
  },
  avatarText: { color: colors.vermilion, fontSize: 17, fontWeight: '800' },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  email: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  verifiedBadge: {
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.emeraldBorder,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  verifiedText: { color: colors.emerald, fontSize: 10, fontWeight: '800' },
  photoBtnRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  photoBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  photoBtnDanger: {
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerSoft,
  },
  photoBtnText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  helperMsg: { color: colors.emerald, fontSize: 12, marginTop: 6, marginBottom: 10, fontWeight: '600' },
  helperMuted: { color: colors.muted, fontSize: 11.5, marginBottom: 12, lineHeight: 16 },
  walletCard: {
    backgroundColor: '#171516',
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },
  walletTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  walletLabel: { color: colors.vermilion, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9 },
  syncLink: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  walletAmount: { color: colors.text, fontSize: 34, fontWeight: '800', letterSpacing: -1, marginVertical: 6 },
  walletHint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  infoCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  infoTitle: { color: colors.text, fontSize: 15, fontWeight: '800', marginBottom: 8 },
  fieldLabel: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '600', marginBottom: 5 },
  input: {
    backgroundColor: colors.bg,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 10,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    marginBottom: 10,
  },
  pwWrap: { position: 'relative' },
  pwToggle: { position: 'absolute', right: 12, top: 11 },
  pwToggleText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  modeChip: {
    flex: 1,
    borderRadius: 9,
    paddingVertical: 8,
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modeChipActive: { backgroundColor: colors.vermilion, borderColor: colors.vermilion },
  modeChipText: { color: colors.muted, fontSize: 11.5, fontWeight: '700' },
  primarySmallBtn: {
    backgroundColor: colors.vermilion,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 8,
  },
  primarySmallText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  terminateBtn: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  terminateText: { color: colors.danger, fontSize: 12.5, fontWeight: '800' },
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
  switchSub: { color: colors.muted, fontSize: 11.5, marginTop: 1, lineHeight: 16 },
  logoutBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    marginTop: 4,
  },
  logoutText: { color: colors.danger, fontSize: 14.5, fontWeight: '800' },
});
