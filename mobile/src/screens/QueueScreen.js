import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api, generateIdempotencyKey } from '../api';

export default function QueueScreen({ shop, user, onUserUpdate, onBack }) {
  const [activeToken, setActiveToken] = useState(null);
  const [booking, setBooking] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [countdownSecs, setCountdownSecs] = useState(0);

  // RAG Q&A state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [ragAnswer, setRagAnswer] = useState('');
  const [ragSource, setRagSource] = useState('');

  // Persist a single Idempotency-Key per booking attempt so accidental double-taps
  // reuse the exact same key and never double-charge the user's wallet.
  const idempotencyKeyRef = useRef(generateIdempotencyKey(shop.id));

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
    const poll = setInterval(fetchMyToken, 5000);
    return () => clearInterval(poll);
  }, [fetchMyToken]);

  // Smooth 1-second local countdown between API polls
  useEffect(() => {
    if (!activeToken) return;
    const timer = setInterval(() => {
      setCountdownSecs((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeToken]);

  const handleBookToken = async () => {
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
      // Rotate key after a confirmed booking so future bookings generate a fresh one
      idempotencyKeyRef.current = generateIdempotencyKey(shop.id);
      await fetchMyToken();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not book token.');
    } finally {
      setBooking(false);
    }
  };

  const handleAskRag = async () => {
    const q = question.trim();
    if (!q) return;
    setAsking(true);
    setRagAnswer('');
    try {
      const { data } = await api.post(`/api/shops/${shop.id}/ask`, { question: q });
      setRagAnswer(data.answer);
      setRagSource(data.source);
    } catch (err) {
      setRagAnswer(err.response?.data?.error || 'Could not fetch AI answer.');
    } finally {
      setAsking(false);
    }
  };

  const mins = Math.floor(countdownSecs / 60);
  const secs = String(countdownSecs % 60).padStart(2, '0');

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 36 }}>
      <TouchableOpacity onPress={onBack} style={styles.backBtn}>
        <Text style={styles.backText}>← Back to Shops</Text>
      </TouchableOpacity>

      <View style={styles.card}>
        <Text style={styles.shopName}>{shop.name}</Text>
        <Text style={styles.category}>
          {shop.category} · Avg {shop.avgServiceMins} mins/customer · Deposit Rs{' '}
          {shop.depositAmount}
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
            <Text style={styles.ticketLabel}>YOUR LIVE TOKEN</Text>
            <Text style={styles.ticketNumber}>#{activeToken.tokenNumber}</Text>
            <Text style={styles.ticketStatus}>{activeToken.status}</Text>

            <Text style={styles.ticketCountdown}>
              {activeToken.status === 'CALLED'
                ? `Hurry! Check in within ${mins}:${secs}`
                : `Position #${activeToken.position} · Est. wait ${mins}:${secs}`}
            </Text>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.bookBtn}
            disabled={booking}
            onPress={handleBookToken}
          >
            {booking ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.bookBtnText}>
                Book Token (Rs {shop.depositAmount} Refundable Deposit)
              </Text>
            )}
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Ask Shop AI (RAG)</Text>
        <Text style={styles.sectionSub}>
          Answers are grounded directly in this shop&rsquo;s live queue &amp; policy from PostgreSQL.
        </Text>

        <TextInput
          style={styles.input}
          value={question}
          onChangeText={setQuestion}
          placeholder="e.g. What happens if I am late?"
          placeholderTextColor="#64748b"
        />

        <TouchableOpacity style={styles.askBtn} disabled={asking} onPress={handleAskRag}>
          {asking ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.askBtnText}>Ask Assistant</Text>
          )}
        </TouchableOpacity>

        {ragAnswer ? (
          <View style={styles.answerBox}>
            <Text style={styles.answerText}>{ragAnswer}</Text>
            <Text style={styles.sourceTag}>Source: {ragSource}</Text>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 18, paddingTop: 48 },
  backBtn: { marginBottom: 12 },
  backText: { color: '#a5b4fc', fontSize: 15, fontWeight: '600' },
  card: {
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
  },
  shopName: { color: '#f8fafc', fontSize: 22, fontWeight: '800' },
  category: { color: '#94a3b8', fontSize: 13, marginTop: 4, marginBottom: 14 },
  ticketBox: {
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: '#6366f1',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
  },
  ticketCalled: { borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.1)' },
  ticketLabel: { color: '#94a3b8', fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  ticketNumber: { color: '#f8fafc', fontSize: 44, fontWeight: '900', marginVertical: 4 },
  ticketStatus: { color: '#a5b4fc', fontSize: 13, fontWeight: '800', marginBottom: 6 },
  ticketCountdown: { color: '#e2e8f0', fontSize: 15, fontWeight: '600' },
  bookBtn: {
    backgroundColor: '#6366f1',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  bookBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  sectionTitle: { color: '#f8fafc', fontSize: 17, fontWeight: '700' },
  sectionSub: { color: '#94a3b8', fontSize: 12, marginTop: 3, marginBottom: 12 },
  input: {
    backgroundColor: '#0f172a',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 10,
    color: '#f8fafc',
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    marginBottom: 10,
  },
  askBtn: {
    backgroundColor: '#10b981',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  askBtnText: { color: '#052e16', fontSize: 14, fontWeight: '700' },
  answerBox: {
    marginTop: 12,
    backgroundColor: '#0f172a',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  answerText: { color: '#e2e8f0', fontSize: 14, lineHeight: 20 },
  sourceTag: { color: '#64748b', fontSize: 11, marginTop: 6 },
  success: {
    backgroundColor: 'rgba(16,185,129,0.16)',
    color: '#6ee7b7',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
    fontSize: 13,
  },
  error: {
    backgroundColor: 'rgba(239,68,68,0.16)',
    color: '#fca5a5',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
    fontSize: 13,
  },
});
