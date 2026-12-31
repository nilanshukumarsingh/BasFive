import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { tapLight } from '../utils/haptics';
import { SAFE_BOTTOM, SAFE_TOP } from '../theme';

const DOCS = {
  terms: {
    label: 'Terms',
    title: 'Terms & Conditions',
    updated: 'Last updated: December 31, 2026',
    sections: [
      {
        heading: '1. Using BasFive',
        body: 'BasFive replaces physical queues with live virtual tokens. By joining a queue, you agree to arrive at the selected shop when your token is called.',
      },
      {
        heading: '2. Refundable Deposit Hold',
        body: 'Each vendor sets a refundable token hold (e.g., ₹20–₹50). In demo mode, balances use a local mock wallet ledger with zero real-money charges.',
      },
      {
        heading: '3. 5-Minute Grace Window',
        body: 'When your token is marked CALLED, a 5-minute grace timer starts. You may extend it once by +3 minutes if you are running late. Unclaimed tokens after the timer expires are auto-skipped.',
      },
      {
        heading: '4. Fair Queue Conduct',
        body: 'Repeated spam bookings or fake check-ins may result in temporary queue restrictions so waiting lines stay fair for everyone.',
      },
    ],
  },
  privacy: {
    label: 'Privacy',
    title: 'Privacy Policy',
    updated: 'Last updated: December 31, 2026',
    sections: [
      {
        heading: '1. Data We Store',
        body: 'We store your display name, email, optional phone number, token history, and wallet ledger entries in PostgreSQL to run the queue and keep receipts accurate.',
      },
      {
        heading: '2. Location Usage',
        body: 'GPS coordinates are requested only when you tap location on Discover to calculate distance and walking time. Location is never sold or shared with third parties.',
      },
      {
        heading: '3. Optional Gemini API Key',
        body: 'If you add your own Gemini API key in Settings, it stays only on your device (session RAM or encrypted SecureStore). It is never stored in our database or source code.',
      },
      {
        heading: '4. Deleting Your Data',
        body: 'You can sign out anytime or request account and ledger deletion via Support → Email Us (support@basfive.app).',
      },
    ],
  },
  refund: {
    label: 'Refunds',
    title: 'Refund & Cancellation Policy',
    updated: 'Last updated: December 31, 2026',
    sections: [
      {
        heading: '1. Instant Check-In Refund',
        body: 'As soon as the shop verifies your QR pass or checks you in, 100% of your deposit hold returns immediately to your BasFive wallet.',
      },
      {
        heading: '2. Voluntary Cancellation',
        body: 'You can cancel any WAITING token before it is called from the shop page to receive a full CANCEL_REFUND instantly.',
      },
      {
        heading: '3. No-Show Forfeiture',
        body: 'If a CALLED token expires without check-in after the grace timer ends, the deposit is marked NO_SHOW_PENALTY to protect vendors from empty slots.',
      },
    ],
  },
};

export default function LegalScreen({ initialTab = 'terms', onBack }) {
  const { mode, palette, toggleTheme } = useAppTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [tab, setTab] = useState(DOCS[initialTab] ? initialTab : 'terms');

  const doc = DOCS[tab];

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.themeBtn} onPress={toggleTheme}>
          <Text style={{ fontSize: 15 }}>{mode === 'dark' ? '☀' : '☾'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabRow}>
        {Object.entries(DOCS).map(([key, item]) => {
          const on = tab === key;
          return (
            <TouchableOpacity
              key={key}
              style={styles.tabItem}
              onPress={() => {
                tapLight();
                setTab(key);
              }}
            >
              <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{item.label}</Text>
              <View style={[styles.tabLine, on && styles.tabLineOn]} />
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: SAFE_BOTTOM + 28, paddingTop: 18 }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>{doc.title}</Text>
        <Text style={styles.updated}>{doc.updated}</Text>

        {doc.sections.map((s) => (
          <View key={s.heading} style={styles.section}>
            <Text style={styles.heading}>{s.heading}</Text>
            <Text style={styles.body}>{s.body}</Text>
          </View>
        ))}

        <Text style={styles.footer}>BasFive v1.0 · Fair Virtual Queues</Text>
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
      paddingBottom: 10,
    },
    backBtn: { paddingVertical: 6, paddingRight: 12 },
    backText: { color: p.textSecondary, fontSize: 15, fontWeight: '700' },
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
    tabRow: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
      gap: 24,
    },
    tabItem: { paddingTop: 10 },
    tabLabel: { color: p.muted, fontSize: 13.5, fontWeight: '700', paddingBottom: 10 },
    tabLabelOn: { color: p.text, fontWeight: '800' },
    tabLine: { height: 2.5, borderRadius: 99, backgroundColor: 'transparent' },
    tabLineOn: { backgroundColor: p.vermilion },
    scroll: { flex: 1, paddingHorizontal: 20 },
    title: { color: p.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.6 },
    updated: { color: p.muted, fontSize: 12, marginTop: 4, marginBottom: 18 },
    section: {
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: p.border,
    },
    heading: { color: p.text, fontSize: 15, fontWeight: '800', marginBottom: 6 },
    body: { color: p.textSecondary, fontSize: 13.5, lineHeight: 21 },
    footer: { color: p.muted, fontSize: 11.5, textAlign: 'center', marginTop: 22 },
  });
