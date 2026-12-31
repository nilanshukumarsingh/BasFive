import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, generateIdempotencyKey } from '../api';
import { getGeminiKey } from '../utils/aiKeyStore';
import { colors, getCategoryTag, SAFE_BOTTOM, SAFE_TOP } from '../theme';

const QUICK_PROMPTS = [
  'Services & prices?',
  'What if I am late?',
  'How long is the wait?',
];

const STEPS = ['Booked', 'Waiting', 'Called', 'Done'];

function parseServices(text = '') {
  const match = text.match(/Services:\s*([^.]+)/i);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((raw) => {
      const clean = raw.trim();
      const priceMatch = clean.match(/Rs\s*(\d+)/i);
      const minsMatch = clean.match(/(\d+)\s*mins?/i);
      const name = clean
        .replace(/Rs\s*\d+\+?/i, '')
        .replace(/\(\s*\d+\s*mins?\s*\)/i, '')
        .replace(/\(\s*quote after check\s*\)/i, '')
        .trim();
      return {
        raw: clean,
        name: name || clean,
        price: priceMatch ? Number(priceMatch[1]) : null,
        mins: minsMatch ? Number(minsMatch[1]) : null,
      };
    })
    .filter((s) => s.name)
    .slice(0, 6);
}

export default function QueueScreen({ shop, user, onUserUpdate, onTokensChanged, onBack }) {
  const [activeToken, setActiveToken] = useState(null);
  const [analytics, setAnalytics] = useState([]);
  const [selectedBarIdx, setSelectedBarIdx] = useState(null);
  const [selectedServices, setSelectedServices] = useState([]);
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
  const services = useMemo(
    () => parseServices(shop.servicesAndPolicy),
    [shop.servicesAndPolicy]
  );

  const toggleService = (name) => {
    setSelectedServices((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  };

  const selectedTotals = useMemo(() => {
    const picked = services.filter((s) => selectedServices.includes(s.name));
    const price = picked.reduce((sum, s) => sum + (s.price || 0), 0);
    const mins = picked.reduce((sum, s) => sum + (s.mins || 0), 0);
    return { count: picked.length, price, mins };
  }, [services, selectedServices]);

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
      .then(({ data }) => {
        const list = data.analytics || [];
        setAnalytics(list);
        if (list.length > 0) setSelectedBarIdx(Math.min(list.length - 1, 4));
      })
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
      pct: Math.max(14, Math.min(100, Math.round((r.avgWaitMinutes / maxVal) * 100))),
      label: new Date(r.hourBucket).toLocaleTimeString([], { hour: 'numeric' }),
    }));
  }, [analytics]);

  const activeBar =
    selectedBarIdx !== null && chartBars[selectedBarIdx]
      ? chartBars[selectedBarIdx]
      : chartBars[chartBars.length - 1] || null;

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
  const tag = getCategoryTag(shop.category);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: SAFE_BOTTOM + 78 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Navigation Row */}
        <View style={styles.topRow}>
          <TouchableOpacity onPress={onBack} style={styles.backPill} activeOpacity={0.8}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>
          <View style={styles.walletChip}>
            <Text style={styles.walletChipText}>
              ₹{Number(user.walletBalance).toFixed(0)} wallet
            </Text>
          </View>
        </View>

        {/* Shop Hero Card */}
        <View style={styles.card}>
          <View style={styles.heroRow}>
            <View style={styles.catBadge}>
              <Text style={styles.catBadgeText}>{tag}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.shopName}>{shop.name}</Text>
              <Text style={styles.shopCat}>{shop.category}</Text>
            </View>
            <View style={styles.openPill}>
              <Text style={styles.openText}>{shop.isOpen ? 'OPEN' : 'CLOSED'}</Text>
            </View>
          </View>

          {/* 3-Column Quick Glance Stats */}
          <View style={styles.glanceRow}>
            <View style={styles.glanceBox}>
              <Text style={styles.glanceVal}>{shop.waitingCount ?? 0}</Text>
              <Text style={styles.glanceLbl}>In Queue</Text>
            </View>
            <View style={styles.glanceDivider} />
            <View style={styles.glanceBox}>
              <Text style={styles.glanceVal}>{shop.avgServiceMins}m</Text>
              <Text style={styles.glanceLbl}>Avg Slot</Text>
            </View>
            <View style={styles.glanceDivider} />
            <View style={styles.glanceBox}>
              <Text style={[styles.glanceVal, { color: colors.emerald }]}>
                ₹{shop.depositAmount}
              </Text>
              <Text style={styles.glanceLbl}>Refundable</Text>
            </View>
          </View>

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
        </View>

        {/* Interactive Selectable Service Menu */}
        {services.length > 0 ? (
          <View style={styles.card}>
            <View style={styles.cardHeadRow}>
              <Text style={styles.sectionTitle}>Services</Text>
              <Text style={styles.cardHint}>Tap to estimate visit</Text>
            </View>

            <View style={styles.serviceList}>
              {services.map((svc) => {
                const active = selectedServices.includes(svc.name);
                return (
                  <TouchableOpacity
                    key={svc.raw}
                    style={[styles.serviceRow, active && styles.serviceRowActive]}
                    activeOpacity={0.82}
                    onPress={() => toggleService(svc.name)}
                  >
                    <View style={[styles.checkCircle, active && styles.checkCircleActive]}>
                      <Text style={styles.checkGlyph}>{active ? '✓' : ''}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.serviceName, active && { color: colors.text }]}>
                        {svc.name}
                      </Text>
                      {svc.mins ? (
                        <Text style={styles.serviceMins}>{svc.mins} mins</Text>
                      ) : null}
                    </View>
                    <Text style={[styles.servicePrice, active && { color: colors.vermilion }]}>
                      {svc.price !== null ? `₹${svc.price}` : 'Quote'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {selectedTotals.count > 0 ? (
              <View style={styles.estimateStrip}>
                <Text style={styles.estimateText}>
                  {selectedTotals.count} selected
                  {selectedTotals.mins > 0 ? ` · ~${selectedTotals.mins} mins` : ''}
                </Text>
                <Text style={styles.estimatePrice}>
                  Est. ₹{selectedTotals.price}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Fixed Peak-Hour Wait Chart (Zero Overlap + Interactive Tap!) */}
        {chartBars.length > 0 ? (
          <View style={styles.card}>
            <View style={styles.cardHeadRow}>
              <Text style={styles.sectionTitle}>Peak Hours</Text>
              <Text style={styles.cardHint}>Tap a bar to inspect</Text>
            </View>

            {activeBar ? (
              <View style={styles.barInspector}>
                <Text style={styles.barInspectorTime}>{activeBar.label}</Text>
                <Text style={styles.barInspectorStat}>
                  {activeBar.avgWaitMinutes}m avg wait · {activeBar.totalServed} served
                </Text>
              </View>
            ) : null}

            <View style={styles.chartStage}>
              {chartBars.map((bar, idx) => {
                const isSelected = activeBar?.hourBucket === bar.hourBucket;
                return (
                  <TouchableOpacity
                    key={bar.hourBucket}
                    style={styles.chartCol}
                    activeOpacity={0.8}
                    onPress={() => setSelectedBarIdx(idx)}
                  >
                    <Text
                      style={[
                        styles.chartVal,
                        isSelected && { color: colors.vermilion, fontWeight: '800' },
                      ]}
                    >
                      {bar.avgWaitMinutes}m
                    </Text>
                    <View style={styles.chartTrack}>
                      <View
                        style={[
                          styles.chartBar,
                          {
                            height: `${bar.pct}%`,
                            backgroundColor: isSelected
                              ? colors.vermilion
                              : 'rgba(242,101,43,0.42)',
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.chartLbl,
                        isSelected && { color: colors.text, fontWeight: '700' },
                      ]}
                    >
                      {bar.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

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
        ) : null}

        {/* Interactive Shop AI Chat Thread */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Ask Shop AI</Text>
          <Text style={styles.sectionSub}>
            Grounded in this shop&rsquo;s live queue &amp; rules.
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
              {selectedTotals.count > 0 ? (
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptKey}>Selected Services ({selectedTotals.count})</Text>
                  <Text style={styles.receiptVal}>Est. ₹{selectedTotals.price}</Text>
                </View>
              ) : null}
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
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 16, paddingTop: SAFE_TOP },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  backPill: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  backText: { color: colors.text, fontSize: 13.5, fontWeight: '700' },
  walletChip: {
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.emeraldBorder,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  walletChipText: { color: colors.emerald, fontSize: 12.5, fontWeight: '800' },

  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  catBadge: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: colors.vermilionSoft,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBadgeText: { color: colors.vermilion, fontSize: 14, fontWeight: '900' },
  shopName: { color: colors.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.4 },
  shopCat: { color: colors.muted, fontSize: 12.5, marginTop: 1 },
  openPill: {
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.emeraldBorder,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  openText: { color: colors.emerald, fontSize: 10, fontWeight: '800' },

  glanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    paddingVertical: 11,
    marginBottom: 14,
  },
  glanceBox: { flex: 1, alignItems: 'center' },
  glanceDivider: { width: 1, height: 26, backgroundColor: colors.border },
  glanceVal: { color: colors.text, fontSize: 16, fontWeight: '800' },
  glanceLbl: { color: colors.muted, fontSize: 11, marginTop: 1 },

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
  bookBtnText: { color: '#fff', fontSize: 14.5, fontWeight: '800' },

  cardHeadRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardHint: { color: colors.muted, fontSize: 11.5, fontWeight: '600' },
  sectionTitle: { color: colors.text, fontSize: 16.5, fontWeight: '800' },
  sectionSub: { color: colors.muted, fontSize: 12, marginTop: 2, marginBottom: 10 },

  serviceList: { gap: 8 },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  serviceRowActive: {
    backgroundColor: colors.vermilionSoft,
    borderColor: colors.vermilionBorder,
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleActive: {
    backgroundColor: colors.vermilion,
    borderColor: colors.vermilion,
  },
  checkGlyph: { color: '#fff', fontSize: 11, fontWeight: '900' },
  serviceName: { color: colors.textSecondary, fontSize: 13.5, fontWeight: '700' },
  serviceMins: { color: colors.muted, fontSize: 11.5, marginTop: 1 },
  servicePrice: { color: colors.text, fontSize: 14, fontWeight: '800' },
  estimateStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  estimateText: { color: colors.muted, fontSize: 12.5, fontWeight: '600' },
  estimatePrice: { color: colors.emerald, fontSize: 14, fontWeight: '800' },

  /* Fixed Peak Hours Chart */
  barInspector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 14,
  },
  barInspectorTime: { color: colors.vermilion, fontSize: 12.5, fontWeight: '800' },
  barInspectorStat: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  chartStage: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
    paddingHorizontal: 6,
    paddingTop: 4,
  },
  chartCol: { flex: 1, alignItems: 'center', gap: 6 },
  chartVal: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  chartTrack: {
    width: '100%',
    maxWidth: 38,
    height: 86,
    justifyContent: 'flex-end',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 8,
    overflow: 'hidden',
  },
  chartBar: { width: '100%', borderRadius: 7, minHeight: 8 },
  chartLbl: { color: colors.muted, fontSize: 11, fontWeight: '600' },

  policyWrap: { marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  policyToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  policyToggleText: { color: colors.textSecondary, fontSize: 12.5, fontWeight: '700' },
  policyChevron: { color: colors.muted, fontSize: 11 },
  policyBody: { color: colors.muted, fontSize: 12.5, lineHeight: 19, marginTop: 8 },

  promptRow: { gap: 8, marginBottom: 12, paddingRight: 8 },
  promptChip: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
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
    paddingVertical: 11,
    fontSize: 13.5,
  },
  sendBtn: { backgroundColor: colors.vermilion, borderRadius: 11, paddingHorizontal: 16, paddingVertical: 12 },
  sendBtnText: { color: '#fff', fontSize: 13.5, fontWeight: '800' },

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
    paddingBottom: SAFE_BOTTOM + 12,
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
  idempBadge: { backgroundColor: colors.surface2, borderRadius: 8, padding: 8, marginBottom: 14 },
  idempText: { color: colors.muted, fontSize: 10.5, textAlign: 'center', fontWeight: '600' },
  cancelBtn: { paddingVertical: 12, alignItems: 'center', marginTop: 6 },
  cancelText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
