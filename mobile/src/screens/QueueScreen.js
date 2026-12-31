import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, generateIdempotencyKey } from '../api';
import { getGeminiKey } from '../utils/aiKeyStore';
import { colors, SAFE_TOP } from '../theme';

const QUICK_PROMPTS = [
  'Services & prices?',
  'What if I am late?',
  'How long is the wait?',
];

const STEPS = ['Booked', 'Waiting', 'Called', 'Done'];

function extractServiceChips(text = '') {
  const match = text.match(/Services:\s*([^.]+)/i);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
}

export default function QueueScreen({ shop, user, onUserUpdate, onTokensChanged, onBack }) {
  const [activeToken, setActiveToken] = useState(null);
  const [analytics, setAnalytics] = useState([]);
  const [booking, setBooking] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [countdownSecs, setCountdownSecs] = useState(0);
  const [showPolicy, setShowPolicy] = useState(false);

  // Interactive RAG chat thread
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [chat, setChat] = useState([
    {
      role: 'ai',
      text: `Hi! Ask me anything about ${shop.name} — services, pricing, timings, or late rules.`,
      source: 'Shop context ready',
    },
  ]);

  const idempotencyKeyRef = useRef(generateIdempotencyKey(shop.id));
  const serviceChips = useMemo(
    () => extractServiceChips(shop.servicesAndPolicy),
    [shop.servicesAndPolicy]
  );

  const fetchMyToken = useCallback(async () => {
    try {
      const { data } = await api.get(`/api/tokens/mine?shopId=${shop.id}`);
      const live = (data.tokens || []).find((t) =>
        ['WAITING', 'CALLED'].includes(t.status)
      );
      setActiveToken(live || null);
      if (live) {
        if (live.status === 'CALLED' && live.calledAt) {
          const grace = live.gracePeriodMs || 300000;
          const elapsed = Date.now() - new Date(live.calledAt).getTime();
          setCountdownSecs(Math.max(0, Math.ceil((grace - elapsed) / 1000)));
        } else {
          setCountdownSecs(live.estimatedWaitMins * 60);
        }
      }
    } catch (err) {
      console.warn('Could not sync token status:', err.message);
    }
  }, [shop.id]);

  useEffect(() => {
    fetchMyToken();
    api
      .get(`/api/shops/${shop.id}/analytics`)
      .then(({ data }) => setAnalytics(data.analytics || []))
      .catch(() => {});
    const poll = setInterval(fetchMyToken, 5000);
    return () => clearInterval(poll);
  }, [fetchMyToken, shop.id]);

  useEffect(() => {
    if (!activeToken) return;
    const timer = setInterval(() => {
      setCountdownSecs((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeToken]);

  const handleConfirmBook = async () => {
    setConfirmOpen(false);
    setBooking(true);
    setError('');
    setMessage('');
    try {
      const { data } = await api.post(
        '/api/tokens/book',
        { shopId: shop.id },
        { headers: { 'Idempotency-Key': idempotencyKeyRef.current } }
      );
      setMessage(data.message);
      setActiveToken(data.token);
      if (typeof data.walletBalance === 'number') {
        onUserUpdate({ ...user, walletBalance: data.walletBalance });
      }
      idempotencyKeyRef.current = generateIdempotencyKey(shop.id);
      await fetchMyToken();
      if (onTokensChanged) onTokensChanged();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not book token.');
    } finally {
      setBooking(false);
    }
  };

  const askRag = async (rawText) => {
    const q = (rawText ?? question).trim();
    if (!q || asking) return;
    setQuestion('');
    setAsking(true);
    setChat((prev) => [...prev, { role: 'user', text: q }]);
    try {
      const { key: userGeminiKey } = await getGeminiKey();
      const headers = userGeminiKey ? { 'X-Gemini-Key': userGeminiKey } : {};
      const { data } = await api.post(
        `/api/shops/${shop.id}/ask`,
        { question: q },
        { headers }
      );
      setChat((prev) => [
        ...prev,
        { role: 'ai', text: data.answer, source: data.source },
      ]);
    } catch (err) {
      setChat((prev) => [
        ...prev,
        {
          role: 'ai',
          text: err.response?.data?.error || 'Could not reach assistant right now.',
          source: 'error',
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const chartBars = useMemo(() => {
    const slice = [...analytics].slice(0, 5).reverse();
    const maxVal = Math.max(1, ...slice.map((r) => r.avgWaitMinutes));
    return slice.map((r) => ({
      ...r,
      pct: Math.max(16, Math.round((r.avgWaitMinutes / maxVal) * 100)),
      label: new Date(r.hourBucket).toLocaleTimeString([], { hour: '2-digit' }),
    }));
  }, [analytics]);

  const stepIndex = !activeToken
    ? -1
    : activeToken.status === 'WAITING'
    ? 1
    : activeToken.status === 'CALLED'
    ? 2
    : 3;

  const mins = String(Math.floor(countdownSecs / 60)).padStart(2, '0');
  const secs = String(countdownSecs % 60).padStart(2, '0');
  const projectedBalance = (Number(user.walletBalance) - Number(shop.depositAmount)).toFixed(2);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 32 }}>
        {/* Top Bar */}
        <View style={styles.topRow}>
          <TouchableOpacity onPress={onBack} style={styles.backBtn}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.walletChip}>₹{Number(user.walletBalance).toFixed(0)} wallet</Text>
        </View>

        {/* Shop Header & Ticket Card */}
        <View style={styles.card}>
          <Text style={styles.shopName}>{shop.name}</Text>
          <Text style={styles.shopMeta}>
            {shop.category} · Avg {shop.avgServiceMins} mins/slot · ₹{shop.depositAmount} refundable hold
          </Text>

          {message ? <Text style={styles.success}>{message}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {activeToken ? (
            <View
              style={[
                styles.ticketBox,
                activeToken.status === 'CALLED' && styles.ticketCalled,
              ]}
            >
              <View style={styles.ticketTop}>
                <Text style={styles.ticketLabel}>YOUR LIVE TOKEN</Text>
                <View style={styles.statusTag}>
                  <Text style={styles.statusTagText}>{activeToken.status}</Text>
                </View>
              </View>

              <View style={styles.ticketCenter}>
                <Text style={styles.ticketNumber}>#{activeToken.tokenNumber}</Text>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.timerLabel}>
                    {activeToken.status === 'CALLED' ? 'GRACE LEFT' : 'EST. WAIT'}
                  </Text>
                  <Text style={styles.timerVal}>
                    {mins}:{secs}
                  </Text>
                </View>
              </View>

              <View style={styles.stepper}>
                {STEPS.map((label, i) => {
                  const done = i <= stepIndex;
                  return (
                    <View key={label} style={styles.stepCol}>
                      <View style={[styles.stepDot, done && styles.stepDotDone]} />
                      <Text style={[styles.stepLbl, done && styles.stepLblDone]}>{label}</Text>
                    </View>
                  );
                })}
              </View>

              <View style={styles.perforation} />
              <Text style={styles.ticketFooter}>
                {activeToken.status === 'CALLED'
                  ? 'Hurry! Check in at the counter before the timer ends.'
                  : `Position #${activeToken.position} in line · ₹${shop.depositAmount} refunded on check-in.`}
              </Text>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.bookBtn}
              activeOpacity={0.9}
              disabled={booking}
              onPress={() => setConfirmOpen(true)}
            >
              {booking ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.bookBtnText}>
                  Book Token · ₹{shop.depositAmount} Refundable Hold
                </Text>
              )}
            </TouchableOpacity>
          )}

          {/* Parsed Service Menu Pills */}
          {serviceChips.length > 0 ? (
            <View style={styles.servicesWrap}>
              <Text style={styles.miniHeading}>POPULAR SERVICES</Text>
              <View style={styles.serviceChipGrid}>
                {serviceChips.map((item) => (
                  <View key={item} style={styles.servicePill}>
                    <Text style={styles.servicePillText}>{item}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Mini Peak-Hour Wait Chart */}
          {chartBars.length > 0 ? (
            <View style={styles.chartCard}>
              <Text style={styles.miniHeading}>RECENT WAIT BY HOUR</Text>
              <View style={styles.chartRow}>
                {chartBars.map((bar) => (
                  <View key={bar.hourBucket} style={styles.chartCol}>
                    <Text style={styles.chartVal}>{bar.avgWaitMinutes}m</Text>
                    <View style={[styles.chartBar, { height: `${bar.pct}%` }]} />
                    <Text style={styles.chartLbl}>{bar.label}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Collapsible Policy */}
          {shop.servicesAndPolicy ? (
            <View style={styles.policyWrap}>
              <TouchableOpacity
                style={styles.policyToggle}
                onPress={() => setShowPolicy((p) => !p)}
              >
                <Text style={styles.policyToggleText}>Full timings &amp; late policy</Text>
                <Text style={styles.policyChevron}>{showPolicy ? '▲' : '▼'}</Text>
              </TouchableOpacity>
              {showPolicy ? (
                <Text style={styles.policyBody}>{shop.servicesAndPolicy}</Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Interactive Shop AI Chat Thread */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Ask Shop AI</Text>
          <Text style={styles.sectionSub}>
            Answers grounded in this shop&rsquo;s live queue &amp; rules.
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.promptRow}
          >
            {QUICK_PROMPTS.map((prompt) => (
              <TouchableOpacity
                key={prompt}
                style={styles.promptChip}
                onPress={() => askRag(prompt)}
              >
                <Text style={styles.promptText}>{prompt}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.chatList}>
            {chat.map((msg, i) => (
              <View
                key={`${msg.role}-${i}`}
                style={[
                  styles.bubble,
                  msg.role === 'user' ? styles.userBubble : styles.aiBubble,
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    msg.role === 'user' && { color: '#fff', fontWeight: '600' },
                  ]}
                >
                  {msg.text}
                </Text>
                {msg.source ? <Text style={styles.sourceTag}>{msg.source}</Text> : null}
              </View>
            ))}
            {asking ? (
              <View style={[styles.bubble, styles.aiBubble]}>
                <ActivityIndicator size="small" color={colors.vermilion} />
              </View>
            ) : null}
          </View>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={question}
              onChangeText={setQuestion}
              placeholder="Ask a question..."
              placeholderTextColor="#64748b"
              onSubmitEditing={() => askRag()}
            />
            <TouchableOpacity
              style={styles.sendBtn}
              disabled={asking}
              onPress={() => askRag()}
            >
              <Text style={styles.sendBtnText}>Send</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* Booking Confirmation Receipt Sheet */}
      <Modal
        visible={confirmOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setConfirmOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Confirm Token Hold</Text>
            <Text style={styles.sheetSub}>{shop.name}</Text>

            <View style={styles.receiptBox}>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptKey}>Refundable Deposit</Text>
                <Text style={styles.receiptVal}>₹{Number(shop.depositAmount).toFixed(2)}</Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptKey}>Current Wallet</Text>
                <Text style={styles.receiptVal}>₹{Number(user.walletBalance).toFixed(2)}</Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={styles.receiptKey}>Balance After Hold</Text>
                <Text style={[styles.receiptVal, { color: colors.emerald }]}>
                  ₹{projectedBalance}
                </Text>
              </View>
              <View style={[styles.receiptRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.receiptKey}>Grace Timer</Text>
                <Text style={styles.receiptVal}>5:00 on call</Text>
              </View>
            </View>

            <View style={styles.idempBadge}>
              <Text style={styles.idempText}>
                Idempotency Key: {idempotencyKeyRef.current.slice(0, 22)}...
              </Text>
            </View>

            <TouchableOpacity style={styles.bookBtn} onPress={handleConfirmBook}>
              <Text style={styles.bookBtnText}>
                Confirm &amp; Hold ₹{shop.depositAmount}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setConfirmOpen(false)}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 18, paddingTop: SAFE_TOP },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  backBtn: { paddingVertical: 4 },
  backText: { color: colors.textSecondary, fontSize: 15, fontWeight: '700' },
  walletChip: {
    color: colors.emerald,
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.emeraldBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  shopName: { color: colors.text, fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  shopMeta: { color: colors.muted, fontSize: 12.5, marginTop: 3, marginBottom: 14 },
  ticketBox: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    borderRadius: 16,
    padding: 16,
  },
  ticketCalled: { backgroundColor: '#191412', borderColor: colors.vermilion },
  ticketTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ticketLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  statusTag: { backgroundColor: colors.vermilionSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  statusTagText: { color: colors.vermilion, fontSize: 10, fontWeight: '800' },
  ticketCenter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginVertical: 10 },
  ticketNumber: { color: colors.vermilion, fontSize: 48, fontWeight: '800', letterSpacing: -2 },
  timerLabel: { color: colors.muted, fontSize: 9.5, fontWeight: '700', letterSpacing: 0.8 },
  timerVal: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 2 },
  stepper: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  stepCol: { alignItems: 'center', flex: 1, gap: 5 },
  stepDot: { width: 10, height: 10, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)' },
  stepDotDone: { backgroundColor: colors.vermilion },
  stepLbl: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  stepLblDone: { color: colors.text, fontWeight: '700' },
  perforation: { borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.12)', marginVertical: 12 },
  ticketFooter: { color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 },
  bookBtn: { backgroundColor: colors.vermilion, borderRadius: 13, paddingVertical: 14, alignItems: 'center' },
  bookBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  miniHeading: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.9, marginBottom: 8 },
  servicesWrap: { marginTop: 14 },
  serviceChipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  servicePill: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  servicePillText: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '600' },
  chartCard: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chartRow: { flexDirection: 'row', alignItems: 'flex-end', height: 80, gap: 10 },
  chartCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 4 },
  chartVal: { color: colors.textSecondary, fontSize: 9.5, fontWeight: '700' },
  chartBar: { width: '100%', maxWidth: 26, borderRadius: 5, backgroundColor: colors.vermilion, minHeight: 8 },
  chartLbl: { color: colors.muted, fontSize: 9.5 },
  policyWrap: { marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  policyToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  policyToggleText: { color: colors.textSecondary, fontSize: 12.5, fontWeight: '700' },
  policyChevron: { color: colors.muted, fontSize: 11 },
  policyBody: { color: colors.muted, fontSize: 12.5, lineHeight: 19, marginTop: 8 },
  sectionTitle: { color: colors.text, fontSize: 16.5, fontWeight: '800' },
  sectionSub: { color: colors.muted, fontSize: 12, marginTop: 2, marginBottom: 10 },
  promptRow: { gap: 8, marginBottom: 12, paddingRight: 8 },
  promptChip: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  promptText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  chatList: { gap: 8, marginBottom: 12 },
  bubble: { borderRadius: 14, padding: 11, maxWidth: '90%' },
  userBubble: { backgroundColor: colors.vermilion, alignSelf: 'flex-end' },
  aiBubble: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start' },
  bubbleText: { color: colors.textSecondary, fontSize: 13.5, lineHeight: 19 },
  sourceTag: { color: colors.muted, fontSize: 10, marginTop: 4 },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: colors.bg,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 11,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  sendBtn: { backgroundColor: colors.vermilion, borderRadius: 11, paddingHorizontal: 15, paddingVertical: 11 },
  sendBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  success: { backgroundColor: colors.emeraldSoft, color: colors.emerald, padding: 10, borderRadius: 9, marginBottom: 10, fontSize: 12.5, fontWeight: '600' },
  error: { backgroundColor: colors.dangerSoft, color: '#fca5a5', padding: 10, borderRadius: 9, marginBottom: 10, fontSize: 12.5 },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    padding: 20,
    paddingBottom: 26,
  },
  sheetHandle: { width: 42, height: 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.2)', alignSelf: 'center', marginBottom: 14 },
  sheetTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  sheetSub: { color: colors.muted, fontSize: 13, marginTop: 2, marginBottom: 14 },
  receiptBox: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  receiptKey: { color: colors.muted, fontSize: 13 },
  receiptVal: { color: colors.text, fontSize: 13, fontWeight: '700' },
  idempBadge: {
    backgroundColor: colors.surface2,
    borderRadius: 8,
    padding: 8,
    marginBottom: 14,
  },
  idempText: { color: colors.muted, fontSize: 10.5, textAlign: 'center', fontWeight: '600' },
  cancelBtn: { paddingVertical: 12, alignItems: 'center', marginTop: 6 },
  cancelText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
