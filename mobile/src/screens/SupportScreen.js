import React, { useMemo, useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { notifySuccess, tapLight } from '../utils/haptics';
import { SAFE_BOTTOM, SAFE_TOP } from '../theme';

const FAQS = [
  {
    q: 'When do I get my token deposit back?',
    a: 'Your ₹20–₹50 hold is refunded immediately to your BasFive wallet the moment the shop scans your QR pass or checks you in at the counter.',
  },
  {
    q: 'What happens if I am running late?',
    a: 'Once your token is CALLED, a 5-minute grace window starts. You can tap "I’m running 3 mins late" once per token to extend your timer to 8 minutes before auto-skip.',
  },
  {
    q: 'How does QR check-in work?',
    a: 'Open your active token pass to show the signed QR code. The shop scans or pastes it to verify your arrival, cancel the skip timer, and refund your hold instantly.',
  },
  {
    q: 'How do wallet top-ups work?',
    a: 'Go to Profile → Wallet and tap a quick chip or enter any custom amount from ₹10 to ₹5,000. In demo mode, credits appear immediately in your ledger.',
  },
  {
    q: 'Is my Gemini API key safe?',
    a: 'Yes. Your key stays only on your phone (session RAM or encrypted SecureStore). It is never written to PostgreSQL or Git, and you can terminate it anytime in Settings.',
  },
];

const TOPICS = ['Deposit / Refund', 'Queue Delay', 'QR Pass', 'Bug Report', 'Other'];

export default function SupportScreen({ user, onBack }) {
  const { mode, palette, toggleTheme } = useAppTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [openFaq, setOpenFaq] = useState(0);
  const [topic, setTopic] = useState(TOPICS[0]);
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = () => {
    if (!note.trim()) return;
    notifySuccess();
    setSubmitted(true);
    setNote('');
  };

  const openEmail = () => {
    tapLight();
    const subject = encodeURIComponent(`BasFive Support: ${topic}`);
    const body = encodeURIComponent(
      `Account: ${user?.email || 'Guest'}\nTopic: ${topic}\n\n${note || 'Describe your issue here...'}`
    );
    Linking.openURL(`mailto:support@basfive.app?subject=${subject}&body=${body}`).catch(() => {});
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.themeBtn} onPress={toggleTheme}>
          <Text style={{ fontSize: 15 }}>{mode === 'dark' ? '☀' : '☾'}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: SAFE_BOTTOM + 28 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Help &amp; Support</Text>
        <Text style={styles.subtitle}>
          Fast answers for deposits, grace timers, and live queues.
        </Text>

        {/* Quick Contact Strip */}
        <View style={styles.contactStrip}>
          <TouchableOpacity style={styles.contactCol} onPress={openEmail}>
            <Text style={styles.contactGlyph}>✉</Text>
            <Text style={styles.contactLbl}>Email Us</Text>
            <Text style={styles.contactSub}>support@basfive.app</Text>
          </TouchableOpacity>
          <View style={styles.contactRule} />
          <View style={styles.contactCol}>
            <Text style={styles.contactGlyph}>◎</Text>
            <Text style={styles.contactLbl}>Response</Text>
            <Text style={styles.contactSub}>Usually &lt; 2 hrs</Text>
          </View>
        </View>

        {/* FAQ Accordion */}
        <Text style={styles.groupLabel}>FREQUENT QUESTIONS</Text>
        <View style={styles.section}>
          {FAQS.map((item, idx) => {
            const expanded = openFaq === idx;
            const isLast = idx === FAQS.length - 1;
            return (
              <TouchableOpacity
                key={item.q}
                style={[styles.faqRow, isLast && { borderBottomWidth: 0 }]}
                activeOpacity={0.75}
                onPress={() => {
                  tapLight();
                  setOpenFaq(expanded ? -1 : idx);
                }}
              >
                <View style={styles.faqHead}>
                  <Text style={styles.faqQ}>{item.q}</Text>
                  <Text style={styles.faqToggle}>{expanded ? '−' : '+'}</Text>
                </View>
                {expanded ? <Text style={styles.faqA}>{item.a}</Text> : null}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Issue Reporter */}
        <Text style={styles.groupLabel}>SEND A MESSAGE</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
        >
          {TOPICS.map((t) => {
            const on = topic === t;
            return (
              <TouchableOpacity
                key={t}
                style={[styles.chip, on && styles.chipOn]}
                onPress={() => {
                  tapLight();
                  setTopic(t);
                  setSubmitted(false);
                }}
              >
                <Text style={[styles.chipText, on && { color: '#fff', fontWeight: '800' }]}>
                  {t}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <TextInput
          style={styles.textarea}
          value={note}
          onChangeText={(txt) => {
            setNote(txt);
            if (submitted) setSubmitted(false);
          }}
          placeholder="Tell us what happened (shop name, token #, time)..."
          placeholderTextColor={palette.muted}
          multiline
          textAlignVertical="top"
        />

        <TouchableOpacity
          style={[styles.primaryBtn, !note.trim() && { opacity: 0.55 }]}
          disabled={!note.trim()}
          onPress={handleSubmit}
        >
          <Text style={styles.primaryBtnText}>Submit Ticket</Text>
        </TouchableOpacity>

        {submitted ? (
          <View style={styles.okBand}>
            <Text style={styles.okTitle}>Ticket logged for {topic}</Text>
            <Text style={styles.okSub}>
              We saved your note in this session. Tap Email Us above if you also want to send it directly.
            </Text>
          </View>
        ) : null}

        <Text style={styles.footerNote}>BasFive v1.0 · Virtual Queue Platform</Text>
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
    scroll: { flex: 1, paddingHorizontal: 20 },
    title: { color: p.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.7 },
    subtitle: { color: p.muted, fontSize: 13.5, marginTop: 4, lineHeight: 20 },

    contactStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 18,
      marginBottom: 22,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: p.border,
    },
    contactCol: { flex: 1, alignItems: 'center', gap: 2 },
    contactRule: { width: 1, height: 38, backgroundColor: p.border },
    contactGlyph: { color: p.vermilion, fontSize: 18, fontWeight: '800' },
    contactLbl: { color: p.text, fontSize: 13.5, fontWeight: '800' },
    contactSub: { color: p.muted, fontSize: 11.5 },

    groupLabel: {
      color: p.muted,
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 1.2,
      marginBottom: 8,
    },
    section: {
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: p.border,
      marginBottom: 24,
    },
    faqRow: {
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    faqHead: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
    },
    faqQ: { flex: 1, color: p.text, fontSize: 14.5, fontWeight: '700', lineHeight: 20 },
    faqToggle: { color: p.vermilion, fontSize: 20, fontWeight: '700' },
    faqA: { color: p.textSecondary, fontSize: 13.5, lineHeight: 20, marginTop: 8 },

    chip: {
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: p.borderStrong,
    },
    chipOn: { backgroundColor: p.vermilion, borderColor: p.vermilion },
    chipText: { color: p.textSecondary, fontSize: 12.5, fontWeight: '600' },

    textarea: {
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.borderStrong,
      borderRadius: 12,
      minHeight: 104,
      paddingHorizontal: 14,
      paddingVertical: 12,
      color: p.text,
      fontSize: 14,
      marginBottom: 12,
    },
    primaryBtn: {
      backgroundColor: p.vermilion,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },
    primaryBtnText: { color: '#fff', fontSize: 14.5, fontWeight: '800' },
    okBand: {
      marginTop: 14,
      backgroundColor: p.emeraldSoft,
      borderLeftWidth: 3,
      borderLeftColor: p.emerald,
      borderRadius: 10,
      padding: 12,
    },
    okTitle: { color: p.emerald, fontSize: 13.5, fontWeight: '800' },
    okSub: { color: p.textSecondary, fontSize: 12.5, marginTop: 3, lineHeight: 18 },
    footerNote: { color: p.muted, fontSize: 11.5, textAlign: 'center', marginTop: 26 },
  });
